begin;
set local lock_timeout = '5s';
set local search_path = pg_catalog;

-- Use the server clock even when an older app saves the task.
create function kira_private.stamp_task() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare stamp text := '';
begin
  if new.data->>'status' = 'مكتملة' then
    if tg_op = 'UPDATE' and old.data->>'status' = 'مكتملة' then
      stamp := coalesce(nullif(old.data->>'completedOn',''), to_char(old.updated_at at time zone 'Africa/Cairo','YYYY-MM-DD'));
    else
      stamp := to_char(now() at time zone 'Africa/Cairo','YYYY-MM-DD');
    end if;
  end if;
  new.data := jsonb_set(new.data,'{completedOn}',to_jsonb(stamp));
  return new;
end $$;
revoke all on function kira_private.stamp_task() from public, anon, authenticated;
create trigger kira_stamp_task before insert or update of data on public.kira_records
for each row when (new.kind = 'task') execute function kira_private.stamp_task();

-- Keep the existing identity checks and row filtering unchanged. Only the owner calls the base function.
alter function kira_private.kira_workspace() rename to workspace_rows;
revoke all on function kira_private.workspace_rows() from public, anon, authenticated;
create function kira_private.kira_workspace() returns jsonb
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
    where (kind='task' and data->>'status'='مكتملة' and
      left(coalesce(nullif(data->>'completedOn',''),to_char(updated_at at time zone 'Africa/Cairo','YYYY-MM-DD')),8)=period||'-')
    or (kind='deal' and data->>'stage'='مكتسبة' and left(data->>'closedAt',8)=period||'-')
  ), scores as (
    select m.email, count(*) filter(where e.kind='task') as tasks, count(*) filter(where e.kind='deal') as deals
    from public.kira_members m left join earned e on e.owner_email=m.email
    where m.active group by m.email
  )
  select coalesce(jsonb_agg(jsonb_build_object('email',email,'tasks',tasks,'deals',deals,
    'points',tasks*task_pts+deals*deal_pts) order by email),'[]'::jsonb) into totals from scores;
  return snapshot || jsonb_build_object('scores',jsonb_build_object('month',period,'totals',totals));
end $$;
revoke all on function kira_private.kira_workspace() from public, anon, authenticated;
grant execute on function kira_private.kira_workspace() to authenticated;

do $check$
begin
  if has_function_privilege('authenticated','kira_private.workspace_rows()','EXECUTE')
    or has_function_privilege('anon','kira_private.kira_workspace()','EXECUTE')
    or has_function_privilege('anon','public.kira_workspace()','EXECUTE')
    or (select prosecdef from pg_proc where oid='public.kira_workspace()'::regprocedure)
    or has_table_privilege('authenticated','public.kira_records','SELECT') then
    raise exception 'Unexpected workspace permissions';
  end if;
end $check$;
commit;
