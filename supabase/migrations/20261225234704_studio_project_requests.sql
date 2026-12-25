begin;
set local lock_timeout='5s';
set local search_path=pg_catalog;
-- Unique receipts persist independently of the recycle bin. The sync user can only
-- submit new requests. Neither the CRM nor the public site can read these tables.
create table kira_private.studio_receipts(
 submission uuid primary key, client uuid not null references public.kira_records(id),
 deal uuid not null unique references public.kira_records(id), received timestamptz not null default now()
);
create table kira_private.studio_connector(
 singleton boolean primary key default true check(singleton),
 key_hash bytea not null check(octet_length(key_hash)=32),
 activated timestamptz not null default now()
);
alter table kira_private.studio_receipts enable row level security;
alter table kira_private.studio_connector enable row level security;
revoke all on kira_private.studio_receipts,kira_private.studio_connector from public,anon,authenticated;
alter table kira_private.alerts add column lead uuid references public.kira_records(id);
create index kira_alerts_deal on kira_private.alerts(lead) where lead is not null;

create function kira_guest.studio_request(p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 supplied text:=current_setting('request.headers',true)::jsonb->>'x-kira-studio';
 rid uuid; cid uuid; opportunity uuid; assignee text; existing_owner text;
 who text:=trim(p->>'name'); mail text:=lower(trim(p->>'email')); phone text:=trim(p->>'phone');
 area text:=coalesce(nullif(trim(p->>'service'),''),'Start a Project');
 info text; fresh boolean; start_at timestamptz;
begin
 if supplied is null or length(supplied)<>64 then raise exception 'Forbidden' using errcode='42501'; end if;
 select activated into start_at from kira_private.studio_connector
  where singleton and key_hash=sha256(convert_to(supplied,'UTF8'));
 if not found then raise exception 'Forbidden' using errcode='42501'; end if;
 if p=jsonb_build_object('check',true) then
   return jsonb_build_object('ready',true,'since',floor(extract(epoch from start_at)*1000)::bigint);
 end if;
 if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>15000
  or p->>'id' is null or coalesce(length(who),0) not between 1 and 100
  or length(mail)>254 or coalesce(mail,'')!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  or length(phone)>30 or length(regexp_replace(coalesce(phone,''),'[^0-9]','','g'))<7
  or length(area)>100 or length(p->>'message')>1000 or length(p->>'purpose')>80 or length(p->>'audience')>40
  then raise exception 'Invalid project request' using errcode='22023'; end if;
 rid:=(p->>'id')::uuid;
 perform pg_advisory_xact_lock_shared(110985,25);
 perform pg_advisory_xact_lock(110985,32);
 if exists(select from kira_private.studio_receipts where submission=rid) then
   return jsonb_build_object('accepted',true);
 end if;
 -- Never merge on names or phone suffixes. Keep previous contact details intact.
 select c.id,c.owner_email into cid,existing_owner from public.kira_records c
 where kind='client' and lower(trim(c.data->>'email'))=mail and c.data->>'status'<>'مؤرشف'
   and not exists(select from kira_private.archived z where z.task=c.id)
 order by c.updated_at desc,c.id limit 1;
 fresh:=cid is null;
 -- Reuse the assigned manager/seller for an existing client. For new enquiries
 -- rotate between signed-in sales staff, falling back to a confirmed admin.
 select m.email into assignee from public.kira_members m
 join auth.users u on u.id=m.user_id and u.email_confirmed_at is not null
 left join lateral (
   select max(sr.received) last_lead from kira_private.studio_receipts sr
   join public.kira_records deal on deal.id=sr.deal where deal.owner_email=m.email
 ) history on true
 where m.active and m.role in ('sales','admin')
 order by (m.email=existing_owner) desc nulls last,(m.role='sales') desc,
  history.last_lead asc nulls first,m.email limit 1;
 if assignee is null then raise exception 'No active sales or admin user'; end if;
 info:=concat_ws(E'\n','Start a Project · kira-studios.com',who,mail,phone,
   nullif(p->>'audience',''),nullif(p->>'purpose',''),area,nullif(trim(p->>'message'),''));
 if fresh then
  insert into public.kira_records(kind,owner_email,data) values ('client',assignee,
   public.kira_validate('client',jsonb_build_object('name',who,'contact',who,'email',mail,'phone',phone,
    'source','kira-studios.com','industry','','status','محتمل','notes',info))) returning id into cid;
 end if;
 insert into public.kira_records(kind,client_id,owner_email,data) values ('deal',cid,assignee,
  public.kira_validate('deal',jsonb_build_object('title',area||' · '||who,'value',0,'currency','EGP','stage','جديد',
    'nextAction','التواصل مع صاحب الطلب وتحديد نطاق المشروع','notes',info,'closedAt','','due','','lostReason','','imported',false)))
 returning id into opportunity;
 insert into kira_private.studio_receipts(submission,client,deal) values(rid,cid,opportunity);
 insert into public.kira_activities(client_id,actor,message)
  values(cid,'Kira Studio','إضافة فرصة: طلب مشروع جديد من الموقع');
 insert into kira_private.alerts(person,lead,body)
  select email,opportunity,'طلب مشروع جديد من موقع كيرا' from public.kira_members where active;
 return jsonb_build_object('accepted',true);
end $$;
create function public.kira_studio_request(p jsonb) returns jsonb language sql security invoker
 set search_path='' as $$ select kira_guest.studio_request($1) $$;
revoke all on function public.kira_studio_request(jsonb),kira_guest.studio_request(jsonb) from public,anon,authenticated;
grant execute on function public.kira_studio_request(jsonb),kira_guest.studio_request(jsonb) to anon;

-- The generic notification is shared. Link and title require an already visible
-- deal in this user's permission-filtered snapshot, including after a role change.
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
  select a.id,a.task,a.meeting,a.body,a.seen,a.created as at,
   case when a.lead is not null then case when granted.ok then d.data->>'title' else 'تم استلام الطلب في المبيعات' end
   else coalesce(t.data->>'title',e.title) end as title,
   case when granted.ok then a.lead end as lead
  from kira_private.alerts a left join public.kira_records t on t.id=a.task left join kira_private.meetings e on e.id=a.meeting
  left join public.kira_records d on d.id=a.lead and d.kind='deal'
  cross join lateral (select a.lead is not null and s#>>'{me,role}' in ('admin','sales')
    and (boss or d.owner_email=u) and updated @> jsonb_build_array(jsonb_build_object('id',a.lead,'kind','deal')) as ok) granted
  where a.person=u and ((t.kind='task' and (boss or t.owner_email=u) and not exists(select from kira_private.archived where task=t.id))
   or (e.id is not null and u=any(e.guests))
   or (d.id is not null and not exists(select from kira_private.archived z where z.task=d.id))) order by a.created desc limit 100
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
notify pgrst,'reload schema';
commit;
