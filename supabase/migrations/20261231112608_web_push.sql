begin;
set local lock_timeout='4s';
create extension if not exists http with schema extensions;
-- Provision once. Only the digest of this value is configured in the relay.
do $$begin
 if not exists(select from vault.secrets where name='kira_workspace_push_transport') then
   perform vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'kira_workspace_push_transport','Authorization for private Kira Workspace Web Push delivery');
 end if;
end$$;
create table kira_private.push_devices(
 id uuid primary key default gen_random_uuid(),
 account uuid not null, session_id uuid not null references auth.sessions(id) on delete cascade,
 endpoint text unique not null, p256dh text not null, secret text not null,
 prefs jsonb not null, lang text not null, updated timestamptz not null default now(), tested timestamptz,
 check (lang in ('ar','en')),
 check (length(endpoint)<=2048 and endpoint ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com|[a-z0-9-]+\.notify\.windows\.com\.cn)/[a-zA-Z0-9:._/?=&%+-]{8,}$'),
 check (p256dh ~ '^B[A-Za-z0-9_-]{86}$' and secret ~ '^[A-Za-z0-9_-]{22}$')
);
create index push_by_session on kira_private.push_devices(session_id);
create index push_by_owner on kira_private.push_devices(account);
create table kira_private.push_queue(
 id uuid primary key default gen_random_uuid(),device uuid not null references kira_private.push_devices on delete cascade,
 kind text not null check(kind in ('chat','mention','task','due','test')),
 event text not null, target uuid, message bigint, until_at timestamptz not null,
 attempts int not null default 0, next_at timestamptz default now(), result int, unique(device,event)
);
create index push_by_next on kira_private.push_queue(next_at) where next_at is not null;
create index push_by_age on kira_private.push_queue(until_at);
alter table kira_private.push_devices enable row level security;
alter table kira_private.push_queue enable row level security;
revoke all on kira_private.push_devices,kira_private.push_queue from public,anon,authenticated;

create function kira_private.push_config(p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 m public.kira_members:=public.kira_current_member(); op text:=p->>'op'; sid uuid:=(auth.jwt()->>'session_id')::uuid;
 d kira_private.push_devices; flags jsonb; t text:=p->>'endpoint'; requested uuid:=(p->>'id')::uuid; mid bigint;
begin
 if sid is null or not exists(select from auth.sessions where id=sid and user_id=m.user_id and (not_after is null or not_after>now()))
 then raise exception 'KIRA_SESSION_EXPIRED' using errcode='42501';end if;
 if op='room' then
   mid:=(p->>'message')::bigint;
   return (select jsonb_build_object('room',case when recipient is null then '' else sender end) from kira_private.chat where id=mid and (recipient is null or recipient=m.email));
 end if;
 if op='logout' then
   delete from kira_private.push_devices where account=m.user_id and session_id=sid; return '{}'::jsonb;
 end if;
 if op='list' then
   return coalesce((select jsonb_agg(jsonb_build_object('id',id,'current',session_id=sid,'updated',updated) order by updated desc)
     from kira_private.push_devices where account=m.user_id),'[]');
 end if;
 if op='off' then
   delete from kira_private.push_devices where account=m.user_id and id=requested;return '{}'::jsonb;
 end if;
 if op='status' then
   select * into d from kira_private.push_devices where endpoint=t and account=m.user_id and session_id=sid;
 elsif op='save' then
   perform pg_advisory_xact_lock(722309,hashtext(m.user_id::text));
   select * into d from kira_private.push_devices where endpoint=t for update;
   if found and (d.account<>m.user_id or d.secret is distinct from (p->>'auth') or d.p256dh is distinct from (p->>'key')) then
     raise exception 'KIRA_RESUBSCRIBE';end if;
   if d.id is null and (select count(*) from kira_private.push_devices where account=m.user_id)>=10 then raise exception 'KIRA_DEVICE_LIMIT'; end if;
   flags:=jsonb_build_object('chat',(p#>>'{prefs,chat}')='true','mention',(p#>>'{prefs,mention}')='true',
                            'task',(p#>>'{prefs,task}')='true','due',(p#>>'{prefs,due}')='true');
   insert into kira_private.push_devices(account,session_id,endpoint,p256dh,secret,prefs,lang)
   values(m.user_id,sid,t,p->>'key',p->>'auth',flags,case when p->>'lang'='en' then 'en' else 'ar' end)
   on conflict(endpoint) do update set prefs=excluded.prefs,lang=excluded.lang,session_id=sid,updated=now()
   where push_devices.account=m.user_id and push_devices.secret=excluded.secret and push_devices.p256dh=excluded.p256dh
   returning * into d;
   if d.id is null then raise exception 'KIRA_RESUBSCRIBE';end if;
 elsif op='test' then
   update kira_private.push_devices set tested=now() where id=requested and session_id=sid and account=m.user_id
    and (tested is null or tested<now()-interval '30 seconds') returning * into d;
   if not found then raise exception 'KIRA_WAIT';end if;
   insert into kira_private.push_queue(device,kind,event,until_at) values(d.id,'test',gen_random_uuid()::text,now()+interval '3 minutes') returning id into requested;
   return jsonb_build_object('ticket',requested);
 elsif op='result' then
   return (select jsonb_build_object('code',q.result,'waiting',q.next_at is not null) from kira_private.push_queue q join kira_private.push_devices dev on dev.id=q.device
      where q.id=requested and q.kind='test' and dev.account=m.user_id and dev.session_id=sid);
 else raise exception 'KIRA_PUSH_OP';end if;
 return jsonb_build_object('id',d.id,'prefs',d.prefs);
end $$;
create function public.kira_device(p jsonb) returns jsonb language sql security invoker set search_path='' as $$
 select kira_private.push_config(p)
$$;
revoke all on function public.kira_device(jsonb),kira_private.push_config(jsonb) from public,anon,authenticated;
grant execute on function public.kira_device(jsonb),kira_private.push_config(jsonb) to authenticated;

create function kira_private.push_event() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='chat' then
   insert into kira_private.push_queue(device,kind,event,message,until_at)
   select d.id,k,'chat:'||new.id,new.id,now()+interval '30 minutes'
   from public.kira_members m join kira_private.push_devices d on d.account=m.user_id
   cross join lateral (select case when m.email=any(new.tags) then 'mention' else 'chat' end k) x
   where m.active and m.email<>new.sender and (new.recipient is null or m.email=new.recipient)
     and d.prefs->>k='true' on conflict do nothing;
 else
   if tg_op='UPDATE' and old.owner_email=new.owner_email then return null;end if;
   insert into kira_private.push_queue(device,kind,event,target,until_at)
   select d.id,'task','task:'||new.id||':'||new.version,new.id,now()+interval '6 hours'
   from public.kira_members m join kira_private.push_devices d on d.account=m.user_id
   where m.active and m.email=new.owner_email and d.prefs->>'task'='true' on conflict do nothing;
 end if;
 return null;
exception when others then
 raise warning 'Kira push enqueue failed (%)',sqlstate;
 return null;
end $$;
create trigger kira_chat_push after insert on kira_private.chat for each row execute function kira_private.push_event();
create trigger kira_task_push after insert or update of owner_email on public.kira_records for each row
 when (new.kind='task' and new.data->>'status'<>'مكتملة') execute function kira_private.push_event();

create function kira_private.push_deadline(data jsonb) returns timestamptz language plpgsql stable security invoker set search_path='' as $$
begin
 if coalesce(data->>'due','') !~ '^\d{4}-\d\d-\d\d$' then return null;end if;
 return ((data->>'due')::date + coalesce(nullif(data->>'dueTime',''),'23:59')::time) at time zone 'Africa/Cairo';
exception when data_exception then return null;
end $$;

create function kira_private.push_reminders() returns void language sql security invoker set search_path='' as $$
 insert into kira_private.push_queue(device,kind,event,target,until_at)
 select d.id,'due','due:'||r.id||':'||extract(epoch from x.deadline),r.id,x.deadline
 from public.kira_records r join public.kira_members m on m.email=r.owner_email and m.active
 join kira_private.push_devices d on d.account=m.user_id and d.prefs->>'due'='true'
 cross join lateral (select kira_private.push_deadline(r.data) deadline) x
 where r.kind='task' and r.data->>'status'<>'مكتملة' and x.deadline>now()
 and (case when coalesce(r.data->>'dueTime','')='' then ((x.deadline at time zone 'Africa/Cairo')::date+time '09:00') at time zone 'Africa/Cairo'
      else x.deadline-interval '1 hour' end)<=now()
 and not exists(select from kira_private.archived a where a.task in(r.id,r.client_id))
 and public.kira_visible(r,m)
 on conflict do nothing
$$;

create function kira_private.push_batch() returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',q.id,'url',d.endpoint,'p256dh',d.p256dh,'auth',d.secret,
  'ttl',greatest(1,extract(epoch from q.until_at-now())::int),
  'data',jsonb_strip_nulls(jsonb_build_object('lang',d.lang,'kind',q.kind,'task',q.target,'message',q.message::text,'id',q.id))
 )),'[]') from (
  select * from kira_private.push_queue where next_at<=now() and until_at>now() order by next_at,id limit 16
 ) q join kira_private.push_devices d on q.device=d.id
 join auth.sessions s on s.id=d.session_id and s.user_id=d.account and (s.not_after is null or s.not_after>now())
 join public.kira_members m on m.user_id=d.account and m.active
 where q.kind='test' or (d.prefs->>q.kind='true' and (
  (q.kind in ('due','task') and exists(select from public.kira_records r
   where r.id=q.target and r.kind='task' and r.owner_email=m.email and r.data->>'status'<>'مكتملة'
   and public.kira_visible(r,m) and not exists(select from kira_private.archived a where a.task in(r.id,r.client_id))
   and (q.kind='task' or q.until_at=kira_private.push_deadline(r.data))))
  or (q.kind in ('chat','mention') and exists(select from kira_private.chat c where c.id=q.message and c.sender<>m.email
   and (c.recipient is null or c.recipient=m.email)
   and not exists(select from kira_private.chat_reads cr where cr.person=m.email and cr.room=case when c.recipient is null then '' else c.sender end and cr.last_id>=c.id)))
 ))
$$;

create function kira_private.push_send() returns void language plpgsql security definer set search_path='' as $$
declare selected uuid[]; batch jsonb; res record; reply jsonb; q record; code int; transport text;
begin
 if not pg_try_advisory_xact_lock(722309,7) then return;end if;
 if not exists(select from kira_private.push_queue where next_at<=now() and until_at>now()) then return;end if;
 select array_agg(z.id) into selected from (select id from kira_private.push_queue where next_at<=now() and until_at>now() order by next_at,id limit 16) z;
 batch:=kira_private.push_batch();
 -- Drop pending work that is no longer eligible, including read messages.
 update kira_private.push_queue a set next_at=null,result=204 where a.id=any(selected)
  and not exists(select from jsonb_array_elements(batch) x where x->>'id'=a.id::text);
 if jsonb_array_length(batch)=0 then return;end if;
 select decrypted_secret into strict transport from vault.decrypted_secrets where name='kira_workspace_push_transport';
 begin
  select * into res from extensions.http_post('https://workspace.kira-studios.com/kira-push.php',
   jsonb_build_object('batch',batch,'token',transport)::text,'application/json');
  if res.status=200 and left(res.content,1)='{' then reply:=res.content::jsonb;end if;
 exception when others then reply:=null;end;
 for q in select (x->>'id')::uuid id from jsonb_array_elements(batch) x loop
   code:=coalesce((reply->>q.id::text)::int,0);
   if code in(404,410) then
     delete from kira_private.push_devices where id=(select device from kira_private.push_queue where id=q.id);
   else
     update kira_private.push_queue set attempts=attempts+1,result=code,
       next_at=case when (code in(0,408,429) or code>=500) and attempts<3 then now()+interval '15 seconds'*(1<<attempts) end
       where id=q.id;
   end if;
 end loop;
end $$;
create function kira_private.push_minute() returns void language plpgsql security definer set search_path='' as $$
begin
 delete from kira_private.push_queue where until_at<now()-interval '10 minutes';
 delete from kira_private.push_devices d where not exists(select from public.kira_members m where m.active and m.user_id=d.account);
 if exists(select from kira_private.push_devices) then perform kira_private.push_reminders(); end if;
 if extract(minute from now())=0 then
   delete from cron.job_run_details where jobid in(select jobid from cron.job where jobname in('kira-push-dispatch','kira-push-reminders'))
      and end_time<now()-interval '12 hours';
 end if;
end $$;
revoke all on function kira_private.push_event(),kira_private.push_deadline(jsonb),kira_private.push_reminders(),kira_private.push_batch(),kira_private.push_send(),kira_private.push_minute() from public,anon,authenticated;
select cron.schedule('kira-push-dispatch','8 seconds','select kira_private.push_send()');
select cron.schedule('kira-push-reminders','* * * * *','select kira_private.push_minute()');
notify pgrst,'reload schema';
commit;
