-- ============================================================================
-- Migration 0007: Acesso Compartilhado para Usuários Autenticados (Multi-Usuário)
-- Permite que todos os usuários autenticados do projeto visualizem e gerenciem
-- as mesmas obras, centros de custo e lançamentos financeiros, mantendo o
-- bloqueio total ao acesso anônimo (anon) e o registro do criador (user_id).
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.obras enable row level security;
alter table public.centros_custo enable row level security;
alter table public.lancamentos enable row level security;

revoke all on table
  public.profiles,
  public.obras,
  public.centros_custo,
  public.lancamentos
from anon;

grant select, insert, update, delete on table public.profiles to authenticated, service_role;
grant select, insert, update, delete on table public.obras to authenticated, service_role;
grant select, insert, update, delete on table public.centros_custo to authenticated, service_role;
grant select, insert, update, delete on table public.lancamentos to authenticated, service_role;

-- Remove quaisquer políticas antigas (inclusive RESTRICTIVE ou com outros nomes)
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

-- ----------------------------------------------------------------------------
-- public.obras (Carteira compartilhada entre usuários autenticados)
-- ----------------------------------------------------------------------------
create policy "obras_select_authenticated"
  on public.obras
  for select
  to authenticated
  using (true);

drop policy if exists "obras_insert_own" on public.obras;
drop policy if exists "obras_insert_authenticated" on public.obras;
create policy "obras_insert_authenticated"
  on public.obras
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "obras_update_own" on public.obras;
drop policy if exists "obras_update_authenticated" on public.obras;
create policy "obras_update_authenticated"
  on public.obras
  for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "obras_delete_own" on public.obras;
drop policy if exists "obras_delete_authenticated" on public.obras;
create policy "obras_delete_authenticated"
  on public.obras
  for delete
  to authenticated
  using (true);

-- ----------------------------------------------------------------------------
-- public.centros_custo (Compartilhado entre usuários autenticados)
-- ----------------------------------------------------------------------------
drop policy if exists "centros_custo_select_own" on public.centros_custo;
drop policy if exists "centros_custo_select_authenticated" on public.centros_custo;
create policy "centros_custo_select_authenticated"
  on public.centros_custo
  for select
  to authenticated
  using (true);

drop policy if exists "centros_custo_insert_own" on public.centros_custo;
drop policy if exists "centros_custo_insert_authenticated" on public.centros_custo;
create policy "centros_custo_insert_authenticated"
  on public.centros_custo
  for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.obras o
      where o.id = obra_id
    )
  );

drop policy if exists "centros_custo_update_own" on public.centros_custo;
drop policy if exists "centros_update_authenticated" on public.centros_custo;
drop policy if exists "centros_custo_update_authenticated" on public.centros_custo;
create policy "centros_custo_update_authenticated"
  on public.centros_custo
  for update
  to authenticated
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
  on public.centros_custo
  for delete
  to authenticated
  using (true);

-- ----------------------------------------------------------------------------
-- public.lancamentos (Compartilhado entre usuários autenticados)
-- ----------------------------------------------------------------------------
drop policy if exists "lancamentos_select_own" on public.lancamentos;
drop policy if exists "lancamentos_select_authenticated" on public.lancamentos;
create policy "lancamentos_select_authenticated"
  on public.lancamentos
  for select
  to authenticated
  using (true);

drop policy if exists "lancamentos_insert_own" on public.lancamentos;
drop policy if exists "lancamentos_insert_authenticated" on public.lancamentos;
create policy "lancamentos_insert_authenticated"
  on public.lancamentos
  for insert
  to authenticated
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
  on public.lancamentos
  for update
  to authenticated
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
  on public.lancamentos
  for delete
  to authenticated
  using (true);

notify pgrst, 'reload schema';
