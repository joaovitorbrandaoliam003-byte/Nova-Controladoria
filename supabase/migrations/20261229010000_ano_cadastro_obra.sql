alter table public.obras add column registration_year integer;
update public.obras set registration_year=extract(year from created_at at time zone 'America/Sao_Paulo')::integer;
alter table public.obras alter column registration_year set default extract(year from now() at time zone 'America/Sao_Paulo')::integer,
 alter column registration_year set not null,
 add constraint obras_registration_year_check check (registration_year between 1900 and 2100);
