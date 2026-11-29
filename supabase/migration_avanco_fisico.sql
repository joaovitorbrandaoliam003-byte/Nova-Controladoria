begin;
alter table public.obra_cronograma_etapas add column if not exists actual_percent numeric(7,4) not null default 0 check (actual_percent between 0 and 100);
create table if not exists public.obra_avanco_fisico_historico (
 id bigint generated always as identity primary key,
 obra_id text not null references public.obras(id) on delete cascade,
 stage_id uuid not null references public.obra_cronograma_etapas(id) on delete cascade,
 recorded_at timestamptz not null default now(),
 actual_percent numeric(7,4) not null check(actual_percent between 0 and 100)
);
create index if not exists idx_avanco_obra_data on public.obra_avanco_fisico_historico(obra_id,recorded_at);
alter table public.obra_avanco_fisico_historico enable row level security;
revoke all on public.obra_avanco_fisico_historico from public, anon, authenticated;
grant select on public.obra_avanco_fisico_historico to authenticated;
drop policy if exists avanco_select on public.obra_avanco_fisico_historico;
create policy avanco_select on public.obra_avanco_fisico_historico for select to authenticated using (exists(select 1 from public.obras o where o.id=obra_avanco_fisico_historico.obra_id));
create or replace function public.record_physical_progress() returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
begin
 if TG_OP='INSERT' then
   insert into public.obra_avanco_fisico_historico(obra_id,stage_id,actual_percent) values(new.obra_id,new.id,new.actual_percent);
 elsif new.actual_percent is distinct from old.actual_percent then
   insert into public.obra_avanco_fisico_historico(obra_id,stage_id,actual_percent) values(new.obra_id,new.id,new.actual_percent);
 end if;
 return new;
end $$;
revoke all on function public.record_physical_progress() from public, anon, authenticated;
drop trigger if exists trg_record_physical_progress on public.obra_cronograma_etapas;
create trigger trg_record_physical_progress after insert or update on public.obra_cronograma_etapas for each row execute function public.record_physical_progress();
commit;
notify pgrst, 'reload schema';
