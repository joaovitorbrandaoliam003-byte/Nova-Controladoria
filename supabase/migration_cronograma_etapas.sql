begin;
create table if not exists public.obra_cronograma_etapas (
 id uuid primary key default gen_random_uuid(),
 obra_id text not null references public.obras(id) on delete cascade,
 activity text not null check (char_length(trim(activity)) between 1 and 500),
 planned_date date not null,
 planned_revenue numeric(15,2) not null check (planned_revenue >= 0),
 planned_cost numeric(15,2) not null default 0 check (planned_cost >= 0),
 physical_percent numeric(7,4) not null default 0 check (physical_percent between 0 and 100),
 receipt_days integer not null default 0 check (receipt_days between 0 and 365),
 payment_days integer not null default 0 check (payment_days between 0 and 365),
 created_at timestamptz not null default now()
);
create index if not exists idx_cronograma_etapas_obra_date on public.obra_cronograma_etapas(obra_id,planned_date);
alter table public.obra_cronograma_etapas enable row level security;
revoke all on public.obra_cronograma_etapas from anon, public;
grant select, insert, update on public.obra_cronograma_etapas to authenticated;
drop policy if exists etapas_select on public.obra_cronograma_etapas;
create policy etapas_select on public.obra_cronograma_etapas for select to authenticated using (exists(select 1 from public.obras o where o.id = obra_cronograma_etapas.obra_id));
drop policy if exists etapas_insert on public.obra_cronograma_etapas;
create policy etapas_insert on public.obra_cronograma_etapas for insert to authenticated with check (exists(select 1 from public.obras o where o.id = obra_cronograma_etapas.obra_id));
drop policy if exists etapas_update on public.obra_cronograma_etapas;
create policy etapas_update on public.obra_cronograma_etapas for update to authenticated using (exists(select 1 from public.obras o where o.id = obra_cronograma_etapas.obra_id)) with check (exists(select 1 from public.obras o where o.id = obra_cronograma_etapas.obra_id));
commit;
notify pgrst, 'reload schema';
