begin;
set local lock_timeout='4s';

-- Private, immutable message attachments. Object keys are random and never include filenames.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('kira-chat','kira-chat',false,10485760,array[
 'image/jpeg','image/png','image/webp','image/gif','application/pdf','text/plain','text/csv','application/zip',
 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
 'audio/webm','audio/mp4','audio/ogg','audio/mpeg','audio/wav']);
alter table kira_private.chat
 add column reply_id bigint references kira_private.chat(id),
 add column tags text[] not null default '{}',
 add column media jsonb not null default '[]',
 drop constraint chat_body_check;
alter table kira_private.chat add constraint chat_body_check
 check(length(body)<=3000 and jsonb_typeof(media)='array' and jsonb_array_length(media)<=4
    and (length(body)>0 or jsonb_array_length(media)>0));
create index chat_reply on kira_private.chat(reply_id) where reply_id is not null;
create index chat_media on kira_private.chat using gin(media jsonb_path_ops);
create table kira_private.chat_reactions (
 message_id bigint not null references kira_private.chat(id) on delete cascade,
 person text not null references public.kira_members(email),
 mark text not null check(mark in ('👍','❤️','😂','👏','🔥','✅','😮','🙏')),
 primary key(message_id,person)
);
alter table kira_private.chat_reactions enable row level security;
revoke all on kira_private.chat_reactions from public,anon,authenticated;

create function kira_private.chat_download(object_path text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select from public.kira_members m join kira_private.chat c
 on (c.recipient is null or m.email in (c.sender,c.recipient))
 where m.user_id=auth.uid() and m.active and c.media @> jsonb_build_array(jsonb_build_object('path',object_path)))
$$;
create function kira_private.chat_unlinked(object_path text) returns boolean
language sql stable security definer set search_path='' as $$
 select not exists(select from kira_private.chat c where c.media @> jsonb_build_array(jsonb_build_object('path',object_path)))
$$;
revoke all on function kira_private.chat_download(text),kira_private.chat_unlinked(text) from public,anon,authenticated;
grant execute on function kira_private.chat_download(text),kira_private.chat_unlinked(text) to authenticated;
create function kira_private.can_upload_chat() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select from public.kira_members where user_id=auth.uid() and active)
$$;
revoke all on function kira_private.can_upload_chat() from public,anon,authenticated;
grant execute on function kira_private.can_upload_chat() to authenticated;
create policy kira_chat_upload on storage.objects for insert to authenticated with check (
 bucket_id='kira-chat' and (select kira_private.can_upload_chat()) and owner_id=(select auth.uid())::text
 and name~'^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}[.](jpg|png|gif|webp|pdf|txt|csv|zip|docx|xlsx|pptx|webm|m4a|ogg|mp3|wav)$'
);
create policy kira_chat_fetch on storage.objects for select to authenticated using (
 bucket_id='kira-chat' and ((owner_id=(select auth.uid())::text and (select kira_private.can_upload_chat())) or kira_private.chat_download(name))
);
create policy kira_chat_discard on storage.objects for delete to authenticated using (
 bucket_id='kira-chat' and (select kira_private.can_upload_chat()) and owner_id=(select auth.uid())::text
 and kira_private.chat_unlinked(name)
);

-- The date and assignment are frozen on completion. A second completion within
-- the same Cairo month replaces that month's entry. Archive filters are applied on read.
create table kira_private.task_months (
 task uuid not null references public.kira_records(id),
 month_key text not null,
 finished date not null,
 person text not null references public.kira_members(email),
 client uuid references public.kira_records(id),
 due text,
 primary key(month_key,task)
);
create index task_months_task on kira_private.task_months(task);
alter table kira_private.task_months enable row level security;
revoke all on kira_private.task_months from public,anon,authenticated;
insert into kira_private.task_months(task,month_key,finished,person,client,due)
 select id,left(data->>'completedOn',7),(data->>'completedOn')::date,owner_email,client_id,nullif(data->>'due','')
 from public.kira_records where kind='task' and data->>'status'='مكتملة'
 and data->>'completedOn'~'^\d{4}-\d\d-\d\d$';

create function kira_private.task_finished() returns trigger
language plpgsql security definer set search_path='' as $$
declare d date:=(now() at time zone 'Africa/Cairo')::date;
begin
 if tg_op='UPDATE' and old.data->>'status'='مكتملة' then return null;end if;
 insert into kira_private.task_months(task,month_key,finished,person,client,due)
 values(new.id,to_char(d,'YYYY-MM'),d,new.owner_email,new.client_id,nullif(new.data->>'due',''))
 on conflict(month_key,task) do update set finished=excluded.finished,person=excluded.person,client=excluded.client,due=excluded.due;
 return null;
end $$;
revoke all on function kira_private.task_finished() from public,anon,authenticated;
create trigger kira_month_done after insert or update of data on public.kira_records
 for each row when (new.kind='task' and new.data->>'status'='مكتملة') execute function kira_private.task_finished();

create function kira_private.monthly_tasks(m public.kira_members,period text) returns jsonb
language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',f.task,'owner',f.person,'client',coalesce(f.client::text,''),
  'done',f.finished,'due',coalesce(f.due,''),'title',r.data->>'title') order by f.finished desc,f.task),'[]')
 from kira_private.task_months f join public.kira_records r on r.id=f.task
 where f.month_key=period and public.kira_visible(r,m)
 and (case when f.client is null then m.role='admin' or m.email=f.person else public.kira_access_client(f.client,m) end)
 and not exists(select from kira_private.archived a where a.task in (r.id,f.client,r.client_id))
$$;
revoke all on function kira_private.monthly_tasks(public.kira_members,text) from public,anon,authenticated;

create function kira_private.chat_peer(c kira_private.chat,person text,room text) returns boolean
language sql immutable security invoker set search_path='' as $$
 select case when room='' then c.recipient is null else
   (c.sender=person and c.recipient=room) or (c.sender=room and c.recipient=person) end
$$;
revoke all on function kira_private.chat_peer(kira_private.chat,text,text) from public,anon,authenticated;

create function kira_private.chat_media(files jsonb,actor uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare result jsonb:='[]'; f jsonb; info jsonb; label text; obj text; mime text; extension text;
begin
 if jsonb_typeof(files)<>'array' or jsonb_array_length(files)>4 then raise exception 'KIRA_CHAT_FILES';end if;
 for f in select value from jsonb_array_elements(files) loop
   obj:=f->>'path';label:=trim(f->>'name');
   if label is null or length(label) not between 1 and 180 or label~'[[:cntrl:]/\\]' or obj is null
      or result @> jsonb_build_array(jsonb_build_object('path',obj)) then raise exception 'KIRA_CHAT_FILES';end if;
   select o.metadata into info from storage.objects o where o.bucket_id='kira-chat' and o.owner_id=actor::text and o.name=obj for share;
   if not found or coalesce((info->>'size')::bigint,0) not between 1 and 10485760 then raise exception 'KIRA_CHAT_FILES'; end if;
   mime:=lower(split_part(info->>'mimetype',';',1));
   extension:=case mime when 'image/jpeg' then 'jpg' when 'image/png' then 'png' when 'image/gif' then 'gif' when 'image/webp' then 'webp'
     when 'audio/webm' then 'webm' when 'audio/mp4' then 'm4a' when 'audio/ogg' then 'ogg' when 'audio/mpeg' then 'mp3' when 'audio/wav' then 'wav'
     when 'application/pdf' then 'pdf' when 'text/plain' then 'txt' when 'text/csv' then 'csv' when 'application/zip' then 'zip'
     when 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' then 'docx'
     when 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' then 'xlsx'
     when 'application/vnd.openxmlformats-officedocument.presentationml.presentation' then 'pptx' end;
   if extension is null or split_part(obj,'.',2)<>extension or lower(label)!~('[.]'||(case when extension='jpg' then 'jpe?g' else extension end)||'$')
     then raise exception 'KIRA_CHAT_FILES';end if;
   result:=result||jsonb_build_array(jsonb_build_object('path',obj,'name',label,'type',mime,'size',(info->>'size')::int,
     'voice',mime like 'audio/%' and coalesce(f->>'voice','')='true'));
 end loop;
 return result;
end $$;
revoke all on function kira_private.chat_media(jsonb,uuid) from public,anon,authenticated;

create or replace function kira_private.team(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 m public.kira_members; op text:=p->>'op'; peer text:=p->>'room'; content text;
 token uuid; sent_id bigint; upto bigint; before_id bigint; answer jsonb; counts jsonb; latest jsonb; reply bigint; tags_in text[]; media_in jsonb; emoji text;
begin
 m:=public.kira_current_member();
 if op='month' then
  if coalesce(p->>'month','')!~'^[0-9]{4}-(0[1-9]|1[0-2])$' then raise exception 'KIRA_MONTH';end if;
  return jsonb_build_object('tasks',kira_private.monthly_tasks(m,p->>'month'));
 end if;
 if op='summary' then return kira_private.team_summary(m,null,false); end if;
 if op='feed' then return kira_private.team_summary(m,nullif(p->>'actor',''),true); end if;
 if op in ('send','history','read','react') then
   if peer is null or (peer<>'' and (peer=m.email or not exists(select from public.kira_members where email=peer and active and user_id is not null)))
    then raise exception 'KIRA_CHAT_RECIPIENT' using errcode='42501';end if;
   if op='react' then
     upto:=(p->>'id')::bigint; emoji:=p->>'mark';
     if not exists(select from kira_private.chat c where c.id=upto and kira_private.chat_peer(c,m.email,peer))
        then raise exception 'KIRA_CHAT_REACTION' using errcode='42501';end if;
     if emoji='' then
       delete from kira_private.chat_reactions where person=m.email and message_id=upto;
     else
       insert into kira_private.chat_reactions(message_id,person,mark) values(upto,m.email,emoji)
       on conflict(message_id,person) do update set mark=excluded.mark;
     end if;
     perform kira_private.emit_refresh('reaction');
     return jsonb_build_object('ok',true);
   elsif op='send' then
     token:=(p->>'nonce')::uuid;
     content:=regexp_replace(p->>'body','^\s+|\s+$','','g');
     reply:=(p->>'reply')::bigint;
     if reply is not null and not exists(select from kira_private.chat c where c.id=reply and kira_private.chat_peer(c,m.email,peer))
       then raise exception 'KIRA_CHAT_REPLY' using errcode='42501';end if;
     if jsonb_typeof(coalesce(p->'mentions','[]'))<>'array' or jsonb_array_length(coalesce(p->'mentions','[]'))>24
       then raise exception 'KIRA_CHAT_TAGS';end if;
     tags_in:=array(select distinct v from jsonb_array_elements_text(coalesce(p->'mentions','[]')) x(v) order by v);
     if exists(select from unnest(tags_in) tag where tag=m.email or (peer<>'' and tag<>peer)
       or not exists(select from public.kira_members u where u.active and u.user_id is not null and u.email=tag))
       then raise exception 'KIRA_CHAT_TAGS' using errcode='42501';end if;
     media_in:=kira_private.chat_media(coalesce(p->'files','[]'),m.user_id);
     if token is null or jsonb_typeof(p->'body') is distinct from 'string' or length(content)>3000 or
        (length(content)=0 and jsonb_array_length(media_in)=0) then raise exception 'KIRA_CHAT_BODY';end if;
     -- Serialize send order within a conversation so the read cursor never jumps over an uncommitted send.
     perform pg_advisory_xact_lock(110989,case when peer='' then 0 else hashtext(least(m.email,peer)||':'||greatest(m.email,peer)) end);
     insert into kira_private.chat(sender,recipient,body,nonce,tags,reply_id,media)
     values(m.email,nullif(peer,''),content,token,tags_in,reply,media_in)
       on conflict(sender,nonce) do nothing returning id into sent_id;
     if sent_id is null then
       select id into strict sent_id from kira_private.chat where sender=m.email and nonce=token
        and recipient is not distinct from nullif(peer,'') and body=content and reply_id is not distinct from reply and tags=tags_in and media=media_in;
     else
       perform kira_private.emit_refresh('chat');
     end if;
     return jsonb_build_object('id',sent_id::text);
   elsif op='history' then
     before_id:=(p->>'before')::bigint;
     select coalesce(jsonb_agg(jsonb_build_object('id',x.id::text,'sender',x.sender,'body',x.body,'at',x.sent,
       'mentions',x.tags,'files',x.media,'reply',case when parent.id is not null then
        jsonb_build_object('id',parent.id::text,'sender',parent.sender,'body',left(parent.body,180),'file',parent.media#>>'{0,name}') end,
       'reactions',coalesce((select jsonb_object_agg(r.person,r.mark) from kira_private.chat_reactions r where r.message_id=x.id),'{}'))
       order by x.id),'[]')
      into answer from (
       select * from kira_private.chat c where (before_id is null or c.id<before_id)
        and ((peer='' and c.recipient is null) or (peer<>'' and ((c.sender=m.email and c.recipient=peer) or (c.sender=peer and c.recipient=m.email))))
       order by id desc limit 50
      ) x left join kira_private.chat parent on parent.id=x.reply_id and kira_private.chat_peer(parent,m.email,peer);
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
 -- Keep the latest inbound ID for each conversation even if an open tab just marked it read.
 select coalesce(jsonb_object_agg(rooms.room,jsonb_build_object('id',c.id::text,'sender',c.sender,
    'mentioned',m.email=any(c.tags),'at',c.sent)),'{}') into latest
 from (select ''::text room union all select email from public.kira_members where active and user_id is not null and email<>m.email) rooms
 cross join lateral (
   select id,sender,tags,sent from kira_private.chat c where
    (rooms.room='' and c.recipient is null and c.sender<>m.email) or (c.recipient=m.email and c.sender=rooms.room)
   order by c.id desc limit 1
 ) c;
 return jsonb_build_object('unread',counts,'latest',latest);
end $$;
notify pgrst,'reload schema';
commit;
