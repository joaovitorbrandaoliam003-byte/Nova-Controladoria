begin;
-- Only the owner of the project can delete its planning stages.
grant delete on public.obra_cronograma_etapas to authenticated;
drop policy if exists etapas_delete on public.obra_cronograma_etapas;
create policy etapas_delete on public.obra_cronograma_etapas
for delete to authenticated
using (exists (select 1 from public.obras o where o.id = obra_cronograma_etapas.obra_id and o.user_id = (select auth.uid())));
commit;
notify pgrst, 'reload schema';
