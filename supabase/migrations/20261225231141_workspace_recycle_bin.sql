begin;
set local lock_timeout='5s';
set local search_path=pg_catalog;

-- Reuse the existing exclusion list. NULL batches belong to the legacy test archive.
alter table kira_private.archived add column batch uuid references public.kira_records(id), add column actor text;
create index archived_batch on kira_private.archived(batch);
alter table public.kira_finance add column trashed_at timestamptz, add column trashed_by text;

-- References stored in data are scoped to the same client by the save functions.
create function kira_private.parents(cid uuid,d jsonb) returns text[]
language sql immutable security invoker set search_path='' as $$
 select array_remove(array[cid::text,lower(d->>'dealId'),lower(d->>'projectId'),lower(d->>'sourceId'),lower(d->>'documentId')],null::text)
$$;
revoke all on function kira_private.parents(uuid,jsonb) from public,anon,authenticated;

-- Only invoked inside the authenticated operations boundary.
create function kira_private.recycle(p jsonb, m public.kira_members) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare
 a text:=p->>'action'; tid uuid:=(p->>'id')::uuid; k text:=p->>'kind'; v integer:=(p->>'version')::integer;
 r public.kira_records; result jsonb; affected int; paid numeric;
begin
 if m.role is distinct from 'admin' then raise exception 'غير مسموح. سلة المحذوفات للمدير فقط.' using errcode='42501'; end if;
 if a='bin' then
  select coalesce(jsonb_agg(b order by b.saved desc),'[]') into result from (
   select x.id,x.kind,x.version,z.saved,coalesce(x.data->>'title',x.data->>'name',nullif(x.data->>'reference',''),x.data->>'date') as title,
    (select count(*) from kira_private.archived h where h.batch=x.id) as count
   from public.kira_records x join kira_private.archived z on z.task=x.id and z.batch=x.id
   union all select f.id,'finance',f.version,f.trashed_at,f.data->>'title',1 from public.kira_finance f where f.trashed_at is not null
  ) b;
  return result;
 end if;

 -- Exclusive only for trash/restore. Normal saves and other operations can run concurrently.
 perform pg_advisory_xact_lock(110985,25);
 if k='finance' then
  update public.kira_finance set version=version+1,
    trashed_at=case when a='trash' then now() end,trashed_by=case when a='trash' then m.email end
   where id=tid and version=v and ((a='trash' and trashed_at is null) or (a='restore' and trashed_at is not null));
  if not found then raise exception 'السجل المالي تغير. حدّث الصفحة وحاول تاني.'; end if;
  return jsonb_build_object('id',tid,'version',v+1);
 end if;
 select * into r from public.kira_records where id=tid and kind=k and kind<>'settings' and version=v for update;
 if not found then raise exception 'السجل تغير أو غير متاح. حدّث الصفحة وحاول تاني.'; end if;
 if a='trash' then
  if exists(select from kira_private.archived where task=tid) then raise exception 'السجل في السلة بالفعل.'; end if;
  if k in ('project','deal','document') and exists(
   select from public.kira_records x where x.client_id=r.client_id and x.id<>tid
     and tid::text=any(kira_private.parents(x.client_id,x.data))
     and not exists(select from kira_private.archived z where z.task=x.id)
  ) then raise exception 'فيه سجلات مرتبطة. انقلها أو احذفها الأول.'; end if;

  insert into kira_private.archived(task,batch,actor)
   select x.id,tid,m.email from public.kira_records x
   where (x.id=tid or (k='client' and x.client_id=tid))
     and not exists(select from kira_private.archived z where z.task=x.id);
  get diagnostics affected=row_count;
  if affected is distinct from (p->>'count')::int then raise exception 'عدد السجلات المرتبطة تغير. حدّث الصفحة وراجع الحذف.'; end if;
  update kira_private.sessions set stopped=now() where stopped is null and task in
   (select h.task from kira_private.archived h where h.batch=tid);
  -- A previously distributed URL must never become active again on restore.
  update kira_private.links set expires=now() where expires>now() and (client=tid or tid=any(selection));
 elsif a='restore' then
  if not exists(select from kira_private.archived where task=tid and batch=tid) then raise exception 'السجل غير متاح للاستعادة.'; end if;
  if exists(select from kira_private.archived h where h.batch is distinct from tid and h.task::text=any(kira_private.parents(r.client_id,r.data)))
   then raise exception 'استعد العميل أو السجل المرتبط الأول.'; end if;
  if k='payment' then
   select coalesce(sum((x.data->>'amount')::numeric),0) into paid from public.kira_records x
    where x.kind='payment' and x.data->>'documentId'=r.data->>'documentId'
      and not exists(select from kira_private.archived h where h.task=x.id);
   if round(paid+(r.data->>'amount')::numeric,2)>(select public.kira_total(data) from public.kira_records where id=(r.data->>'documentId')::uuid)
    then raise exception 'استعادة الدفعة هتتجاوز إجمالي الفاتورة. راجع الدفعات الأحدث.'; end if;
  end if;
 else raise exception 'إجراء غير مسموح'; end if;
 -- Invalidate stale tabs without touching the original dates, payload or file references.
 update public.kira_records set version=version+1 where id in (select h.task from kira_private.archived h where h.batch=tid);
 if a='restore' then delete from kira_private.archived where batch=tid; end if;
 return jsonb_build_object('id',tid,'version',v+1);
end $$;
revoke all on function kira_private.recycle(jsonb,public.kira_members) from public,anon,authenticated;


create or replace function kira_private.ops(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.kira_members; a text:=p->>'action'; tid uuid:=nullif(p->>'id','')::uuid; r public.kira_records;
 tag text[]; b text:=trim(p->>'text'); meet kira_private.meetings; selected uuid[]; k text; deadline timestamptz; result jsonb;
begin
 m:=public.kira_current_member();
 if octet_length(p::text)>24000 then raise exception 'الطلب كبير جدًا'; end if;
 if a in ('bin','trash','restore') then return kira_private.recycle(p,m); end if;
 perform pg_advisory_xact_lock_shared(110985,25);
 if a='read' then
  update kira_private.alerts set seen=true where person=m.email and not seen and (tid is null or id=tid);
 elsif a in ('thread','comment','start','stop') then
  select * into r from public.kira_records where id=tid and kind='task' and (m.role='admin' or owner_email=m.email)
   and not exists(select from kira_private.archived where task=tid) for update;
  if not found then raise exception 'مهمة غير متاحة' using errcode='42501'; end if;
  if a='comment' then
   if coalesce(length(b),0) not between 1 and 3000 then raise exception 'التعليق مطلوب وحتى ٣٠٠٠ حرف'; end if;
   tag:=array(select distinct jsonb_array_elements_text(p->'mentions'));
   if exists(select from unnest(tag) x where not exists(select from public.kira_members u where u.active and u.email=x and (u.role='admin' or u.email=r.owner_email))) then
    raise exception 'المنشن متاح للمسؤول والمديرين فقط'; end if;
   perform kira_private.log_work(tid,'comment',b,m,r.owner_email,tag);
  elsif a='start' then
   if r.data->>'status' not in ('مفتوحة','قيد التنفيذ','مطلوب تعديل') then raise exception 'غيّر حالة المهمة لقيد التنفيذ أولًا'; end if;
   if exists(select from kira_private.sessions where person=m.email and stopped is null) then raise exception 'أوقف المؤقت الحالي أولًا'; end if;
   insert into kira_private.sessions(task,person) values(tid,m.email);
  elsif a='stop' then
   update kira_private.sessions set stopped=now() where person=m.email and task=tid and stopped is null;
  end if;
  return jsonb_build_object('events',coalesce((select jsonb_agg(jsonb_build_object('id',id,'by',author,'kind',kind,'text',body,'at',created,'mentions',mentions) order by created desc) from kira_private.events where task=tid),'[]'),
   'time',coalesce((select jsonb_agg(jsonb_build_object('person',person,'start',started,'stop',stopped) order by started desc) from kira_private.sessions where task=tid and (person=m.email or m.role='admin')),'[]'));
 elsif a='meeting' then
  if coalesce(length(b),0) not between 1 and 170 or length(p->>'notes')>2000 or coalesce(p->>'date','')!~'^\d{4}-\d\d-\d\dT\d\d:\d\d$' then raise exception 'راجع اسم وموعد الاجتماع'; end if;
  tag:=array(select distinct x from unnest(array(select jsonb_array_elements_text(p->'guests'))||array[m.email]) x);
  if exists(select from unnest(tag) x where not exists(select from public.kira_members u where u.email=x and u.active)) then raise exception 'اختار أعضاء نشطين'; end if;
  deadline:=(p->>'date')::timestamp at time zone 'Africa/Cairo';
  if to_char(deadline at time zone 'Africa/Cairo','YYYY-MM-DD"T"HH24:MI')<>p->>'date' then raise exception 'وقت غير متاح في القاهرة'; end if;
  if tid is not null then
   select * into meet from kira_private.meetings where id=tid and (host=m.email or m.role='admin') and not cancelled for update;
   if not found then raise exception 'تعديل غير مسموح'; end if;
   tag:=array(select distinct unnest(tag||array[meet.host]));
   update kira_private.meetings set title=b,starts=deadline,guests=tag,minutes=(p->>'minutes')::int,notes=coalesce(p->>'notes','') where id=tid;
  else
   insert into kira_private.meetings(host,title,starts,minutes,guests,notes) values(m.email,b,deadline,(p->>'minutes')::int,tag,coalesce(p->>'notes','')) returning id into tid;
  end if;
  insert into kira_private.alerts(person,meeting,body) select x,tid,m.name||case when meet.id is null then ' · اجتماع جديد' else ' · تغيير اجتماع' end from unnest(tag) x where x<>m.email;
 elsif a='cancel' then
  update kira_private.meetings set cancelled=true where id=tid and (host=m.email or m.role='admin') and not cancelled returning * into meet;
  if not found then raise exception 'إلغاء غير مسموح'; end if;
  insert into kira_private.alerts(person,meeting,body) select x,tid,m.name||' · إلغاء اجتماع' from unnest(meet.guests) x where x<>m.email;
 elsif m.role='admin' and a in ('share','revoke') then
  if not exists(select from public.kira_records where id=tid and kind='client') then raise exception 'راجع العميل'; end if;
  if a='revoke' then delete from kira_private.links where client=tid;return '{}'::jsonb;end if;
  selected:=array(select distinct jsonb_array_elements_text(p->'selection')::uuid);
  if exists(select from kira_private.archived where task=tid or task=any(selected)) then raise exception 'سجل محذوف لا يمكن مشاركته.'; end if;
  if cardinality(selected) not between 1 and 100 or exists(select from unnest(selected) i where not exists(select from public.kira_records v where v.id=i and v.client_id=tid and (v.kind='project' or (v.kind='document' and v.data->>'status'='صادر')))) then raise exception 'اختر مشاريع أو مستندات صادرة لنفس العميل'; end if;
  k:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
  deadline:=now()+make_interval(days=>least(30,greatest(1,coalesce((p->>'days')::integer,7))));
  insert into kira_private.links(client,digest,expires,selection,label,creator) values(tid,sha256(convert_to(k,'UTF8')),deadline,selected,left(coalesce(b,''),600),m.email)
   on conflict(client) do update set digest=excluded.digest,expires=excluded.expires,selection=excluded.selection,label=excluded.label,creator=excluded.creator;
  return jsonb_build_object('key',k,'until',deadline);
 elsif m.role='admin' and a='backup' then
  select payload into result from kira_private.copies where stamp=(p->>'day')::date;
  if result is null then raise exception 'النسخة غير متاحة'; end if;
  return result;
 elsif m.role='admin' and a='restoreTask' then
  if exists(select from kira_private.archived where task=tid and batch is not null) then raise exception 'استخدم سلة المحذوفات.'; end if;
  if exists(select from public.kira_records x join kira_private.archived h on h.task::text=any(kira_private.parents(x.client_id,x.data)) where x.id=tid) then raise exception 'استعد العميل أو السجل المرتبط الأول.'; end if;
  delete from kira_private.archived where task=tid and batch is null;
 else raise exception 'إجراء غير مسموح' using errcode='42501';
 end if;
 return jsonb_build_object('id',tid);
end $$;

create or replace function kira_private.kira_save(payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
 m public.kira_members; prev public.kira_records; rid uuid; cid uuid; who text;
 d jsonb; stage text; fresh boolean; notify_member boolean; requires_review boolean; reason text;
begin
 perform pg_advisory_xact_lock_shared(110985,25);
 if payload->>'action' is distinct from 'member' and exists(
  select from kira_private.archived h where h.task=nullif(payload->>'id','')::uuid
    or h.task::text=any(kira_private.parents(nullif(payload->>'clientId','')::uuid,payload->'data'))
 ) then raise exception 'السجل أو أحد ارتباطاته في سلة المحذوفات.'; end if;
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
  if exists(select from kira_private.archived where task=rid) then raise exception 'المهمة مؤرشفة.'; end if;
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
 if stage is null or stage not in ('مفتوحة','قيد التنفيذ','متوقفة','قيد المراجعة','مطلوب تعديل','مكتملة') then raise exception 'حالة المهمة غير صحيحة.'; end if;
 requires_review:=cid is not null or coalesce(prev.data->>'requiresReview'='true',false)
  or (m.role='admin' and who<>m.email) or stage in ('قيد المراجعة','مطلوب تعديل');
 if m.role<>'admin' and (stage='مطلوب تعديل' and prev.data->>'status' is distinct from stage
   or requires_review and (stage='مكتملة' or prev.data->>'status'='مكتملة')) then
   raise exception 'الاعتماد وطلب التعديلات وإعادة فتح العمل المعتمد للمدير فقط.' using errcode='42501';
 end if;
 reason:=left(trim(coalesce(payload->>'reviewNote','')),1000);
 if stage='مطلوب تعديل' and prev.data->>'status' is distinct from stage and reason='' then raise exception 'اكتب التعديلات المطلوبة.'; end if;
 if jsonb_typeof(coalesce(d->'steps','[]')) is distinct from 'array' or jsonb_array_length(coalesce(d->'steps','[]'))>40
 or exists(select from jsonb_array_elements(coalesce(d->'steps','[]')) s where jsonb_typeof(s->'text') is distinct from 'string' or length(trim(s->>'text')) not between 1 and 220 or jsonb_typeof(s->'done') is distinct from 'boolean') then raise exception 'راجع خطوات المهمة.'; end if;
 if stage not in ('مفتوحة','مكتملة') then d:=jsonb_set(d,'{status}','"مفتوحة"'); end if;
 d:=public.kira_validate('task',d);
 d:=jsonb_set(d,'{status}',to_jsonb(stage));
 if coalesce(d->>'dueTime','')<>'' and (coalesce(d->>'due','')='' or d->>'dueTime'!~'^([01][0-9]|2[0-3]):[0-5][0-9]$') then
  raise exception 'راجع تاريخ ووقت التسليم.';
 end if;
 if nullif(d->>'projectId','') is not null and not exists(select 1 from public.kira_records
  where kind='project' and client_id=cid and id=(d->>'projectId')::uuid) then raise exception 'المشروع غير مرتبط بالعميل.'; end if;
 notify_member:=m.role='admin' and who<>m.email and (fresh or who<>prev.owner_email) and stage<>'مكتملة';
 d:=jsonb_set(d,'{requiresReview}',to_jsonb(requires_review));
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
 if not fresh and (prev.owner_email<>who or stage in ('مكتملة','قيد المراجعة','متوقفة','مطلوب تعديل')) then
  update kira_private.sessions set stopped=now() where task=rid and stopped is null;
 end if;
 if fresh or prev.owner_email<>who then
  perform kira_private.log_work(rid,'assign','إسناد إلى '||(select name from public.kira_members where email=who)||' · '||stage,m,who);
 end if;
 if (not fresh and prev.data->>'status' is distinct from stage) or (fresh and stage='مطلوب تعديل') then
  perform kira_private.log_work(rid,case when stage='قيد المراجعة' then 'review' else 'state' end,
  (case when stage='مكتملة' and requires_review then 'تم الاعتماد' else stage end)||case when reason<>'' then ' · '||reason else '' end,m,who);
 elsif not fresh and prev.owner_email=who and (prev.data->>'due' is distinct from d->>'due' or prev.data->>'dueTime' is distinct from d->>'dueTime') then
  perform kira_private.log_work(rid,'date','تغيير موعد التسليم',m,who);
 end if;
 return jsonb_build_object('id',rid,'notify',notify_member);
end $$;

create or replace function public.kira_access_client(cid uuid, m public.kira_members) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.kira_records c where c.id=cid and not exists(select from kira_private.archived where task=c.id) and c.kind='client' and
 (m.role in ('admin','finance') or c.owner_email=m.email or exists(select 1 from public.kira_records a where a.client_id=c.id and a.owner_email=m.email and not exists(select from kira_private.archived where task=a.id))))
$$;

create or replace function kira_private.save_linked(payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare m public.kira_members; k text; d jsonb; rid uuid; cid uuid; own text; old public.kira_records; related public.kira_records; studio jsonb; client_data jsonb; n numeric; paid numeric; msg text; v jsonb; member_email text; is_new boolean;
begin
 m:=public.kira_current_member();
 if payload is null or jsonb_typeof(payload)<>'object' or octet_length(payload::text)>500000 then raise exception 'الطلب غير صالح.'; end if;
 if payload->>'action'='member' then
  if m.role<>'admin' then raise exception 'إدارة الفريق متاحة للمدير فقط.' using errcode='42501'; end if;
  v:=payload->'member';member_email:=lower(trim(v->>'email'));
  if member_email is null or member_email!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or length(member_email)>254 or length(trim(coalesce(v->>'name',''))) not between 1 and 150 or coalesce(v->>'role','') not in ('admin','sales','delivery','finance') or coalesce(v->>'active','') not in ('0','1') then raise exception 'راجع بيانات عضو الفريق.'; end if;
  if member_email=m.email and (v->>'role'<>'admin' or v->>'active'<>'1') then raise exception 'لا يمكنك إلغاء صلاحيات حسابك الحالي.'; end if;
  insert into public.kira_members(email,name,role,active) values(member_email,trim(v->>'name'),v->>'role',(v->>'active')='1') on conflict(email) do update set name=excluded.name,role=excluded.role,active=excluded.active;
  insert into public.kira_activities(actor,message) values(m.name,'تحديث عضو الفريق: '||(v->>'name'));
  return jsonb_build_object('ok',true);
 end if;
 k:=payload->>'kind';
 if k is null or k not in ('client','deal','task','project','document','note','payment','service','settings') then raise exception 'نوع السجل غير صحيح.'; end if;
 if not (m.role='admin' or (m.role='sales' and k in ('client','deal','task','note','document')) or (m.role='delivery' and k in ('task','project','note')) or (m.role='finance' and k in ('document','payment','note'))) then raise exception 'غير مسموح بهذا الإجراء.' using errcode='42501'; end if;
 rid:=nullif(payload->>'id','')::uuid;is_new:=rid is null;
 if not is_new then
  select * into old from public.kira_records where id=rid for update;
  if not found then raise exception 'السجل غير موجود.'; end if;
  if old.kind<>k then raise exception 'نوع السجل غير صحيح.'; end if;
  if not public.kira_visible(old,m) or (m.role='sales' and old.owner_email<>m.email) then raise exception 'غير مسموح بتعديل هذا السجل.' using errcode='42501'; end if;
  if old.version is distinct from (payload->>'version')::integer then raise exception 'عدّل شخص آخر هذا السجل. حدث البيانات وأعد المحاولة.' using errcode='40001'; end if;
  if k='payment' or (k='document' and old.data->>'status'='صادر') then raise exception 'السجل الصادر ثابت. أنشئ نسخة جديدة للتعديل.'; end if;
 end if;
 if m.role='admin' then own:=coalesce(nullif(payload->>'owner',''),m.email);else own:=case when is_new then m.email else old.owner_email end;end if;
 if not exists(select 1 from public.kira_members where email=own and active) then raise exception 'اختر مسؤولًا نشطًا.'; end if;
 cid:=case when k in ('client','service','settings') then null else nullif(payload->>'clientId','')::uuid end;
 if k not in ('client','service','settings') and (cid is null or not public.kira_access_client(cid,m)) then raise exception 'اختر عميلًا متاحًا لك.' using errcode='42501'; end if;
 if not is_new and cid is distinct from old.client_id then raise exception 'لا يمكن نقل السجل لعميل آخر.'; end if;
 d:=public.kira_validate(k,payload->'data');
 if k='deal' then
  d:=jsonb_set(d,'{closedAt}',to_jsonb(case when d->>'stage' in ('مكتسبة','مفقودة') then case when not is_new and old.data->>'stage'=d->>'stage' then coalesce(old.data->>'closedAt','') when is_new and d->>'imported'='true' then '' else to_char(now() at time zone 'Africa/Cairo','YYYY-MM-DD') end else '' end));
 end if;
 if k='task' and nullif(d->>'projectId','') is not null then
  if not exists(select 1 from public.kira_records where id=(d->>'projectId')::uuid and kind='project' and client_id=cid) then raise exception 'المشروع غير مرتبط بالعميل.'; end if;
 end if;
 if k in ('project','document') and nullif(d->>'dealId','') is not null then
  if not exists(select 1 from public.kira_records where id=(d->>'dealId')::uuid and kind='deal' and client_id=cid) then raise exception 'الفرصة غير مرتبطة بالعميل.'; end if;
 end if;
 if k='document' then
  if m.role='sales' and d->>'docKind'='invoice' then raise exception 'الفواتير للحسابات والمدير فقط.' using errcode='42501'; end if;
  if nullif(d->>'sourceId','') is not null and not exists(select 1 from public.kira_records where id=(d->>'sourceId')::uuid and kind='document' and client_id=cid) then raise exception 'المستند المصدر غير صحيح.'; end if;
  d:=(d-'clientSnapshot'-'studioSnapshot')||jsonb_build_object('number','');
  if d->>'status'='صادر' then
   select data into studio from public.kira_records where kind='settings';
   if studio is null then raise exception 'أكمل بيانات الاستوديو قبل إصدار المستند.'; end if;
   if nullif(d->>'date','') is null then raise exception 'تاريخ الإصدار مطلوب.'; end if;
   select data into client_data from public.kira_records where id=cid;
   d:=d||jsonb_build_object('number','KR-'||case d->>'docKind' when 'quote' then 'QT' when 'proposal' then 'PR' when 'contract' then 'CT' else 'INV' end||'-'||to_char(now(),'YYYY')||'-'||upper(substr(gen_random_uuid()::text,1,8)),'clientSnapshot',client_data,'studioSnapshot',studio);
  end if;
 end if;
 if k='payment' then
  -- Serializes all payments on the same invoice, preventing concurrent overpayment.
  select * into related from public.kira_records where id=(d->>'documentId')::uuid for update;
  if not found or related.kind<>'document' or related.client_id is distinct from cid or related.data->>'docKind'<>'invoice' or related.data->>'status'<>'صادر' then raise exception 'اختر فاتورة صادرة لنفس العميل.'; end if;
  select coalesce(sum((data->>'amount')::numeric),0) into paid from public.kira_records where kind='payment' and data->>'documentId'=related.id::text and not exists(select from kira_private.archived where task=public.kira_records.id);
  if round((d->>'amount')::numeric+paid,2)>public.kira_total(related.data) then raise exception 'المبلغ أكبر من المتبقي على الفاتورة.'; end if;
 end if;
 if is_new then
  insert into public.kira_records(kind,client_id,owner_email,data) values(k,cid,own,d) returning id into rid;
 else
  update public.kira_records set data=d,owner_email=own,version=version+1,updated_at=now() where id=rid;
 end if;
 msg:=case when is_new then 'إضافة ' else 'تحديث ' end||case k when 'client' then 'عميل' when 'deal' then 'فرصة' when 'task' then 'متابعة' when 'project' then 'مشروع' when 'document' then 'مستند' when 'note' then 'تواصل' when 'payment' then 'دفعة' when 'service' then 'خدمة' else 'بيانات الاستوديو' end||': '||coalesce(d->>'title',d->>'name',d->>'reference','');
 insert into public.kira_activities(client_id,actor,message) values(case when k='client' then rid else cid end,m.name,msg);
 return jsonb_build_object('id',rid);
end $$;

create or replace function kira_private.workspace_rows() returns jsonb language plpgsql security invoker set search_path='' as $$
declare s jsonb; u text; boss boolean; updated jsonb; alerts jsonb; meetings jsonb; extras jsonb:='{}';
begin
 s:=kira_private.base_tasks(); u:=s#>>'{me,email}'; boss:=s#>>'{me,role}'='admin';
 with clocks as (
 select task,sum(extract(epoch from stopped-started))::bigint as seconds,min(started) filter(where stopped is null and person=u) as started
 from kira_private.sessions where person=u or boss group by task
 ),notes as (select task,count(*) n from kira_private.events where kind='comment' group by task)
 select coalesce(jsonb_agg(case when r->>'kind'='task' and (boss or u=r->>'owner') then r||jsonb_build_object(
  'seconds',coalesce(c.seconds,0),'started',c.started,'comments',coalesce(n.n,0)) else r end order by ord),'[]') into updated
 from jsonb_array_elements(s->'rows') with ordinality x(r,ord)
 left join clocks c on c.task=(r->>'id')::uuid left join notes n on n.task=(r->>'id')::uuid
 where not exists(select from kira_private.archived where task=(r->>'id')::uuid);
 select coalesce(jsonb_agg(z order by z.at desc),'[]') into alerts from (
  select a.id,a.task,a.meeting,a.body,a.seen,a.created as at,coalesce(t.data->>'title',e.title) as title
  from kira_private.alerts a left join public.kira_records t on t.id=a.task left join kira_private.meetings e on e.id=a.meeting
  where a.person=u and ((t.kind='task' and (boss or t.owner_email=u) and not exists(select from kira_private.archived where task=t.id))
   or (e.id is not null and u=any(e.guests))) order by a.created desc limit 100
 ) z;
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'title',title,'host',host,'minutes',minutes,'notes',notes,'guests',guests,
 'date',to_char(starts at time zone 'Africa/Cairo','YYYY-MM-DD"T"HH24:MI')) order by starts),'[]') into meetings
 from kira_private.meetings where not cancelled and (boss or u=any(guests));
 if boss then
  extras:=jsonb_build_object(
  'shares',coalesce((select jsonb_agg(jsonb_build_object('client',client,'until',expires,'selection',selection,'message',label)) from kira_private.links where expires>now()),'[]'),
  'copies',coalesce((select jsonb_agg(jsonb_build_object('day',stamp,'created',created,'bytes',pg_column_size(payload)) order by stamp desc) from kira_private.copies),'[]'),
  'binEnabled',true,'archived',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'title',r.data->>'title')) from public.kira_records r join kira_private.archived a on a.task=r.id where a.batch is null),'[]'));
 end if;
 s:=jsonb_set(s,'{activities}',coalesce((select jsonb_agg(item order by ord) from jsonb_array_elements(s->'activities') with ordinality as x(item,ord)
  where not exists(select from kira_private.archived h where h.task=nullif(item->>'clientId','')::uuid)),'[]'));
 return s||jsonb_build_object('rows',updated,'inbox',alerts,'meetings',meetings)||extras;
end $$;

create or replace function kira_private.kira_workspace() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  snapshot jsonb;
  period text := to_char(now() at time zone 'Africa/Cairo','YYYY-MM');
  weights jsonb;
  task_pts integer := 10;
  deal_pts integer := 50;
  totals jsonb;
begin
  if auth.uid() is null then raise exception 'سجل الدخول أولًا.' using errcode='28000'; end if;
  snapshot := kira_private.workspace_rows();
  select data->'league' into weights from public.kira_records where kind='settings';
  if jsonb_typeof(weights->'task')='number' and weights->>'task' ~ '^([1-9][0-9]{0,2}|1000)$' then
    task_pts := (weights->>'task')::integer;
  end if;
  if jsonb_typeof(weights->'deal')='number' and weights->>'deal' ~ '^([1-9][0-9]{0,2}|1000)$' then
    deal_pts := (weights->>'deal')::integer;
  end if;
  with earned as (
    select owner_email, kind from public.kira_records
    where not exists(select from kira_private.archived where task=public.kira_records.id) and ((kind='task' and data->>'status'='مكتملة' and
      left(coalesce(nullif(data->>'completedOn',''),to_char(updated_at at time zone 'Africa/Cairo','YYYY-MM-DD')),8)=period||'-')
    or (kind='deal' and data->>'stage'='مكتسبة' and left(data->>'closedAt',8)=period||'-'))
  ), scores as (
    select m.email, count(*) filter(where e.kind='task') as tasks, count(*) filter(where e.kind='deal') as deals
    from public.kira_members m left join earned e on e.owner_email=m.email
    where m.active group by m.email
  )
  select coalesce(jsonb_agg(jsonb_build_object('email',email,'tasks',tasks,'deals',deals,
    'points',tasks*task_pts+deals*deal_pts) order by email),'[]'::jsonb) into totals from scores;
  return snapshot || jsonb_build_object('scores',jsonb_build_object('month',period,'totals',totals));
end $$;

create or replace function kira_private.task_file(path text) returns boolean
language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.kira_members m join public.kira_records r
 on r.kind='task' and (m.role='admin' or m.email=r.owner_email)
 where not exists(select from kira_private.archived where task=r.id) and m.active and m.user_id=auth.uid() and r.id::text=split_part(path,'/',1)
 and path~'^[a-f0-9-]{36}/[a-f0-9-]{36}_[A-Za-z0-9_-]{1,240}[.](pdf|jpg|jpeg|png|webp|txt|zip|docx|xlsx|pptx)$')
$$;

create or replace function kira_private.task_dispatch(actor uuid, target uuid, receipt uuid) returns jsonb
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
 where not exists(select from kira_private.archived where task=r.id) and m.active and r.kind='task' and r.owner_email=j.recipient and r.data->>'status'<>'مكتملة'
 and j.sent_at is null and j.retry_at<=now() and j.attempts<6 and (target is null or j.task_id=target)
 order by j.retry_at limit 1 for update of j skip locked;
 if not found then return '{}'::jsonb; end if;
 update kira_private.task_mail set attempts=attempts+1, retry_at=now()+interval '90 seconds'*(attempts+1)
 where task_id=job.task_id;
 select data into content from public.kira_records where id=job.task_id;
 return jsonb_build_object('id',job.task_id,'receipt',job.dispatch,'email',job.recipient,
 'title',content->>'title','due',content->>'due','time',content->>'dueTime','by',content->>'assignedBy');
end $$;

create or replace function kira_private.kira_finance_list() returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.kira_members; result jsonb;
begin
 m:=public.kira_current_member();
 if m.role not in ('admin','finance') then raise exception 'مالية الشركة متاحة للمدير والحسابات فقط.' using errcode='42501'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'data',data,'version',version,'updatedAt',updated_at) order by updated_at desc),'[]') into result from public.kira_finance where trashed_at is null;
 return result;
end $$;

create or replace function kira_private.kira_finance_save(payload jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare m public.kira_members; d jsonb; rid uuid; old public.kira_finance; f text; a numeric;
begin
 m:=public.kira_current_member();
 if m.role not in ('admin','finance') then raise exception 'مالية الشركة متاحة للمدير والحسابات فقط.' using errcode='42501'; end if;
 d:=payload->'data'; rid:=nullif(payload->>'id','')::uuid;
 if d is null or jsonb_typeof(d)<>'object' or octet_length(d::text)>30000 then raise exception 'بيانات غير صالحة.'; end if;
 if coalesce(d->>'kind','') not in ('income','expense','salary','asset') or coalesce(d->>'currency','') not in ('EGP','SAR','USD','AED') or coalesce(d->>'status','') not in ('pending','paid','void') then raise exception 'نوع أو عملة أو حالة غير صالحة.'; end if;
 if jsonb_typeof(d->'title') is distinct from 'string' or length(trim(d->>'title')) not between 1 and 250 then raise exception 'العنوان مطلوب.'; end if;
 if jsonb_typeof(d->'amount') is distinct from 'number' then raise exception 'المبلغ مطلوب.'; end if;
 a:=(d->>'amount')::numeric; if a<=0 or a>10000000000 or round(a,2)<>a then raise exception 'أدخل مبلغًا موجبًا بمنزلتين عشريتين كحد أقصى.'; end if;
 foreach f in array array['date','due','paidDate'] loop
  if coalesce(d->>f,'')<>'' then
   if (d->>f)!~'^\d{4}-\d{2}-\d{2}$' then raise exception 'تاريخ غير صالح.'; end if;
   perform (d->>f)::date;
  end if;
 end loop;
 if nullif(d->>'date','') is null or (d->>'status'='paid' and nullif(d->>'paidDate','') is null) then raise exception 'تاريخ العملية والسداد مطلوبان.'; end if;
 foreach f in array array['employee','category','notes'] loop
  if d ? f and (jsonb_typeof(d->f)<>'string' or length(d->>f)>10000) then raise exception 'حقل نصي غير صالح.'; end if;
 end loop;
 if d->>'kind'='salary' and length(trim(coalesce(d->>'employee','')))=0 then raise exception 'اسم الموظف مطلوب.'; end if;
 if rid is null then insert into public.kira_finance(data) values(d) returning id into rid;
 else
  select * into old from public.kira_finance where id=rid and trashed_at is null for update;
  if not found or old.version is distinct from (payload->>'version')::integer then raise exception 'السجل تغير. حدث البيانات وأعد المحاولة.' using errcode='40001'; end if;
  update public.kira_finance set data=d,version=version+1,updated_at=now() where id=rid;
 end if;
 -- Do not put payroll amounts or names in the CRM activity feed visible to other roles.
 return rid;
end $$;

notify pgrst,'reload schema';
commit;
