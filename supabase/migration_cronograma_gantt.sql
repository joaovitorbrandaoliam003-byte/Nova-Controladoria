begin;
alter table public.obra_cronograma_etapas add column if not exists planned_start_date date;
do $$ begin
 if not exists (select 1 from pg_constraint where conname='cronograma_etapas_valid_date_range' and conrelid='public.obra_cronograma_etapas'::regclass) then
   alter table public.obra_cronograma_etapas add constraint cronograma_etapas_valid_date_range check (planned_start_date is null or planned_start_date <= planned_date);
 end if;
end $$;
commit;
notify pgrst, 'reload schema';
