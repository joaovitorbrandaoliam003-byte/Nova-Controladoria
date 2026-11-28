-- ============================================================================
-- Migration 0006: Sincroniza coluna scope, centro de custo único por obra,
-- permissões (GRANT/REVOKE) e recarregamento do schema cache no PostgREST
-- ============================================================================

-- 1. Coluna scope em public.obras (escopo da obra)
alter table public.obras
  add column if not exists scope text not null default '';

-- 2. Garante 1 centro de custo único por obra (conforme regra do domínio)
create unique index if not exists uq_centros_custo_obra_id
  on public.centros_custo(obra_id);

-- 3. Permissões explícitas de schema, tabelas, sequências e funções para PostgREST
grant usage on schema public to anon, authenticated, service_role;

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

grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on function public.set_updated_at() to authenticated, service_role;
grant execute on function public.handle_new_user() to service_role;

-- 4. Recarrega o schema cache do PostgREST (API REST do Supabase)
notify pgrst, 'reload schema';
