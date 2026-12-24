begin;
set local lock_timeout = '5s';
set local search_path = pg_catalog;

create or replace function public.kira_visible(r public.kira_records,m public.kira_members) returns boolean
language sql stable security invoker set search_path = '' as $$
 select case when r.kind='task' and r.client_id is null then m.role='admin' or r.owner_email=m.email
 else m.role in ('admin','finance') or r.kind in ('settings','service') or
 (public.kira_access_client(case when r.kind='client' then r.id else r.client_id end,m) and
 (m.role<>'delivery' or r.kind not in ('deal','document','payment'))) end
$$;
revoke all on function public.kira_visible(public.kira_records,public.kira_members) from public,anon,authenticated;

alter function kira_private.kira_save(jsonb) rename to save_linked;
revoke all on function kira_private.save_linked(jsonb) from public,anon,authenticated;
create function kira_private.kira_save(payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.kira_members; d jsonb; rid uuid; prev public.kira_records;
begin
 if payload->>'kind' is distinct from 'task' or nullif(payload->>'clientId','') is not null or payload->>'action'='member' then
  return kira_private.save_linked(payload);
 end if;
 m:=public.kira_current_member();
 if octet_length(payload::text)>500000 then raise exception 'الطلب غير صالح.'; end if;
 d:=public.kira_validate('task',payload->'data');
 if nullif(d->>'projectId','') is not null then raise exception 'المشروع يحتاج إلى عميل.'; end if;
 rid:=nullif(payload->>'id','')::uuid;
 if rid is null then
  insert into public.kira_records(kind,owner_email,data) values('task',m.email,d) returning id into rid;
 else
  select * into prev from public.kira_records r where r.id=rid and r.kind='task' and r.client_id is null
   and (m.role='admin' or r.owner_email=m.email) for update;
  if not found then raise exception 'غير مسموح بتعديل هذه المهمة.' using errcode='42501'; end if;
  if prev.version is distinct from (payload->>'version')::integer then
   raise exception 'تم تعديل المهمة. حدّث البيانات وأعد المحاولة.' using errcode='40001';
  end if;
  update public.kira_records set data=d,version=version+1,updated_at=now() where id=rid;
 end if;
 return jsonb_build_object('id',rid);
end $$;
revoke all on function kira_private.kira_save(jsonb) from public,anon,authenticated;
grant execute on function kira_private.kira_save(jsonb) to authenticated;
commit;
