-- One timestamp per verified team member, independent of device/tab count.
create table if not exists public.kira_presence (
  user_id uuid primary key references auth.users(id) on delete cascade,
  seen_at timestamptz not null default now()
);
alter table public.kira_presence enable row level security;
revoke all on table public.kira_presence from public, anon, authenticated;

create or replace function public.kira_heartbeat() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  caller public.kira_members;
  roster jsonb;
begin
  caller := public.kira_current_member();
  insert into public.kira_presence as p (user_id,seen_at)
  values (caller.user_id, now())
  on conflict (user_id) do update set seen_at = excluded.seen_at
    where p.seen_at < now() - interval '10 seconds';
  select coalesce(jsonb_agg(m.email order by m.email),'[]'::jsonb) into roster
    from public.kira_members m
    join public.kira_presence p on p.user_id = m.user_id
    where m.active and p.seen_at > now() - interval '45 seconds';
  return roster;
end;
$$;
revoke all on function public.kira_heartbeat() from public, anon;
grant execute on function public.kira_heartbeat() to authenticated;
