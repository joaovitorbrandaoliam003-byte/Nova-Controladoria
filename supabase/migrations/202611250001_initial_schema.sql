-- ============================================================================
-- Migration 0001: Schema inicial do Balanço de Obra no Supabase (PostgreSQL)
-- ============================================================================

create extension if not exists pgcrypto;

-- Função utilitária para atualizar updated_at automaticamente
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 1. Perfis de usuários vinculados ao Supabase Auth (auth.users)
-- ----------------------------------------------------------------------------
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

-- Cria perfil automaticamente quando um usuário é registrado no Supabase Auth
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

-- ----------------------------------------------------------------------------
-- 2. Obras (Empreendimentos)
-- ----------------------------------------------------------------------------
create table if not exists public.obras (
  id text primary key default ('obra-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  code text not null,
  name text not null,
  client text not null,
  location text not null default 'Brasil',
  manager text not null default 'Controladoria',
  status text not null default 'Em Andamento'
    check (status in ('Em Andamento', 'Planejamento', 'Concluída', 'Pausada')),
  start_date date not null default current_date,
  end_date date not null default current_date,
  contract_value numeric(15, 2) not null default 0 check (contract_value >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_obras_user_id on public.obras(user_id);
create index if not exists idx_obras_user_code on public.obras(user_id, code);

drop trigger if exists trg_obras_updated_at on public.obras;
create trigger trg_obras_updated_at
  before update on public.obras
  for each row
  execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Centros de Custo por Obra
-- ----------------------------------------------------------------------------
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

create index if not exists idx_centros_custo_obra_id on public.centros_custo(obra_id);
create index if not exists idx_centros_custo_user_id on public.centros_custo(user_id);

drop trigger if exists trg_centros_custo_updated_at on public.centros_custo;
create trigger trg_centros_custo_updated_at
  before update on public.centros_custo
  for each row
  execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Lançamentos Financeiros (Custos Realizados, Previstos e Receitas)
-- ----------------------------------------------------------------------------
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

create index if not exists idx_lancamentos_obra_date on public.lancamentos(obra_id, entry_date desc);
create index if not exists idx_lancamentos_cost_center on public.lancamentos(cost_center_id);
create index if not exists idx_lancamentos_user_id on public.lancamentos(user_id);

drop trigger if exists trg_lancamentos_updated_at on public.lancamentos;
create trigger trg_lancamentos_updated_at
  before update on public.lancamentos
  for each row
  execute function public.set_updated_at();
