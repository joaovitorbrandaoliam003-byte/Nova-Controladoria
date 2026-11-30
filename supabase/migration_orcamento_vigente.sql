begin;
alter table public.obra_controle_orcamentario
  add column if not exists aprovacao text not null default 'nao_definido'
    check (aprovacao in ('nao_definido','pendente','aprovado','reprovado')),
  add column if not exists decisao_por uuid,
  add column if not exists decisao_em timestamptz;

alter table public.obra_controle_orcamentario add column if not exists vigente numeric check (vigente >= 0);
update public.obra_controle_orcamentario set vigente = revisado where aprovacao = 'aprovado' and vigente is null;

create or replace function public.registrar_decisao_orcamento()
returns trigger language plpgsql set search_path = pg_catalog, public as $$
begin
  if TG_OP='UPDATE' then
    if new.revisado is distinct from old.revisado or new.original is distinct from old.original then
      new.aprovacao := 'pendente';
    end if;
  elsif new.revisado <> new.original then
    new.aprovacao := 'pendente';
  end if;
  if new.aprovacao in ('aprovado','reprovado') then
    if TG_OP = 'INSERT' then
      new.decisao_por := auth.uid();
      new.decisao_em := now();
    elsif new.aprovacao is distinct from old.aprovacao or new.revisado is distinct from old.revisado then
      new.decisao_por := auth.uid();
      new.decisao_em := now();
    else
      new.decisao_por := old.decisao_por;
      new.decisao_em := old.decisao_em;
    end if;
  else
    new.decisao_por := null;
    new.decisao_em := null;
  end if;
  if new.aprovacao = 'aprovado' then
    new.vigente := new.revisado;
  elsif TG_OP = 'UPDATE' then
    new.vigente := old.vigente;
  else
    new.vigente := null;
  end if;
  return new;
end $$;
drop trigger if exists trg_decisao_orcamento on public.obra_controle_orcamentario;
create trigger trg_decisao_orcamento before insert or update on public.obra_controle_orcamentario
for each row execute function public.registrar_decisao_orcamento();
commit;
notify pgrst, 'reload schema';
