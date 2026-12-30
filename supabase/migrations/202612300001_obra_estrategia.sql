-- Histórico independente do financeiro. A correção de um evento cria outra revisão.
create table public.obra_estrategia (
 obra_id text not null references public.obras(id) on delete cascade,
 kind text not null check(kind in ('action','audit','snapshot')),
 subject text not null check(length(subject) between 1 and 512),
 revision integer not null check(revision>0),
 payload jsonb not null check(jsonb_typeof(payload)='object' and length(payload::text)<=32000 and payload ? 'status' and payload ? 'note'),
 author uuid not null default auth.uid(),
 created_at timestamptz not null default now(),
 primary key(obra_id,kind,subject,revision)
);
alter table public.obra_estrategia enable row level security;
revoke all on public.obra_estrategia from public,anon,authenticated;
grant select,insert(obra_id,kind,subject,revision,payload) on public.obra_estrategia to authenticated;
create policy estrategia_ler on public.obra_estrategia for select to authenticated using (exists(select 1 from public.obras o where o.id=obra_estrategia.obra_id and o.user_id=(select auth.uid()))
 or exists(select 1 from public.obra_financeiro_acessos a where a.obra_id=obra_estrategia.obra_id and a.user_id=(select auth.uid()))
 or exists(select 1 from public.obra_financeiro_gestores g where g.user_id=(select auth.uid())));
create policy estrategia_registrar on public.obra_estrategia for insert to authenticated with check (author=(select auth.uid()) and (exists(select 1 from public.obras o where o.id=obra_estrategia.obra_id and o.user_id=(select auth.uid()))
 or exists(select 1 from public.obra_financeiro_acessos a where a.obra_id=obra_estrategia.obra_id and a.user_id=(select auth.uid()))
 or exists(select 1 from public.obra_financeiro_gestores g where g.user_id=(select auth.uid()))));
create index obra_estrategia_historico on public.obra_estrategia(obra_id,created_at desc);
