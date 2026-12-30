begin;
set local lock_timeout='5s';
set local search_path=pg_catalog;

-- Private directory. A member can change only their own display information.
create table kira_private.profiles(
  uid uuid primary key references auth.users(id) on delete cascade,
  job text not null default '' check(length(job)<=72),
  bio text not null default '' check(length(bio)<=280),
  photo text not null default '' check(octet_length(photo)<=45000 and
    (photo='' or photo ~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/]+=*$')),
  version integer not null default 1
);
alter table kira_private.profiles enable row level security;
revoke all on kira_private.profiles from public,anon,authenticated;

create function kira_private.team_profiles(p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare m public.kira_members; expected integer; current_version integer;
begin
 m:=public.kira_current_member();
 if p is not null then
   if jsonb_typeof(p)<>'object' or octet_length(p::text)>48000 or
    p-'{bio,job,photo,version}'::text[]<>'{}'::jsonb or
    jsonb_typeof(p->'photo') is distinct from 'string' or
    jsonb_typeof(p->'job') is distinct from 'string' or
    jsonb_typeof(p->'bio') is distinct from 'string' then
     raise exception 'Invalid profile';
   end if;
   expected:=(p->>'version')::integer;
   if expected=0 then
     insert into kira_private.profiles(uid,job,bio,photo) values(m.user_id,trim(p->>'job'),trim(p->>'bio'),p->>'photo')
     on conflict(uid) do nothing returning version into current_version;
   else
     update kira_private.profiles set job=trim(p->>'job'),bio=trim(p->>'bio'),photo=p->>'photo',version=version+1
       where uid=m.user_id and version=expected returning version into current_version;
   end if;
   if current_version is null then raise exception 'Profile changed' using errcode='40001'; end if;
 end if;
 return (select coalesce(jsonb_object_agg(a.email,to_jsonb(d)-'uid'),'{}'::jsonb)
    from public.kira_members a join kira_private.profiles d on d.uid=a.user_id where a.active);
end $$;
create function public.kira_profiles(p jsonb default null) returns jsonb language sql security invoker
 set search_path='' as $$select kira_private.team_profiles($1)$$;
revoke all on function public.kira_profiles(jsonb),kira_private.team_profiles(jsonb) from public,anon,authenticated;
grant execute on function public.kira_profiles(jsonb),kira_private.team_profiles(jsonb) to authenticated;

-- The existing write RPC already verifies the task's owner, membership and version.
-- Phases describe work. Dependencies form an acyclic graph, including within each phase.
create function kira_private.validate_task_flow() returns trigger
language plpgsql security invoker set search_path='' as $$
declare d jsonb:=new.data; refs jsonb:=coalesce(d->'flowAfter','[]'); lanes text[]:=array['brief','design','delivery'];
 ordinal integer:=array_position(lanes,coalesce(d->>'flowLane','brief')); parent public.kira_records; ref text;
begin
 if new.kind<>'task' then return new; end if;
 if d ? 'flowPoint' and (jsonb_typeof(d->'flowPoint') is distinct from 'object'
   or jsonb_typeof(d#>'{flowPoint,x}') is distinct from 'number' or jsonb_typeof(d#>'{flowPoint,y}') is distinct from 'number'
   or (d#>>'{flowPoint,x}')::numeric not between 0 and 100000 or (d#>>'{flowPoint,y}')::numeric not between 0 and 100000)
 then raise exception 'KIRA_FLOW_LINK'; end if;
 if tg_op='UPDATE' and (d-'flowPoint')=(old.data-'flowPoint') then return new; end if;
 if new.client_id is not null then
   -- Serialize concurrent edge edits, including links between different branches.
   perform pg_advisory_xact_lock(110986,hashtext(new.client_id::text));
 end if;
 if tg_op='UPDATE' and old.data->>'status'='مكتملة' and d->>'status' is distinct from 'مكتملة' then
   if exists(select from public.kira_records c where c.kind='task' and c.client_id=new.client_id and
     (c.data->'flowAfter') ? new.id::text and not exists(select from kira_private.archived a where a.task=c.id)
     and (c.data->>'status' in ('قيد التنفيذ','قيد المراجعة','مكتملة') or
       exists(select from kira_private.sessions s where s.task=c.id and stopped is null)))
   then raise exception 'KIRA_FLOW_REOPEN'; end if;
 end if;
 if tg_op='UPDATE' and old.data->>'projectId' is distinct from d->>'projectId' then
   if exists(select from public.kira_records c where c.kind='task' and
        c.client_id=new.client_id and (c.data->'flowAfter') ? new.id::text and
        (c.data->>'projectId') is distinct from (d->>'projectId'))
   then raise exception 'KIRA_FLOW_CHILD'; end if;
 end if;
 if not (d ? 'flowAfter' or d ? 'flowLane') then return new; end if;
 if ordinal is null or jsonb_typeof(refs)<>'array' or jsonb_array_length(refs)>12
    or (d ? 'flowLane' and jsonb_typeof(d->'flowLane')<>'string') then raise exception 'KIRA_FLOW_LINK'; end if;
 if jsonb_array_length(refs)=0 then return new; end if;
 if new.client_id is null or nullif(d->>'projectId','') is null or
    jsonb_array_length(refs)<>(select count(distinct e) from jsonb_array_elements_text(refs) e)
    then raise exception 'KIRA_FLOW_LINK'; end if;
 if exists(
   with recursive ancestors(id) as (
    select jsonb_array_elements_text(refs)
    union
    select jsonb_array_elements_text(r.data->'flowAfter') from ancestors a join public.kira_records r on r.id::text=a.id
      where r.kind='task' and r.client_id=new.client_id and r.data->>'projectId'=d->>'projectId'
   ) select from ancestors where id=new.id::text
 ) then raise exception 'KIRA_FLOW_CYCLE'; end if;
 for ref in select jsonb_array_elements_text(refs) order by 1 loop
   select r.* into parent from public.kira_records r where r.kind='task' and r.id::text=ref and
      r.client_id=new.client_id and r.id<>new.id and r.data->>'projectId'=d->>'projectId'
      and not exists(select from kira_private.archived a where a.task=r.id) for share;
   if not found then raise exception 'KIRA_FLOW_LINK'; end if;
   if (d->>'status' in ('قيد التنفيذ','قيد المراجعة','مكتملة') or
       exists(select from kira_private.sessions s where s.task=new.id and stopped is null)) and parent.data->>'status' is distinct from 'مكتملة'
      then raise exception 'KIRA_FLOW_BLOCKED'; end if;
 end loop;
 return new;
end $$;
revoke all on function kira_private.validate_task_flow() from public,anon,authenticated;
create trigger validate_task_flow before insert or update of data on public.kira_records
 for each row when (new.kind='task') execute function kira_private.validate_task_flow();
-- The existing task timer is an independent write path.
create function kira_private.guard_clock_flow() returns trigger language plpgsql security invoker set search_path='' as $$
declare parent_id text;
begin
 for parent_id in select jsonb_array_elements_text(r.data->'flowAfter') from public.kira_records r where r.id=new.task loop
   perform 1 from public.kira_records t where t.id::text=parent_id and t.data->>'status'='مكتملة'
    and not exists(select from kira_private.archived a where a.task=t.id) for share;
   if not found then raise exception 'KIRA_FLOW_BLOCKED'; end if;
 end loop;
 return new;
end $$;
revoke all on function kira_private.guard_clock_flow() from public,anon,authenticated;
create trigger guard_clock_flow before insert on kira_private.sessions
 for each row when(new.stopped is null) execute function kira_private.guard_clock_flow();
-- Deleting a project step independently must never strand a live successor.
-- Whole-client batches move all their tasks together.
create function kira_private.guard_step_trash() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if exists(select from public.kira_records t join public.kira_records c on c.client_id=t.client_id
   where t.id=new.task and t.kind='task' and c.kind='task' and (c.data->'flowAfter') ? t.id::text
   and not exists(select from kira_private.archived a where a.task=c.id))
 then raise exception 'KIRA_FLOW_CHILD'; end if;
 return new;
end $$;
revoke all on function kira_private.guard_step_trash() from public,anon,authenticated;
create trigger guard_step_trash before insert on kira_private.archived
 for each row when(new.batch is null or new.batch=new.task) execute function kira_private.guard_step_trash();
-- A drag only changes coordinates. It cannot change task metadata, owner, approvals, scores or mail.
create function kira_private.position_task(p jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare m public.kira_members; v integer;
begin
 perform pg_advisory_xact_lock_shared(110985,25);
 m:=public.kira_current_member();
 update public.kira_records r set data=jsonb_set(data,'{flowPoint}',jsonb_build_object('x',(p->>'x')::integer,'y',(p->>'y')::integer)),version=version+1
 where r.id=(p->>'id')::uuid and r.kind='task' and r.version=(p->>'version')::integer
   and r.client_id is not null and nullif(r.data->>'projectId','') is not null
   and (m.role='admin' or m.email=r.owner_email) and public.kira_visible(r,m)
   and not exists(select from kira_private.archived a where a.task=r.id)
 returning r.version into v;
 if v is null then raise exception 'KIRA_FLOW_STALE' using errcode='40001'; end if;
 return v;
end $$;
create function public.kira_position_task(p jsonb) returns integer language sql security invoker
 set search_path='' as $$ select kira_private.position_task($1) $$;
revoke all on function public.kira_position_task(jsonb),kira_private.position_task(jsonb) from public,anon,authenticated;
grant execute on function public.kira_position_task(jsonb),kira_private.position_task(jsonb) to authenticated;
commit;
