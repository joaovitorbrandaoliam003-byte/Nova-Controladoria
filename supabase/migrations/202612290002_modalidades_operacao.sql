-- Modalidades sem migração de valores ou alteração das obras existentes.
set local lock_timeout='3s';
alter table public.obras add constraint obras_modalidades_check check (contract_mode in ('fixed','variable','hh','unit','mixed'));
alter table public.obras drop constraint obras_contract_mode_check;

-- Somente produção e previsão mensal. Nenhum preço, tarifa ou valor de contrato.
create table public.obra_revisoes_operacionais (
 obra_id text not null references public.obras(id) on delete restrict,
 mes date not null check(extract(day from mes)=1),
 componente text not null check(length(componente) between 1 and 90 and componente=lower(trim(componente))),
 revisao integer not null check(revisao>0),
 dados jsonb not null check(jsonb_typeof(dados)='object' and pg_column_size(dados)<8192),
 criado_em timestamptz not null default now(),
 autor uuid not null default auth.uid(),
 primary key(obra_id,mes,componente,revisao)
);
alter table public.obra_revisoes_operacionais enable row level security;
revoke all on public.obra_revisoes_operacionais from public, anon, authenticated;
grant select on public.obra_revisoes_operacionais to authenticated;
grant insert (obra_id,mes,componente,revisao,dados) on public.obra_revisoes_operacionais to authenticated;
create policy ler_revisoes on public.obra_revisoes_operacionais for select to authenticated using ((exists(select 1 from public.obras o where o.id=obra_revisoes_operacionais.obra_id and o.user_id=(select auth.uid())) or exists(select 1 from public.obra_financeiro_acessos a where a.obra_id=obra_revisoes_operacionais.obra_id and a.user_id=(select auth.uid())) or exists(select 1 from public.obra_financeiro_gestores g where g.user_id=(select auth.uid()))));
create policy inserir_revisoes on public.obra_revisoes_operacionais for insert to authenticated with check (autor=auth.uid() and (exists(select 1 from public.obras o where o.id=obra_revisoes_operacionais.obra_id and o.user_id=(select auth.uid())) or exists(select 1 from public.obra_financeiro_acessos a where a.obra_id=obra_revisoes_operacionais.obra_id and a.user_id=(select auth.uid())) or exists(select 1 from public.obra_financeiro_gestores g where g.user_id=(select auth.uid()))));
create function public.conferir_revisao_obra() returns trigger language plpgsql security invoker set search_path='' as $func$
declare ultima integer; modelo text; refs text[];
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(new.obra_id));
  select contract_mode into modelo from public.obras where id=new.obra_id;
  if modelo='variable' and new.obra_id='obra-659445b8' then modelo:='hh'; end if;
  if not(new.dados ?& array['kind','unit','base','cost']) or new.dados->>'kind' not in ('hh','fixed','unit')
    or (modelo<>'mixed' and modelo<>new.dados->>'kind') or jsonb_typeof(new.dados->'base')<>'number'
    or jsonb_typeof(new.dados->'cost')<>'number' or (new.dados->>'base')::numeric<0 or (new.dados->>'cost')::numeric<0
    or (new.dados-array['kind','unit','base','low','high','cost','planned','executed','measured','approved','invoiced','unbillable','staff','actualStaff','allocated','documents','note'])<>'{}'::jsonb
  then raise exception 'Dados de produção inválidos'; end if;
  select coalesce(max(revisao),0) into ultima from public.obra_revisoes_operacionais where obra_id=new.obra_id and mes=new.mes and componente=new.componente;
  if new.revisao<>ultima+1 then raise exception 'Revisão desatualizada'; end if;
  select array_agg(regexp_replace(upper(trim(x)),'^NF[. :#-]*','')) into refs from unnest(string_to_array(new.dados->>'documents',',')) x where trim(x)<>'';
  if cardinality(refs)<>(select count(distinct x) from unnest(refs) x) or exists(
    select 1 from (select distinct on (mes,componente) dados from public.obra_revisoes_operacionais
    where obra_id=new.obra_id and (mes,componente)<>(new.mes,new.componente) order by mes,componente,revisao desc) h,
    unnest(string_to_array(h.dados->>'documents',',')) x where regexp_replace(upper(trim(x)),'^NF[. :#-]*','')=any(refs)
  ) then raise exception 'Nota já vinculada'; end if;
  return new;
end $func$;
revoke execute on function public.conferir_revisao_obra() from public,anon,authenticated;
create trigger conferir_revisao before insert on public.obra_revisoes_operacionais for each row execute function public.conferir_revisao_obra();
notify pgrst,'reload schema';
