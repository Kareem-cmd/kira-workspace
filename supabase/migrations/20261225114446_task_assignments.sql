begin;
set local lock_timeout = '5s';
set local search_path = pg_catalog;

-- A single current assignment per task. A new assignment invalidates older delivery attempts.
create table kira_private.task_mail (
 task_id uuid primary key references public.kira_records(id) on delete cascade,
 recipient text not null, dispatch uuid not null default gen_random_uuid(),
 sent_at timestamptz, retry_at timestamptz not null default now(), attempts int not null default 0
);
alter table kira_private.task_mail enable row level security;
revoke all on kira_private.task_mail from public,anon,authenticated;

alter function kira_private.kira_save(jsonb) rename to save_legacy;
revoke all on function kira_private.save_legacy(jsonb) from public,anon,authenticated;
create function kira_private.kira_save(payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
 m public.kira_members; prev public.kira_records; rid uuid; cid uuid; who text;
 d jsonb; stage text; fresh boolean; notify_member boolean;
begin
 if payload->>'kind' is distinct from 'task' or payload->>'action'='member' then
  return kira_private.save_legacy(payload);
 end if;
 m:=public.kira_current_member();
 if octet_length(payload::text)>500000 then raise exception 'الطلب غير صالح.'; end if;
 rid:=nullif(payload->>'id','')::uuid;
 cid:=nullif(payload->>'clientId','')::uuid;
 fresh:=rid is null;
 if not fresh then
  select * into prev from public.kira_records r where r.id=rid and r.kind='task'
   and (m.role='admin' or r.owner_email=m.email) for update;
  if not found then raise exception 'غير مسموح بتعديل هذه المهمة.' using errcode='42501'; end if;
  if cid is distinct from prev.client_id then
   if cid is null then raise exception 'غير مسموح بفصل المهمة عن عميلها.'; end if;
   raise exception 'لا يمكن نقل السجل لعميل آخر.';
  end if;
  if prev.version is distinct from (payload->>'version')::integer then
   raise exception 'تم تعديل المهمة. عدّل شخص آخر هذا السجل. حدّث البيانات وأعد المحاولة.' using errcode='40001';
  end if;
 end if;
 who:=coalesce(prev.owner_email,m.email);
 if m.role='admin' and (fresh or payload->>'assign'='true') then
  who:=coalesce(nullif(lower(trim(payload->>'owner')),''),who);
 end if;
 if not exists(select 1 from public.kira_members where active and email=who) then raise exception 'اختر مسؤولًا نشطًا.'; end if;
 if cid is not null and ((fresh and m.role='finance') or not public.kira_access_client(cid,m)) then
  raise exception 'غير مسموح بربط المهمة بهذا العميل.' using errcode='42501';
 end if;
 d:=payload->'data';
 stage:=d->>'status';
 if stage='قيد التنفيذ' then d:=jsonb_set(d,'{status}','"مفتوحة"'); end if;
 d:=public.kira_validate('task',d);
 d:=jsonb_set(d,'{status}',to_jsonb(stage));
 if coalesce(d->>'dueTime','')<>'' and (coalesce(d->>'due','')='' or d->>'dueTime'!~'^([01][0-9]|2[0-3]):[0-5][0-9]$') then
  raise exception 'راجع تاريخ ووقت التسليم.';
 end if;
 if nullif(d->>'projectId','') is not null and not exists(select 1 from public.kira_records
  where kind='project' and client_id=cid and id=(d->>'projectId')::uuid) then raise exception 'المشروع غير مرتبط بالعميل.'; end if;
 notify_member:=m.role='admin' and who<>m.email and (fresh or who<>prev.owner_email) and stage<>'مكتملة';
 d:=d-'assignedBy'-'mail'-'attachments'-'fileCount';
 d:=d||jsonb_build_object('assignedBy',case when fresh or who<>prev.owner_email then m.name else coalesce(prev.data->>'assignedBy','') end);
 if fresh then
  insert into public.kira_records(kind,client_id,owner_email,data) values('task',cid,who,d) returning id into rid;
 else
  update public.kira_records set owner_email=who,data=d,version=version+1,updated_at=now() where id=rid;
 end if;
 if cid is not null then
  insert into public.kira_activities(client_id,actor,message) values(cid,m.name,(case when fresh then 'إضافة' else 'تحديث' end)||' متابعة: '||(d->>'title'));
 end if;
 if not fresh and (who<>prev.owner_email or stage='مكتملة') then
  delete from kira_private.task_mail where task_id=rid;
 end if;
 if notify_member then
  insert into kira_private.task_mail(task_id,recipient) values(rid,who);
 end if;
 return jsonb_build_object('id',rid,'notify',notify_member);
end $$;
revoke all on function kira_private.kira_save(jsonb) from public,anon,authenticated;
grant execute on function kira_private.kira_save(jsonb) to authenticated;

-- Only the notification function can reserve work and acknowledge delivery.
create function kira_private.task_dispatch(actor uuid, target uuid, receipt uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare job kira_private.task_mail; content jsonb;
begin
 if not exists(select 1 from public.kira_members where user_id=actor and active and role='admin') then
  raise exception 'Admin required' using errcode='42501';
 end if;
 if receipt is not null then
  update kira_private.task_mail set sent_at=now() where task_id=target and dispatch=receipt;
  return jsonb_build_object('done',found);
 end if;
 select j.* into job from kira_private.task_mail j join public.kira_records r on r.id=j.task_id
 join public.kira_members m on m.email=j.recipient
 where m.active and r.kind='task' and r.owner_email=j.recipient and r.data->>'status'<>'مكتملة'
 and j.sent_at is null and j.retry_at<=now() and j.attempts<6 and (target is null or j.task_id=target)
 order by j.retry_at limit 1 for update of j skip locked;
 if not found then return '{}'::jsonb; end if;
 update kira_private.task_mail set attempts=attempts+1, retry_at=now()+interval '90 seconds'*(attempts+1)
 where task_id=job.task_id;
 select data into content from public.kira_records where id=job.task_id;
 return jsonb_build_object('id',job.task_id,'receipt',job.dispatch,'email',job.recipient,
 'title',content->>'title','due',content->>'due','time',content->>'dueTime','by',content->>'assignedBy');
end $$;
create function public.kira_task_dispatch(actor uuid, target uuid, receipt uuid) returns jsonb
language sql security invoker set search_path = '' as $$ select kira_private.task_dispatch($1,$2,$3) $$;
revoke all on function public.kira_task_dispatch(uuid,uuid,uuid),kira_private.task_dispatch(uuid,uuid,uuid) from public,anon,authenticated;
grant usage on schema kira_private to service_role;
grant execute on function public.kira_task_dispatch(uuid,uuid,uuid),kira_private.task_dispatch(uuid,uuid,uuid) to service_role;

-- Keep attachments out of workspace snapshots. Re-check membership for every file request.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('kira-tasks','kira-tasks',false,10485760,array['application/pdf','image/jpeg','image/png','image/webp','text/plain','application/zip','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.openxmlformats-officedocument.presentationml.presentation']);
create function kira_private.task_file(path text) returns boolean
language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.kira_members m join public.kira_records r
 on r.kind='task' and (m.role='admin' or m.email=r.owner_email)
 where m.active and m.user_id=auth.uid() and r.id::text=split_part(path,'/',1)
 and path~'^[a-f0-9-]{36}/[a-f0-9-]{36}_[A-Za-z0-9_-]{1,240}[.](pdf|jpg|jpeg|png|webp|txt|zip|docx|xlsx|pptx)$')
$$;
revoke all on function kira_private.task_file(text) from public,anon,authenticated;
grant execute on function kira_private.task_file(text) to authenticated;
create policy kira_task_file_read on storage.objects for select to authenticated
 using(bucket_id='kira-tasks' and kira_private.task_file(name));
create policy kira_task_file_add on storage.objects for insert to authenticated
 with check(bucket_id='kira-tasks' and kira_private.task_file(name));
create policy kira_task_file_remove on storage.objects for delete to authenticated
 using(bucket_id='kira-tasks' and kira_private.task_file(name));

alter function kira_private.workspace_rows() rename to workspace_visible;
revoke all on function kira_private.workspace_visible() from public,anon,authenticated;
create function kira_private.workspace_rows() returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare s jsonb; enriched jsonb;
begin
 s:=kira_private.workspace_visible();
 select coalesce(jsonb_agg(case when r->>'kind'='task' and (s#>>'{me,role}'='admin' or s#>>'{me,email}'=r->>'owner') then
  r||jsonb_build_object('fileCount',coalesce(f.n,0),'mail',case when s#>>'{me,role}'='admin' and j.task_id is not null then
   case when j.sent_at is not null then 'sent' when j.attempts>=6 then 'failed' when j.attempts>0 then 'retry' else 'pending' end end)
  else r end order by ord),'[]'::jsonb) into enriched
 from jsonb_array_elements(s->'rows') with ordinality x(r,ord)
 left join kira_private.task_mail j on j.task_id=(r->>'id')::uuid
 left join (select split_part(name,'/',1) as id,count(*) as n from storage.objects where bucket_id='kira-tasks' group by 1) f on f.id=r->>'id';
 return jsonb_set(s,'{rows}',enriched);
end $$;
revoke all on function kira_private.workspace_rows() from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
