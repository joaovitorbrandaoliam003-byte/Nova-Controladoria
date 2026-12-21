create extension if not exists pgcrypto;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row
  execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  resolved_name text;
begin
  resolved_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    split_part(coalesce(new.email, ''), '@', 1),
    'Usuário'
  );

  insert into public.profiles (id, email, full_name)
  values (new.id, coalesce(new.email, ''), resolved_name)
  on conflict (id) do update
    set email = excluded.email,
        full_name = case
          when nullif(trim(public.profiles.full_name), '') is null then excluded.full_name
          else public.profiles.full_name
        end;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

create table if not exists public.obras (
  id text primary key default ('obra-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  code text not null,
  name text not null,
  scope text not null default '',
  client text not null,
  location text not null default 'Brasil',
  manager text not null default 'Controladoria',
  status text not null default 'Em Andamento'
    check (status in ('Em Andamento', 'Planejamento', 'Concluída', 'Pausada')),
  start_date date not null default current_date,
  end_date date not null default current_date,
  contract_value numeric(15, 2) not null default 0 check (contract_value >= 0),
  contract_mode text not null default 'fixed' check (contract_mode in ('fixed', 'variable')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.obras
  add column if not exists scope text not null default '';

create index if not exists idx_obras_user_id on public.obras(user_id);
create index if not exists idx_obras_user_code on public.obras(user_id, code);

drop trigger if exists trg_obras_updated_at on public.obras;
create trigger trg_obras_updated_at
  before update on public.obras
  for each row
  execute function public.set_updated_at();

create table if not exists public.centros_custo (
  id text primary key default ('cc-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  obra_id text not null references public.obras(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  code text not null,
  name text not null,
  category text not null default 'Geral',
  planned_budget numeric(15, 2) not null default 0 check (planned_budget >= 0),
  monthly_targets jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists uq_centros_custo_obra_id on public.centros_custo(obra_id);
create index if not exists idx_centros_custo_user_id on public.centros_custo(user_id);

alter table public.centros_custo
  add column if not exists monthly_targets jsonb not null default '{}'::jsonb;

drop trigger if exists trg_centros_custo_updated_at on public.centros_custo;
create trigger trg_centros_custo_updated_at
  before update on public.centros_custo
  for each row
  execute function public.set_updated_at();

create table if not exists public.lancamentos (
  id text primary key default ('l-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  obra_id text not null references public.obras(id) on delete cascade,
  cost_center_id text references public.centros_custo(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  cost_category text,
  type text not null
    check (type in ('custo_realizado', 'custo_previsto', 'receita')),
  entry_date date not null default current_date,
  description text not null,
  unit text,
  quantity numeric(15, 4),
  unit_price numeric(15, 2),
  supplier_or_client text not null default 'Não informado',
  document_number text not null default 'S/N',
  amount numeric(15, 2) not null check (amount > 0),
  status text not null default 'Pago'
    check (status in ('Pago', 'Pendente', 'Previsto')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_lancamentos_cost_center_consistency check (
    (type = 'receita' and cost_center_id is null)
    or (type in ('custo_realizado', 'custo_previsto') and cost_center_id is not null)
  )
);

alter table public.lancamentos
  add column if not exists cost_category text,
  add column if not exists unit text,
  add column if not exists quantity numeric(15, 4),
  add column if not exists unit_price numeric(15, 2);

alter table public.lancamentos
  drop constraint if exists lancamentos_unit_len_check,
  add constraint lancamentos_unit_len_check
    check (unit is null or char_length(trim(unit)) between 1 and 24);

alter table public.lancamentos
  drop constraint if exists lancamentos_quantity_positive_check,
  add constraint lancamentos_quantity_positive_check
    check (quantity is null or quantity > 0);

alter table public.lancamentos
  drop constraint if exists lancamentos_unit_price_non_negative_check,
  add constraint lancamentos_unit_price_non_negative_check
    check (unit_price is null or unit_price >= 0);

create index if not exists idx_lancamentos_obra_date on public.lancamentos(obra_id, entry_date desc);
create index if not exists idx_lancamentos_cost_center on public.lancamentos(cost_center_id);
create index if not exists idx_lancamentos_user_id on public.lancamentos(user_id);

drop trigger if exists trg_lancamentos_updated_at on public.lancamentos;
create trigger trg_lancamentos_updated_at
  before update on public.lancamentos
  for each row
  execute function public.set_updated_at();

drop function if exists public.seed_demo_obras_for_current_user();

delete from public.obras
where id like 'obra-pa-%'
   or id like 'obra-ga-%'
   or id like 'obra-cj-%'
   or id in ('obra-parque-aguas', 'obra-galpao-anhanguera', 'obra-clinica-jardins')
   or name in (
     'Residencial Parque das Águas',
     'Galpão Logístico Anhanguera',
     'Clínica Médica Jardins'
   );

grant usage on schema public to anon, authenticated, service_role;
revoke all on table public.profiles, public.obras, public.centros_custo, public.lancamentos from anon;
grant select, insert, update, delete on table public.profiles to authenticated, service_role;
grant select, insert, update, delete on table public.obras to authenticated, service_role;
grant select, insert, update, delete on table public.centros_custo to authenticated, service_role;
grant select, insert, update, delete on table public.lancamentos to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on function public.set_updated_at() to authenticated, service_role;

alter table public.profiles enable row level security;
alter table public.obras enable row level security;
alter table public.centros_custo enable row level security;
alter table public.lancamentos enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()));

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert to authenticated
  with check (id = (select auth.uid()));

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

do $$
declare
  pol record;
begin
  for pol in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in ('obras', 'centros_custo', 'lancamentos')
  loop
    execute format(
      'drop policy if exists %I on %I.%I',
      pol.policyname,
      pol.schemaname,
      pol.tablename
    );
  end loop;
end $$;

create policy "obras_select_authenticated"
  on public.obras for select to authenticated
  using (true);

drop policy if exists "obras_insert_own" on public.obras;
drop policy if exists "obras_insert_authenticated" on public.obras;
create policy "obras_insert_authenticated"
  on public.obras for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "obras_update_own" on public.obras;
drop policy if exists "obras_update_authenticated" on public.obras;
create policy "obras_update_authenticated"
  on public.obras for update to authenticated
  using (true)
  with check (true);

drop policy if exists "obras_delete_own" on public.obras;
drop policy if exists "obras_delete_authenticated" on public.obras;
create policy "obras_delete_authenticated"
  on public.obras for delete to authenticated
  using (true);

drop policy if exists "centros_custo_select_own" on public.centros_custo;
drop policy if exists "centros_custo_select_authenticated" on public.centros_custo;
create policy "centros_custo_select_authenticated"
  on public.centros_custo for select to authenticated
  using (true);

drop policy if exists "centros_custo_insert_own" on public.centros_custo;
drop policy if exists "centros_custo_insert_authenticated" on public.centros_custo;
create policy "centros_custo_insert_authenticated"
  on public.centros_custo for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.obras o
      where o.id = obra_id
    )
  );

drop policy if exists "centros_custo_update_own" on public.centros_custo;
drop policy if exists "centros_custo_update_authenticated" on public.centros_custo;
create policy "centros_custo_update_authenticated"
  on public.centros_custo for update to authenticated
  using (true)
  with check (
    exists (
      select 1 from public.obras o
      where o.id = obra_id
    )
  );

drop policy if exists "centros_custo_delete_own" on public.centros_custo;
drop policy if exists "centros_custo_delete_authenticated" on public.centros_custo;
create policy "centros_custo_delete_authenticated"
  on public.centros_custo for delete to authenticated
  using (true);

drop policy if exists "lancamentos_select_own" on public.lancamentos;
drop policy if exists "lancamentos_select_authenticated" on public.lancamentos;
create policy "lancamentos_select_authenticated"
  on public.lancamentos for select to authenticated
  using (true);

drop policy if exists "lancamentos_insert_own" on public.lancamentos;
drop policy if exists "lancamentos_insert_authenticated" on public.lancamentos;
create policy "lancamentos_insert_authenticated"
  on public.lancamentos for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.obras o
      where o.id = obra_id
    )
    and (
      cost_center_id is null
      or exists (
        select 1 from public.centros_custo cc
        where cc.id = cost_center_id
          and cc.obra_id = obra_id
      )
    )
  );

drop policy if exists "lancamentos_update_own" on public.lancamentos;
drop policy if exists "lancamentos_update_authenticated" on public.lancamentos;
create policy "lancamentos_update_authenticated"
  on public.lancamentos for update to authenticated
  using (true)
  with check (
    exists (
      select 1 from public.obras o
      where o.id = obra_id
    )
    and (
      cost_center_id is null
      or exists (
        select 1 from public.centros_custo cc
        where cc.id = cost_center_id
          and cc.obra_id = obra_id
      )
    )
  );

drop policy if exists "lancamentos_delete_own" on public.lancamentos;
drop policy if exists "lancamentos_delete_authenticated" on public.lancamentos;
create policy "lancamentos_delete_authenticated"
  on public.lancamentos for delete to authenticated
  using (true);

notify pgrst, 'reload schema';

