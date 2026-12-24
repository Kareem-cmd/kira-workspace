-- Run once on a Kira database with the workspace, finance and presence functions.
-- Abort on a naming conflict. Do not add kira_private to the exposed API schemas.
begin;
set local lock_timeout = '5s';
set local search_path = pg_catalog;
create schema kira_private;
revoke all on schema kira_private from public, anon, authenticated;
grant usage on schema kira_private to authenticated;

-- Keep the original implementations, including all existing role and version checks.
alter function public.kira_workspace() set schema kira_private;
alter function public.kira_save(jsonb) set schema kira_private;
alter function public.kira_finance_list() set schema kira_private;
alter function public.kira_finance_save(jsonb) set schema kira_private;
alter function public.kira_heartbeat() set schema kira_private;

alter function kira_private.kira_workspace() set search_path = '';
alter function kira_private.kira_save(jsonb) set search_path = '';
alter function public.kira_validate(text,jsonb) set search_path = '';
alter function public.kira_current_member() set search_path = '';
alter function public.kira_visible(public.kira_records,public.kira_members) set search_path = '';
alter function public.kira_access_client(uuid,public.kira_members) set search_path = '';
alter function public.kira_total(jsonb) set search_path = '';

revoke all on all functions in schema kira_private from public, anon, authenticated;
grant execute on function kira_private.kira_workspace(), kira_private.kira_save(jsonb),
 kira_private.kira_finance_list(), kira_private.kira_finance_save(jsonb),
 kira_private.kira_heartbeat() to authenticated;

-- Retain the PostgREST signatures and execute these entry points as the caller.
create function public.kira_workspace() returns jsonb
language sql security invoker set search_path = '' as $$
 select kira_private.kira_workspace()
$$;
create function public.kira_save(payload jsonb) returns jsonb
language sql security invoker set search_path = '' as $$
 select kira_private.kira_save($1)
$$;
create function public.kira_finance_list() returns jsonb
language sql security invoker set search_path = '' as $$
 select kira_private.kira_finance_list()
$$;
create function public.kira_finance_save(payload jsonb) returns uuid
language sql security invoker set search_path = '' as $$
 select kira_private.kira_finance_save($1)
$$;
create function public.kira_heartbeat() returns jsonb
language sql security invoker set search_path = '' as $$
 select kira_private.kira_heartbeat()
$$;
revoke all on function public.kira_workspace(), public.kira_save(jsonb),
 public.kira_finance_list(), public.kira_finance_save(jsonb),
 public.kira_heartbeat() from public, anon, authenticated;
grant execute on function public.kira_workspace(), public.kira_save(jsonb),
 public.kira_finance_list(), public.kira_finance_save(jsonb),
 public.kira_heartbeat() to authenticated;

do $check$
begin
 if exists (
  select 1 from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.proname like 'kira_%'
  and (has_function_privilege('anon',p.oid,'EXECUTE')
       or (p.prosecdef and has_function_privilege('authenticated',p.oid,'EXECUTE')))
 ) then raise exception 'Unexpected Kira execution privileges'; end if;
 if (select count(*) from pg_proc where pronamespace = 'kira_private'::regnamespace
   and prosecdef and position('public.kira_current_member()' in prosrc)>0) <> 5
 then raise exception 'Expected five verified Kira functions'; end if;
end $check$;
notify pgrst, 'reload schema';
commit;
