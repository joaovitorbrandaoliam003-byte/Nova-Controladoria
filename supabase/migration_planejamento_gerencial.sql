-- Nova Controladoria: cronograma físico-financeiro mensal
-- Migração incremental. Não remove obras, centros de custo ou lançamentos.
begin;

create table if not exists public.obra_cronograma_mensal (
  obra_id text not null references public.obras(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  physical numeric(7,4) not null default 0 check (physical between 0 and 100),
  revenue numeric(15,2) not null default 0 check (revenue >= 0),
  cost numeric(15,2) not null default 0 check (cost >= 0),
  receipt_days integer not null default 0 check (receipt_days between 0 and 365),
  payment_days integer not null default 0 check (payment_days between 0 and 365),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (obra_id, month)
);

alter table public.obra_cronograma_mensal enable row level security;
revoke all on public.obra_cronograma_mensal from anon, public;
grant select, insert, update on public.obra_cronograma_mensal to authenticated;
grant select, insert, update, delete on public.obra_cronograma_mensal to service_role;

-- A visibilidade segue as políticas RLS já existentes em public.obras.
drop policy if exists cronograma_select_visible_obra on public.obra_cronograma_mensal;
create policy cronograma_select_visible_obra on public.obra_cronograma_mensal
for select to authenticated using (exists (select 1 from public.obras o where o.id = obra_id));
drop policy if exists cronograma_insert_visible_obra on public.obra_cronograma_mensal;
create policy cronograma_insert_visible_obra on public.obra_cronograma_mensal
for insert to authenticated with check (exists (select 1 from public.obras o where o.id = obra_id));
drop policy if exists cronograma_update_visible_obra on public.obra_cronograma_mensal;
create policy cronograma_update_visible_obra on public.obra_cronograma_mensal
for update to authenticated using (exists (select 1 from public.obras o where o.id = obra_id))
with check (exists (select 1 from public.obras o where o.id = obra_id));

create or replace function public.cronograma_set_updated_at()
returns trigger language plpgsql set search_path = pg_catalog, public as $$
begin new.updated_at := now(); return new; end;
$$;
drop trigger if exists cronograma_updated_at on public.obra_cronograma_mensal;
create trigger cronograma_updated_at before update on public.obra_cronograma_mensal
for each row execute function public.cronograma_set_updated_at();

commit;
