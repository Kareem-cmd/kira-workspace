begin;
set local lock_timeout='5s';
set local search_path=pg_catalog;
create table kira_private.events(
 id uuid primary key default gen_random_uuid(),task uuid not null references public.kira_records(id),actor text not null,
 author text not null,kind text not null,body text not null,mentions text[] not null default '{}',
 created timestamptz not null default clock_timestamp()
);
create index events_by_task on kira_private.events(task,created desc);
create table kira_private.sessions(
 id uuid primary key default gen_random_uuid(),task uuid not null references public.kira_records(id),person text not null,
 started timestamptz not null default now(),stopped timestamptz
);
create unique index one_clock on kira_private.sessions(person) where stopped is null;
create index sessions_by_task on kira_private.sessions(task);
create table kira_private.meetings(
 id uuid primary key default gen_random_uuid(),host text not null,title text not null,starts timestamptz not null,
 minutes int not null check(minutes between 5 and 720),guests text[] not null,notes text not null,cancelled boolean not null default false
);
create table kira_private.alerts(
 id uuid primary key default gen_random_uuid(),person text not null,task uuid references public.kira_records(id),
 meeting uuid references kira_private.meetings(id),body text not null,created timestamptz not null default clock_timestamp(),seen boolean not null default false
);
create index alerts_inbox on kira_private.alerts(person,created desc);
create index alerts_task on kira_private.alerts(task);
create index alerts_meeting on kira_private.alerts(meeting);
create table kira_private.links(
 client uuid primary key references public.kira_records(id), digest bytea not null unique, expires timestamptz not null,
 selection uuid[] not null, label text not null, creator text not null
);
create table kira_private.archived(task uuid primary key references public.kira_records(id),saved timestamptz not null default now());
create table kira_private.copies(stamp date primary key,created timestamptz not null default now(),payload jsonb not null);
do $guard$
declare n text;
begin
 foreach n in array array['events','sessions','meetings','alerts','links','archived','copies'] loop
  execute format('alter table kira_private.%I enable row level security',n);
  execute format('revoke all on kira_private.%I from public,anon,authenticated',n);
 end loop;
end $guard$;

-- Take logical snapshots of business data only. Keep credentials, Auth and file binaries out.
create function kira_private.snapshot() returns void language plpgsql security invoker set search_path='' as $$
declare body jsonb; tbl text; part jsonb;
begin
 body:=jsonb_build_object('schema','kira-data-v2','exportedAt',now());
 foreach tbl in array array['public.kira_records','public.kira_activities','public.kira_members','public.kira_finance','kira_private.events','kira_private.sessions','kira_private.meetings','kira_private.alerts','kira_private.archived'] loop
  execute format('select coalesce(jsonb_agg(to_jsonb(t)),''[]''::jsonb) from %s t',tbl) into part;
  body:=body||jsonb_build_object(tbl,part);
 end loop;
 body:=body||jsonb_build_object('filePaths',(select coalesce(jsonb_agg(name),'[]') from storage.objects where bucket_id='kira-tasks'));
 insert into kira_private.copies(stamp,payload) values((now() at time zone 'UTC')::date,body) on conflict(stamp) do nothing;
 delete from kira_private.copies where stamp not in (select stamp from kira_private.copies order by stamp desc limit 7);
end $$;
revoke all on function kira_private.snapshot() from public,anon,authenticated;
select kira_private.snapshot();

create function kira_private.log_work(t uuid,k text,b text,m public.kira_members,who text,tag text[] default '{}') returns void
language plpgsql security invoker set search_path='' as $$
begin
 insert into kira_private.events(task,actor,author,kind,body,mentions) values(t,m.email,m.name,k,b,tag);
 insert into kira_private.alerts(person,task,body)
 select email,t,m.name||' · '||case when email=any(tag) then 'أشار إليك في تعليق' when k='comment' then 'تعليق جديد' else left(b,150) end
 from public.kira_members where active and email<>m.email and
 (email=who or email=any(tag) or (role='admin' and (m.role<>'admin' or k='comment' or k='review')));
end $$;
revoke all on function kira_private.log_work(uuid,text,text,public.kira_members,text,text[]) from public,anon,authenticated;

create or replace function kira_private.kira_save(payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
 m public.kira_members; prev public.kira_records; rid uuid; cid uuid; who text;
 d jsonb; stage text; fresh boolean; notify_member boolean; requires_review boolean; reason text;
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
revoke all on function kira_private.kira_save(jsonb) from public,anon,authenticated;
grant execute on function kira_private.kira_save(jsonb) to authenticated;



create function kira_private.ops(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.kira_members; a text:=p->>'action'; tid uuid:=nullif(p->>'id','')::uuid; r public.kira_records;
 tag text[]; b text:=trim(p->>'text'); meet kira_private.meetings; selected uuid[]; k text; deadline timestamptz; result jsonb;
begin
 m:=public.kira_current_member();
 if octet_length(p::text)>24000 then raise exception 'الطلب كبير جدًا'; end if;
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
  delete from kira_private.archived where task=tid;
 else raise exception 'إجراء غير مسموح' using errcode='42501';
 end if;
 return jsonb_build_object('id',tid);
end $$;
create function public.kira_ops(p jsonb) returns jsonb language sql security invoker set search_path='' as $$select kira_private.ops($1)$$;
revoke all on function public.kira_ops(jsonb),kira_private.ops(jsonb) from public,anon,authenticated;
grant execute on function public.kira_ops(jsonb),kira_private.ops(jsonb) to authenticated;

-- Share by an expiring random capability. No workspace access is granted by a link.
create schema kira_guest;
revoke all on schema kira_guest from public,anon,authenticated;
create function kira_guest.portal(k text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare l kira_private.links; c text; items jsonb;
begin
 if k is null or k!~'^[0-9a-f]{64}$' then return null;end if;
 select * into l from kira_private.links where digest=sha256(convert_to(k,'UTF8')) and expires>now()
  and exists(select from public.kira_members m where m.email=creator and m.role='admin' and m.active);
 if not found then return null;end if;
 select data->>'name' into c from public.kira_records where id=l.client and kind='client' and data->>'status'<>'مؤرشف';
 if c is null then return null;end if;
 select jsonb_agg(jsonb_build_object('title',r.data->>'title','due',r.data->>'due','status',r.data->>'status')||
 case when r.kind='project' then jsonb_build_object('type','project','total',t.total,'done',t.done)
 else jsonb_build_object('type',r.data->>'docKind','number',r.data->>'number','date',r.data->>'date','currency',r.data->>'currency',
 'scope',r.data->>'scope','terms',r.data->>'terms','taxRate',r.data->>'taxRate','discount',r.data->>'discount','items',
 (select jsonb_agg(jsonb_build_object('name',i->>'name','details',i->>'details','qty',i->>'qty','price',i->>'price')) from jsonb_array_elements(r.data->'items') i)) end order by r.updated_at desc)
 into items from public.kira_records r cross join lateral (select count(*) as total,count(*) filter(where a.data->>'status'='مكتملة') as done from public.kira_records a where a.kind='task' and a.client_id=l.client and a.data->>'projectId'=r.id::text and not exists(select from kira_private.archived where task=a.id)) t
 where r.id=any(l.selection) and r.client_id=l.client and (r.kind='project' or (r.kind='document' and r.data->>'status'='صادر'));
 return jsonb_build_object('name',c,'message',l.label,'until',l.expires,'items',coalesce(items,'[]'));
end $$;
create function public.kira_portal(k text) returns jsonb language sql stable security invoker set search_path='' as $$select kira_guest.portal($1)$$;
revoke all on function public.kira_portal(text),kira_guest.portal(text) from public,anon,authenticated;
grant usage on schema kira_guest to anon,authenticated;
grant execute on function public.kira_portal(text),kira_guest.portal(text) to anon,authenticated;


alter function kira_private.workspace_rows() rename to base_tasks;
revoke all on function kira_private.base_tasks() from public,anon,authenticated;
create function kira_private.workspace_rows() returns jsonb language plpgsql security invoker set search_path='' as $$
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
  'archived',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'title',r.data->>'title')) from public.kira_records r join kira_private.archived a on a.task=r.id),'[]'));
 end if;
 return s||jsonb_build_object('rows',updated,'inbox',alerts,'meetings',meetings)||extras;
end $$;
revoke all on function kira_private.workspace_rows() from public,anon,authenticated;
-- These two test records are identified in the live maintenance transaction only.
-- CRON-BEGIN
create extension if not exists pg_cron;
select cron.schedule('kira-workspace-daily-snapshot','11 1 * * *','select kira_private.snapshot()');
-- CRON-END
notify pgrst,'reload schema';
commit;
