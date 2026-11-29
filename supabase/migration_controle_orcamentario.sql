begin;
create table if not exists public.obra_controle_orcamentario (
 obra_id text not null references public.obras(id) on delete cascade,
 natureza text not null check(char_length(trim(natureza)) between 1 and 300),
 original numeric(15,2) not null check(original>=0),
 revisado numeric(15,2) not null check(revisado>=0),
 contratado numeric(15,2) not null default 0 check(contratado>=0),
 vinculos text[] not null default '{}',
 justificativa text not null default '',
 updated_at timestamptz not null default now(),
 primary key(obra_id,natureza)
);
alter table public.obra_controle_orcamentario enable row level security;
revoke all on public.obra_controle_orcamentario from public, anon, authenticated;
grant select,insert,update on public.obra_controle_orcamentario to authenticated;
drop policy if exists orcamento_read on public.obra_controle_orcamentario;
create policy orcamento_read on public.obra_controle_orcamentario for select to authenticated using (exists(select 1 from public.obras o where o.id=obra_controle_orcamentario.obra_id));
drop policy if exists orcamento_insert on public.obra_controle_orcamentario;
create policy orcamento_insert on public.obra_controle_orcamentario for insert to authenticated with check (exists(select 1 from public.obras o where o.id=obra_controle_orcamentario.obra_id and o.user_id=(select auth.uid())));
drop policy if exists orcamento_update on public.obra_controle_orcamentario;
create policy orcamento_update on public.obra_controle_orcamentario for update to authenticated using (exists(select 1 from public.obras o where o.id=obra_controle_orcamentario.obra_id and o.user_id=(select auth.uid()))) with check (exists(select 1 from public.obras o where o.id=obra_controle_orcamentario.obra_id and o.user_id=(select auth.uid())));
commit;
notify pgrst,'reload schema';
