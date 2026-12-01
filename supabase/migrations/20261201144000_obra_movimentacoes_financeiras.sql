create table public.obra_importacoes_financeiras (
 id uuid primary key default gen_random_uuid(), obra_id text not null references public.obras(id) on delete cascade,
 nome_arquivo text not null, hash_arquivo text not null, quantidade_lancamentos integer not null, total_credito numeric(15,2) not null, total_debito numeric(15,2) not null,
 imported_by uuid not null default auth.uid() references auth.users(id), created_at timestamptz not null default now(), unique(obra_id,hash_arquivo), unique(id,obra_id)
);
create table public.obra_movimentacoes_financeiras (
 id uuid primary key default gen_random_uuid(), obra_id text not null, lote_id uuid not null, data_baixa date not null, vencimento date, contraparte text, titulo_parcela text, documento text, codigo_plano text, plano_financeiro text, credito numeric(15,2) not null, debito numeric(15,2) not null, saldo_origem numeric(15,2), pagina_pdf integer, linha_origem integer not null, created_at timestamptz not null default now(),
 foreign key(lote_id,obra_id) references public.obra_importacoes_financeiras(id,obra_id) on delete cascade, unique(lote_id,linha_origem)
);
create index on public.obra_movimentacoes_financeiras(obra_id,data_baixa);
alter table public.obra_importacoes_financeiras enable row level security;
alter table public.obra_movimentacoes_financeiras enable row level security;
revoke all on public.obra_importacoes_financeiras,public.obra_movimentacoes_financeiras from anon;
grant select,insert,delete on public.obra_importacoes_financeiras to authenticated;
grant select,insert on public.obra_movimentacoes_financeiras to authenticated;
create policy financial_batches_read on public.obra_importacoes_financeiras for select to authenticated using(exists(select 1 from public.obras o where o.id=obra_id and o.user_id=auth.uid()));
create policy financial_batches_insert on public.obra_importacoes_financeiras for insert to authenticated with check(imported_by=auth.uid() and exists(select 1 from public.obras o where o.id=obra_id and o.user_id=auth.uid()));
create policy financial_batches_delete on public.obra_importacoes_financeiras for delete to authenticated using(imported_by=auth.uid() and exists(select 1 from public.obras o where o.id=obra_id and o.user_id=auth.uid()));
create policy financial_rows_read on public.obra_movimentacoes_financeiras for select to authenticated using(exists(select 1 from public.obras o where o.id=obra_id and o.user_id=auth.uid()));
create policy financial_rows_insert on public.obra_movimentacoes_financeiras for insert to authenticated with check(exists(select 1 from public.obra_importacoes_financeiras b where b.id=lote_id and b.obra_id=obra_movimentacoes_financeiras.obra_id and b.imported_by=auth.uid() and exists(select 1 from public.obras o where o.id=b.obra_id and o.user_id=auth.uid())));
create function public.importar_movimentacoes(p_obra text,p_nome text,p_hash text,p_rows jsonb) returns uuid language plpgsql security invoker set search_path=public as $$
declare lote uuid;
begin
 if jsonb_array_length(p_rows)<1 or jsonb_array_length(p_rows)>25000 then raise exception 'Quantidade inválida'; end if;
 insert into obra_importacoes_financeiras(obra_id,nome_arquivo,hash_arquivo,quantidade_lancamentos,total_credito,total_debito)
 select p_obra,p_nome,p_hash,count(*),sum((r->>'credito')::numeric),sum((r->>'debito')::numeric) from jsonb_array_elements(p_rows) r returning id into lote;
 insert into obra_movimentacoes_financeiras(obra_id,lote_id,data_baixa,vencimento,contraparte,titulo_parcela,documento,codigo_plano,plano_financeiro,credito,debito,saldo_origem,pagina_pdf,linha_origem)
 select p_obra,lote,r.data_baixa,r.vencimento,r.contraparte,r.titulo_parcela,r.documento,r.codigo_plano,r.plano_financeiro,r.credito,r.debito,r.saldo_origem,r.pagina_pdf,r.linha_origem from jsonb_to_recordset(p_rows) as r(data_baixa date,vencimento date,contraparte text,titulo_parcela text,documento text,codigo_plano text,plano_financeiro text,credito numeric,debito numeric,saldo_origem numeric,pagina_pdf int,linha_origem int);
 return lote;
end $$;
revoke all on function public.importar_movimentacoes(text,text,text,jsonb) from public;
grant execute on function public.importar_movimentacoes(text,text,text,jsonb) to authenticated;