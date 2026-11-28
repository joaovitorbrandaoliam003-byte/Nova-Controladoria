-- ============================================================================
-- Migration 0002: Row Level Security (RLS) e Políticas de Acesso por Usuário
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.obras enable row level security;
alter table public.centros_custo enable row level security;
alter table public.lancamentos enable row level security;

-- ----------------------------------------------------------------------------
-- Políticas: public.profiles
-- ----------------------------------------------------------------------------
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles
  for select
  to authenticated
  using (id = (select auth.uid()));

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles
  for insert
  to authenticated
  with check (id = (select auth.uid()));

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles
  for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- ----------------------------------------------------------------------------
-- Políticas: public.obras
-- ----------------------------------------------------------------------------
drop policy if exists "obras_select_own" on public.obras;
create policy "obras_select_own"
  on public.obras
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "obras_insert_own" on public.obras;
create policy "obras_insert_own"
  on public.obras
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "obras_update_own" on public.obras;
create policy "obras_update_own"
  on public.obras
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "obras_delete_own" on public.obras;
create policy "obras_delete_own"
  on public.obras
  for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- ----------------------------------------------------------------------------
-- Políticas: public.centros_custo
-- Garante que o centro de custo pertence ao usuário E a uma obra do mesmo usuário
-- ----------------------------------------------------------------------------
drop policy if exists "centros_custo_select_own" on public.centros_custo;
create policy "centros_custo_select_own"
  on public.centros_custo
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "centros_custo_insert_own" on public.centros_custo;
create policy "centros_custo_insert_own"
  on public.centros_custo
  for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.obras o
      where o.id = obra_id and o.user_id = (select auth.uid())
    )
  );

drop policy if exists "centros_custo_update_own" on public.centros_custo;
create policy "centros_custo_update_own"
  on public.centros_custo
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.obras o
      where o.id = obra_id and o.user_id = (select auth.uid())
    )
  );

drop policy if exists "centros_custo_delete_own" on public.centros_custo;
create policy "centros_custo_delete_own"
  on public.centros_custo
  for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- ----------------------------------------------------------------------------
-- Políticas: public.lancamentos
-- Garante vínculo válido com obra e centro de custo do mesmo usuário
-- ----------------------------------------------------------------------------
drop policy if exists "lancamentos_select_own" on public.lancamentos;
create policy "lancamentos_select_own"
  on public.lancamentos
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "lancamentos_insert_own" on public.lancamentos;
create policy "lancamentos_insert_own"
  on public.lancamentos
  for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.obras o
      where o.id = obra_id and o.user_id = (select auth.uid())
    )
    and (
      cost_center_id is null
      or exists (
        select 1 from public.centros_custo cc
        where cc.id = cost_center_id
          and cc.obra_id = obra_id
          and cc.user_id = (select auth.uid())
      )
    )
  );

drop policy if exists "lancamentos_update_own" on public.lancamentos;
create policy "lancamentos_update_own"
  on public.lancamentos
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.obras o
      where o.id = obra_id and o.user_id = (select auth.uid())
    )
    and (
      cost_center_id is null
      or exists (
        select 1 from public.centros_custo cc
        where cc.id = cost_center_id
          and cc.obra_id = obra_id
          and cc.user_id = (select auth.uid())
      )
    )
  );

drop policy if exists "lancamentos_delete_own" on public.lancamentos;
create policy "lancamentos_delete_own"
  on public.lancamentos
  for delete
  to authenticated
  using (user_id = (select auth.uid()));
