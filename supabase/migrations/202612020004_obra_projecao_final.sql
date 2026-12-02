create table public.obra_projecao_final (
 obra_id text primary key references public.obras(id) on delete cascade,
 falta_pagar numeric(15,2) not null check (falta_pagar >= 0),
 falta_receber numeric(15,2) not null check (falta_receber >= 0)
);
alter table public.obra_projecao_final enable row level security;
grant select,insert,update on public.obra_projecao_final to authenticated;
create policy projecao_obra_visivel on public.obra_projecao_final for all to authenticated
using (exists (select 1 from public.obras o where o.id = obra_id))
with check (exists (select 1 from public.obras o where o.id = obra_id));