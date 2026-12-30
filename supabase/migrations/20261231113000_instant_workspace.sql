begin;
set local lock_timeout='4s';

-- Send only invalidations. All actual content still passes through the caller's RPCs.
create function kira_private.live_member() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select from public.kira_members m where m.user_id=auth.uid() and m.active)
$$;
revoke all on function kira_private.live_member() from public,anon,authenticated;
grant execute on function kira_private.live_member() to authenticated;
create policy kira_listen on realtime.messages for select to authenticated
 using (extension='broadcast' and topic='kira:team' and (select realtime.topic())='kira:team'
        and (select kira_private.live_member()));

-- Opaque refresh address only. It does not authorize access to the portal.
alter table kira_private.links add column signal_id uuid not null default gen_random_uuid();
create function kira_private.rotate_signal() returns trigger
language plpgsql set search_path='' as $$
begin
 new.signal_id:=gen_random_uuid();
 return new;
end $$;
revoke all on function kira_private.rotate_signal() from public,anon,authenticated;
create trigger rotate_signal before update of digest on kira_private.links for each row
 when (old.digest is distinct from new.digest) execute function kira_private.rotate_signal();

CREATE OR REPLACE FUNCTION kira_guest.portal(k text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare l kira_private.links; c text; items jsonb;
begin
 if k is null or k!~'^[0-9a-f]{64}$' then return null;end if;
 select * into l from kira_private.links where digest=sha256(convert_to(k,'UTF8')) and expires>now()
  and exists(select from public.kira_members m where m.email=creator and m.role='admin' and m.active);
 if not found then return null;end if;
 select data->>'name' into c from public.kira_records where id=l.client and kind='client' and not exists(select from kira_private.archived a where a.task=l.client) and data->>'status'<>'مؤرشف';
 if c is null then return null;end if;
 select jsonb_agg(jsonb_build_object('title',r.data->>'title','due',r.data->>'due','status',r.data->>'status')||
 case when r.kind='project' then jsonb_build_object('type','project','total',t.total,'done',t.done)
 else jsonb_build_object('type',r.data->>'docKind','number',r.data->>'number','date',r.data->>'date','currency',r.data->>'currency',
 'scope',r.data->>'scope','terms',r.data->>'terms','taxRate',r.data->>'taxRate','discount',r.data->>'discount','items',
 (select jsonb_agg(jsonb_build_object('name',i->>'name','details',i->>'details','qty',i->>'qty','price',i->>'price')) from jsonb_array_elements(r.data->'items') i)) end order by r.updated_at desc)
 into items from public.kira_records r cross join lateral (select count(*) as total,count(*) filter(where a.data->>'status'='مكتملة') as done from public.kira_records a where a.kind='task' and a.client_id=l.client and a.data->>'projectId'=r.id::text and not exists(select from kira_private.archived where task=a.id)) t
 where not exists(select from kira_private.archived a where a.task=r.id) and r.id=any(l.selection) and r.client_id=l.client and (r.kind='project' or (r.kind='document' and r.data->>'status'='صادر'));
 return jsonb_build_object('name',c,'signal',l.signal_id,'message',l.label,'until',l.expires,'items',coalesce(items,'[]'));
end $function$;

-- One signal per scope per transaction, even during bulk operations.
create function kira_private.emit_refresh(scope text, guest uuid default null) returns void
language plpgsql security definer set search_path='' as $$
declare key text:='kira_signal.'||scope||coalesce(replace(guest::text,'-',''),'');
begin
 if current_setting(key,true)='sent' then return; end if;
 perform set_config(key,'sent',true);
 perform realtime.send('{}'::jsonb,scope,case when guest is null then 'kira:team' else 'kira:portal:'||guest::text end,guest is null);
exception when others then
 raise warning 'Kira live refresh unavailable (%)',sqlstate;
end $$;
revoke all on function kira_private.emit_refresh(text,uuid) from public,anon,authenticated;

create function kira_private.invalidate() returns trigger
language plpgsql security definer set search_path='' as $$
declare scope text:=tg_argv[0]; target uuid; parent uuid; record_id uuid; previous text; project text; item_kind text; creator_email text;
begin
 if scope='presence' and tg_op='UPDATE' then
   if old.seen_at>now()-interval '45 seconds' then return null; end if;
 end if;
 perform kira_private.emit_refresh(scope);
 if tg_table_name='links' then
   if tg_op<>'INSERT' then perform kira_private.emit_refresh('refresh',old.signal_id); end if;
   return null;
 elsif tg_table_name='kira_members' then
   if tg_op='INSERT' then return null; end if;
   creator_email:=old.email;
 elsif tg_table_name='kira_records' then
   if tg_op='DELETE' then
     parent:=old.client_id; record_id:=old.id; item_kind:=old.kind; project:=old.data->>'projectId';
   else
     parent:=new.client_id; record_id:=new.id; item_kind:=new.kind; project:=new.data->>'projectId';
     if tg_op='UPDATE' and item_kind='task' then
       previous:=old.data->>'projectId';
       if previous is not distinct from project and (old.data->>'status'='مكتملة') is not distinct from
          (new.data->>'status'='مكتملة') then return null; end if;
     end if;
   end if;
 elsif tg_table_name='archived' then
   record_id:=case when tg_op='DELETE' then old.task else new.task end;
   select r.kind,r.client_id,r.data->>'projectId' into item_kind,parent,project from public.kira_records r where r.id=record_id;
 else return null;
 end if;
 for target in select l.signal_id from kira_private.links l where l.expires>now() and (
   l.creator=creator_email or (item_kind='client' and l.client=record_id)
   or (l.client=parent and (record_id=any(l.selection) or (item_kind='task' and
    (project=any(l.selection::text[]) or previous=any(l.selection::text[])))))) loop
    perform kira_private.emit_refresh('refresh',target);
 end loop;
 return null;
end $$;
revoke all on function kira_private.invalidate() from public,anon,authenticated;
create trigger kira_live after insert or update or delete on public.kira_records for each row execute function kira_private.invalidate('workspace');
create trigger kira_live after insert or update or delete on public.kira_activities for each row execute function kira_private.invalidate('workspace');
create trigger kira_live after insert or update or delete on kira_private.alerts for each row execute function kira_private.invalidate('workspace');
create trigger kira_live after insert or update or delete on kira_private.meetings for each row execute function kira_private.invalidate('workspace');
create trigger kira_live after insert or update or delete on kira_private.links for each row execute function kira_private.invalidate('workspace');
create trigger kira_live after insert or update or delete on kira_private.task_mail for each row execute function kira_private.invalidate('workspace');
create trigger kira_live after insert or update or delete on kira_private.archived for each row execute function kira_private.invalidate('workspace');
create trigger kira_live after insert or update or delete on kira_private.copies for each row execute function kira_private.invalidate('workspace');
create trigger kira_live after insert or update or delete on public.kira_finance for each row execute function kira_private.invalidate('workspace');
create trigger kira_live after insert or update or delete on public.kira_members for each row execute function kira_private.invalidate('roster');
create trigger kira_live after insert or update or delete on kira_private.profiles for each row execute function kira_private.invalidate('profiles');
create trigger kira_live after insert or update or delete on public.kira_presence for each row execute function kira_private.invalidate('presence');
create trigger kira_live after insert or update or delete on kira_private.events for each row execute function kira_private.invalidate('thread');
create trigger kira_live after insert or update or delete on kira_private.sessions for each row execute function kira_private.invalidate('thread');
create trigger kira_live_upload after insert on storage.objects for each row when (new.bucket_id='kira-tasks') execute function kira_private.invalidate('files');
create trigger kira_live_remove after delete on storage.objects for each row when (old.bucket_id='kira-tasks') execute function kira_private.invalidate('files');
notify pgrst,'reload schema';
commit;
