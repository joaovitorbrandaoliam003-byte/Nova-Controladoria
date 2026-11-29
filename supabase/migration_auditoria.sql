begin;
create table if not exists public.obra_auditoria (
 id bigint generated always as identity primary key,
 obra_id text not null,
 owner_id uuid not null,
 actor_id uuid,
 actor_label text,
 entity text not null,
 record_id text not null,
 action text not null check(action in ('INSERT','UPDATE','DELETE')),
 old_data jsonb,
 new_data jsonb,
 recorded_at timestamptz not null default now()
);
create index if not exists idx_auditoria_owner_date on public.obra_auditoria(owner_id,recorded_at desc);
alter table public.obra_auditoria enable row level security;
revoke all on public.obra_auditoria from public, anon, authenticated;
grant select on public.obra_auditoria to authenticated;
drop policy if exists auditoria_owner_select on public.obra_auditoria;
create policy auditoria_owner_select on public.obra_auditoria for select to authenticated
using (owner_id=(select auth.uid()));
create or replace function public.record_obra_audit() returns trigger
language plpgsql security definer set search_path=pg_catalog,public as $$
declare before_row jsonb; after_row jsonb; row_data jsonb; project_id text; project_owner uuid;
begin
 if TG_OP <> 'INSERT' then before_row:=to_jsonb(old); end if;
 if TG_OP <> 'DELETE' then after_row:=to_jsonb(new); end if;
 if TG_OP='UPDATE' and before_row=after_row then return new; end if;
 row_data:=coalesce(after_row,before_row);
 if TG_TABLE_NAME='obras' then
   project_id:=row_data->>'id';
   project_owner:=(coalesce(before_row,after_row)->>'user_id')::uuid;
 else
   project_id:=row_data->>'obra_id';
   select o.user_id into project_owner from public.obras o where o.id=project_id;
 end if;
 if project_owner is not null then
   insert into public.obra_auditoria(obra_id,owner_id,actor_id,actor_label,entity,record_id,action,old_data,new_data)
   values(project_id,project_owner,auth.uid(),nullif(auth.jwt()->>'email',''),TG_TABLE_NAME,row_data->>'id',TG_OP,before_row,after_row);
 end if;
 if TG_OP='DELETE' then return old; end if;
 return new;
end $$;
revoke all on function public.record_obra_audit() from public, anon, authenticated;
drop trigger if exists trg_audit_obras on public.obras;
create trigger trg_audit_obras after insert or update or delete on public.obras for each row execute function public.record_obra_audit();
drop trigger if exists trg_audit_centros on public.centros_custo;
create trigger trg_audit_centros after insert or update or delete on public.centros_custo for each row execute function public.record_obra_audit();
drop trigger if exists trg_audit_lancamentos on public.lancamentos;
create trigger trg_audit_lancamentos after insert or update or delete on public.lancamentos for each row execute function public.record_obra_audit();
drop trigger if exists trg_audit_etapas on public.obra_cronograma_etapas;
create trigger trg_audit_etapas after insert or update or delete on public.obra_cronograma_etapas for each row execute function public.record_obra_audit();
commit;
notify pgrst, 'reload schema';
