begin;
set local lock_timeout='4s';

-- Store references and verbs, never copies of customer data, notes, private messages or attachments.
create table kira_private.team_feed (
 id bigint generated always as identity primary key,
 actor text not null,
 verb text not null,
 kind text not null,
 target uuid,
 happened timestamptz not null default clock_timestamp()
);
create index team_feed_recent on kira_private.team_feed(happened desc,id desc);
create index team_feed_actor on kira_private.team_feed(actor,happened desc,id desc);
create table kira_private.chat (
 id bigint generated always as identity primary key,
 sender text not null references public.kira_members(email),
 recipient text references public.kira_members(email),
 body text not null check(length(body) between 1 and 3000),
 nonce uuid not null,
 sent timestamptz not null default clock_timestamp(),
 unique(sender,nonce),
 check(recipient is null or sender<>recipient)
);
create index chat_incoming on kira_private.chat(recipient,sender,id desc);
create index chat_outgoing on kira_private.chat(sender,recipient,id desc);
create index chat_room on kira_private.chat(id desc) where recipient is null;
create table kira_private.chat_reads (
 person text not null references public.kira_members(email),
 room text not null,
 last_id bigint not null,
 primary key(person,room)
);
alter table kira_private.team_feed enable row level security;
alter table kira_private.chat enable row level security;
alter table kira_private.chat_reads enable row level security;
revoke all on kira_private.team_feed,kira_private.chat,kira_private.chat_reads from public,anon,authenticated;

-- Backfill only task events with a known actor and record ID. Do not guess identities from display names.
insert into kira_private.team_feed(actor,verb,kind,target,happened)
 select e.actor,e.kind,'task',e.task,e.created from kira_private.events e
 join public.kira_members m on m.email=e.actor
 where e.kind in ('assign','date','review','state','comment') order by e.created;

create function kira_private.record_activity() returns trigger language plpgsql security definer set search_path='' as $$
declare person text; action text; category text; item uuid;
begin
 select email into person from public.kira_members where active and user_id=auth.uid();
 if person is null then return null;end if;
 action:=case when tg_op='INSERT' then 'add' when tg_op='DELETE' then 'remove' else 'edit' end;
 case tg_table_name
 when 'kira_records' then
   item:=new.id; category:=new.kind;
   if tg_op='UPDATE' then
     if new.data=old.data and new.owner_email=old.owner_email then return null; end if;
     action:=case
       when new.owner_email<>old.owner_email then 'assign'
       when new.kind='task' and new.data->>'status'='مكتملة' and old.data->>'status' is distinct from 'مكتملة' then 'finish'
       when new.kind='deal' and new.data->>'stage'='مكتسبة' and old.data->>'stage' is distinct from 'مكتسبة' then 'won'
       when new.data->>'status' is distinct from old.data->>'status' or new.data->>'stage' is distinct from old.data->>'stage' then 'state'
       when new.data->>'due' is distinct from old.data->>'due' or new.data->>'dueTime' is distinct from old.data->>'dueTime' then 'date'
       when new.data->'flowAfter' is distinct from old.data->'flowAfter' then 'connect'
       when new.data->'flowLane' is distinct from old.data->'flowLane' or new.data->'flowPoint' is distinct from old.data->'flowPoint' then 'move'
       else 'edit' end;
   end if;
 when 'sessions' then
   category:='task'; item:=new.task;
   if tg_op='UPDATE' and (new.stopped is null or person<>new.person) then return null; end if;
   action:=case when new.stopped is null then 'start' else 'stop' end;
 when 'events' then
   if new.kind<>'comment' then return null;end if;
   category:='task'; item:=new.task; action:='comment';
 when 'objects' then
   category:='task';
   item:=case when tg_op='DELETE' then split_part(old.name,'/',1) else split_part(new.name,'/',1) end::uuid;
   action:=case when tg_op='DELETE' then 'detach' else 'attach' end;
 when 'profiles' then category:='profile'; action:='edit';
 when 'meetings' then
   category:='meeting'; item:=new.id;
   if new.cancelled then action:='cancel';end if;
 when 'kira_members' then
   category:='member';
   if tg_op='UPDATE' and (new.name,new.active,new.role) is not distinct from (old.name,old.active,old.role) then return null; end if;
 when 'kira_finance' then
   category:='finance';item:=new.id;
   if new.trashed_at is not null then action:='remove';
   elsif tg_op='UPDATE' then if old.trashed_at is not null then action:='restore';end if;end if;
 when 'links' then
   category:='link';item:=case when tg_op='DELETE' then old.client else new.client end;
   if tg_op<>'DELETE' then action:=case when new.expires>now() then 'share' else 'remove' end; end if;
 when 'archived' then
   if tg_op='DELETE' then
     if old.batch is distinct from old.task then return null;end if;
     item:=old.task;action:='restore';
   else
     if new.batch is distinct from new.task then return null;end if;
     item:=new.task;action:='remove';
   end if;
   select kind into category from public.kira_records where id=item;
 end case;
 if category is not null then
   insert into kira_private.team_feed(actor,verb,kind,target) values(person,action,category,item);
 end if;
 return null;
end $$;
revoke all on function kira_private.record_activity() from public,anon,authenticated;
create trigger kira_activity after insert or update on public.kira_records for each row execute function kira_private.record_activity();
create trigger kira_activity after insert or update on public.kira_members for each row execute function kira_private.record_activity();
create trigger kira_activity after insert or update on public.kira_finance for each row execute function kira_private.record_activity();
create trigger kira_activity after insert on kira_private.events for each row execute function kira_private.record_activity();
create trigger kira_activity after insert or update on kira_private.sessions for each row execute function kira_private.record_activity();
create trigger kira_activity after insert or update on kira_private.meetings for each row execute function kira_private.record_activity();
create trigger kira_activity after insert or delete on kira_private.archived for each row execute function kira_private.record_activity();
create trigger kira_activity after insert or update or delete on kira_private.links for each row execute function kira_private.record_activity();
create trigger kira_activity after insert or update on kira_private.profiles for each row execute function kira_private.record_activity();
create trigger kira_activity_upload after insert on storage.objects for each row
 when (new.bucket_id='kira-tasks' and new.name~'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}/') execute function kira_private.record_activity();
create trigger kira_activity_remove after delete on storage.objects for each row
 when (old.bucket_id='kira-tasks' and old.name~'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}/') execute function kira_private.record_activity();

-- A hidden task can still occupy a colleague. Neither its ID nor its title crosses the boundary.
create function kira_private.team_summary(m public.kira_members,who text,feed_only boolean) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare feed jsonb; roster jsonb;
begin
 select coalesce(jsonb_agg(entry order by happened desc,id desc),'[]') into feed from (
  select f.id,f.happened,jsonb_build_object('id',f.id::text,'at',f.happened,'actor',f.actor,'verb',f.verb,'kind',f.kind,
    'target',case when f.verb<>'remove' and h.task is null then r.id end,
    'title',case when f.kind='meeting' then e.title when f.verb<>'remove' and h.task is null then
       left(coalesce(r.data->>'title',r.data->>'name',r.data->>'number',''),150) end) entry
  from kira_private.team_feed f
  left join public.kira_records r on r.id=f.target
  left join kira_private.archived h on h.task=r.id
  left join kira_private.meetings e on f.kind='meeting' and e.id=f.target
  where (who is null or who=f.actor) and
   case
    when f.kind='profile' then true
    when f.kind='finance' then m.role in ('admin','finance')
    when f.kind in ('link','member','settings') or f.verb in ('remove','restore') then m.role='admin'
    when f.kind='meeting' then m.role='admin' or m.email=any(e.guests)
    else r.id is not null and h.task is null and public.kira_visible(r,m)
      and (m.role<>'delivery' or r.kind in ('task','project','client','note'))
      and (f.verb not in ('comment','attach','detach') or m.role='admin' or r.owner_email=m.email)
   end
  order by f.happened desc,f.id desc limit 80
 ) a;
 if feed_only then return jsonb_build_object('feed',feed);end if;
 select coalesce(jsonb_object_agg(u.email,jsonb_build_object(
   'busy',s.id is not null,'task',case when r.id is not null and public.kira_visible(r,m) then r.id end,
   'seen',p.seen_at,'joined',u.user_id is not null)),'{}') into roster from public.kira_members u
 left join public.kira_presence p on p.user_id=u.user_id
 left join kira_private.sessions s on s.person=u.email and s.stopped is null
 left join public.kira_records r on r.id=s.task and not exists(select from kira_private.archived a where a.task=s.task)
 where u.active;
 return jsonb_build_object('feed',feed,'roster',roster);
end $$;
revoke all on function kira_private.team_summary(public.kira_members,text,boolean) from public,anon,authenticated;

-- Use the same authenticated member lookup as the workspace. Empty room means team, never a fallback for a malformed DM.
create function kira_private.team(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 m public.kira_members; op text:=p->>'op'; peer text:=p->>'room'; content text;
 token uuid; sent_id bigint; upto bigint; before_id bigint; answer jsonb; counts jsonb;
begin
 m:=public.kira_current_member();
 if op='summary' then return kira_private.team_summary(m,null,false); end if;
 if op='feed' then return kira_private.team_summary(m,nullif(p->>'actor',''),true); end if;
 if op in ('send','history','read') then
   if peer is null or (peer<>'' and (peer=m.email or not exists(select from public.kira_members where email=peer and active and user_id is not null)))
    then raise exception 'KIRA_CHAT_RECIPIENT' using errcode='42501';end if;
   if op='send' then
     token:=(p->>'nonce')::uuid;
     content:=regexp_replace(p->>'body','^\s+|\s+$','','g');
     if token is null or jsonb_typeof(p->'body') is distinct from 'string' or length(content) not between 1 and 3000 then raise exception 'KIRA_CHAT_BODY';end if;
     -- Serialize send order within a conversation so the read cursor never jumps over an uncommitted send.
     perform pg_advisory_xact_lock(110989,case when peer='' then 0 else hashtext(least(m.email,peer)||':'||greatest(m.email,peer)) end);
     insert into kira_private.chat(sender,recipient,body,nonce) values(m.email,nullif(peer,''),content,token)
       on conflict(sender,nonce) do nothing returning id into sent_id;
     if sent_id is null then
       select id into strict sent_id from kira_private.chat where sender=m.email and nonce=token
        and recipient is not distinct from nullif(peer,'') and body=content;
     else
       perform kira_private.emit_refresh('chat');
     end if;
     return jsonb_build_object('id',sent_id::text);
   elsif op='history' then
     before_id:=(p->>'before')::bigint;
     select coalesce(jsonb_agg(jsonb_build_object('id',id::text,'sender',sender,'body',body,'at',sent) order by id),'[]')
      into answer from (
       select id,sender,body,sent from kira_private.chat
       where (before_id is null or id<before_id) and
         ((peer='' and recipient is null) or (peer<>'' and ((sender=m.email and recipient=peer) or (sender=peer and recipient=m.email))))
       order by id desc limit 50
      ) latest;
     return jsonb_build_object('messages',answer);
   else
     upto:=(p->>'id')::bigint;
     if not exists(select from kira_private.chat where id=upto and
         ((peer='' and recipient is null) or (peer<>'' and ((sender=m.email and recipient=peer) or (sender=peer and recipient=m.email)))))
       then raise exception 'KIRA_CHAT_RECEIPT' using errcode='42501';end if;
     insert into kira_private.chat_reads as cr(person,room,last_id) values(m.email,peer,upto)
       on conflict(person,room) do update set last_id=excluded.last_id where cr.last_id<excluded.last_id;
     if found then perform kira_private.emit_refresh('receipt');end if;
   end if;
 elsif op is distinct from 'counts' then raise exception 'KIRA_CHAT_ACTION';end if;
 select coalesce(jsonb_object_agg(room,n),'{}') into counts from (
    select rooms.room,count(*) as n from (
      select ''::text room union all select email from public.kira_members where active and user_id is not null and email<>m.email
    ) rooms
    left join kira_private.chat_reads cr on cr.person=m.email and cr.room=rooms.room
    join kira_private.chat c on c.id>coalesce(cr.last_id,0) and
       ((rooms.room='' and c.recipient is null and c.sender<>m.email) or (c.recipient=m.email and c.sender=rooms.room))
    group by rooms.room
 ) unread;
 return jsonb_build_object('unread',counts);
end $$;
create function public.kira_team(p jsonb) returns jsonb language sql security invoker set search_path='' as $$
 select kira_private.team($1)
$$;
revoke all on function public.kira_team(jsonb), kira_private.team(jsonb) from public,anon,authenticated;
grant execute on function public.kira_team(jsonb), kira_private.team(jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
