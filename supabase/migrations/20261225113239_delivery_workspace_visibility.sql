begin;
set local lock_timeout = '5s';
set local search_path = pg_catalog;

alter function kira_private.workspace_rows() rename to member_rows;
revoke all on function kira_private.member_rows() from public,anon,authenticated;
create function kira_private.workspace_rows() returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare snapshot jsonb; permitted jsonb; events jsonb;
begin
 snapshot:=kira_private.member_rows();
 if snapshot#>>'{me,role}' is distinct from 'delivery' then return snapshot; end if;

 select coalesce(jsonb_agg(case when item->>'kind'='settings' then
  jsonb_set(item,'{data}',jsonb_strip_nulls(jsonb_build_object(
   'name',item#>'{data,name}','league',item#>'{data,league}')))
  else item end order by ord),'[]'::jsonb) into permitted
 from jsonb_array_elements(snapshot->'rows') with ordinality as r(item,ord)
 where item->>'kind' in ('settings','client','task','project','note');

 select coalesce(jsonb_agg(item order by ord),'[]'::jsonb) into events
 from jsonb_array_elements(snapshot->'activities') with ordinality as a(item,ord)
 where item->>'message' ~ '^(إضافة|تحديث) (عميل|متابعة|مشروع|تواصل): ';

 return snapshot||jsonb_build_object('rows',permitted,'activities',events);
end $$;
revoke all on function kira_private.workspace_rows() from public,anon,authenticated;
commit;
