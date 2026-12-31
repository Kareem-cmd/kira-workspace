begin;
set local lock_timeout='4s';
-- Short-lived receipt for explicit device tests only. No notification contents or browsing history.
alter table kira_private.push_queue
 add column test_proof uuid,
 add column requested_at timestamptz,
 add column confirmed_at timestamptz,
 add column closed_at_test boolean;
create function kira_private.prepare_push_test() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 new.test_proof:=gen_random_uuid();
 new.requested_at:=clock_timestamp();
 return new;
end $$;
revoke all on function kira_private.prepare_push_test() from public,anon,authenticated;
create trigger prepare_push_test before insert on kira_private.push_queue for each row when (new.kind='test') execute function kira_private.prepare_push_test();

create or replace function kira_private.push_batch() returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',q.id,'url',d.endpoint,'p256dh',d.p256dh,'auth',d.secret,
  'ttl',greatest(1,extract(epoch from q.until_at-now())::int),
  'data',jsonb_strip_nulls(jsonb_build_object('lang',d.lang,'kind',q.kind,'task',q.target,'message',q.message::text,'id',q.id,'receipt',q.test_proof))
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

-- A closed page has no user token. Only the encrypted test payload carries this single-use capability.
create function kira_private.finish_push_test(ticket uuid,proof uuid,closed boolean) returns void
language sql security definer set search_path='' as $$
 update kira_private.push_queue set confirmed_at=clock_timestamp(),test_proof=null,closed_at_test=closed
 where id=ticket and kind='test' and test_proof=proof and confirmed_at is null and until_at>clock_timestamp()
$$;
create function public.kira_push_receipt(ticket uuid,proof uuid,closed boolean) returns void
language sql security invoker set search_path=''
begin atomic
 select kira_private.finish_push_test(ticket,proof,closed);
end;
revoke all on function public.kira_push_receipt(uuid,uuid,boolean),kira_private.finish_push_test(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.kira_push_receipt(uuid,uuid,boolean),kira_private.finish_push_test(uuid,uuid,boolean) to anon,authenticated;

create function kira_private.push_test_status(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare initial jsonb;
begin
 if (p->>'op') is distinct from 'result' then return null;end if;
 initial:=kira_private.push_config(p);
 if initial is null then return null;end if;
 return (select initial||jsonb_build_object('confirmed',confirmed_at is not null,
    'closed',closed_at_test,'elapsedMs',round(extract(epoch from (confirmed_at-requested_at))*1000))
    from kira_private.push_queue where kind='test' and id=(p->>'id')::uuid);
end $$;
revoke all on function kira_private.push_test_status(jsonb) from public,anon,authenticated;
grant execute on function kira_private.push_test_status(jsonb) to authenticated;

-- Only the authenticated session which requested a test can read its status.
create or replace function public.kira_device(p jsonb) returns jsonb language sql security invoker set search_path='' as $$
 select case when p->>'op'='result' then kira_private.push_test_status(p)
 else kira_private.push_config(p) end
$$;
notify pgrst,'reload schema';
commit;
