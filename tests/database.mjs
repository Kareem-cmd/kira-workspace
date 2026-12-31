import { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const db = new PGlite();
await db.exec(
  `create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz); create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`,
);
await db.exec(`create role service_role;
create schema storage;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(bucket_id text,name text);
alter table storage.objects enable row level security;
grant usage on schema storage to authenticated;
grant select,insert,delete on storage.objects to authenticated;`);
const sql = (
  await fs.readFile(
    new URL('../supabase/migrations/202610080001_kira_workspace.sql', import.meta.url),
    'utf8',
  )
).replace('create extension if not exists pgcrypto;', '');
await db.exec(sql);
for (const migration of [
  'supabase/company-finance.sql',
  'supabase/migrations/20261224102110_team_presence.sql',
  'supabase/migrations/20261224113454_private_rpc_boundary.sql',
  'supabase/migrations/20261224150813_shared_monthly_standings.sql',
  'supabase/migrations/20261224161845_standalone_tasks.sql',
  'supabase/migrations/20261225113239_delivery_workspace_visibility.sql',
  'supabase/migrations/20261225114446_task_assignments.sql',
]) {
  await db.exec(await fs.readFile(new URL('../' + migration, import.meta.url), 'utf8'));
}
const rpcNames = [
  'kira_workspace()',
  'kira_save(jsonb)',
  'kira_finance_list()',
  'kira_finance_save(jsonb)',
  'kira_heartbeat()',
];
for (const name of rpcNames) {
  const check = await db.query(
    `select prosecdef,has_function_privilege('anon',oid,'EXECUTE') as guest,
 has_function_privilege('authenticated',oid,'EXECUTE') as member from pg_proc where oid=$1::regprocedure`,
    ['public.' + name],
  );
  assert.deepEqual(check.rows, [{ prosecdef: false, guest: false, member: true }]);
}
assert.deepEqual(
  (
    await db.query(
      "select has_schema_privilege('anon','kira_private','USAGE') as guest,has_schema_privilege('authenticated','kira_private','CREATE') as writes",
    )
  ).rows,
  [{ guest: false, writes: false }],
);
for (const role of ['anon', 'authenticated']) {
  await db.exec('set role ' + role);
  for (const tbl of ['members', 'records', 'activities', 'finance', 'presence']) {
    await assert.rejects(() => db.query('select * from public.kira_' + tbl), /permission denied/);
  }
  for (const f of rpcNames) {
    const query = f.replace('(jsonb)', "('{}'::jsonb)");
    await assert.rejects(
      () => db.query('select public.' + query),
      role === 'anon' ? /permission denied/ : /سجل الدخول/,
    );
    if (role === 'anon')
      await assert.rejects(() => db.query('select kira_private.' + query), /permission denied/);
  }
  await db.exec('reset role');
}
console.log(
  'PASS: all 5 exposed functions use caller privileges, anonymous/schema/direct-table access denied, signed-out requests rejected.',
);
const ids = {
  admin: '00000000-0000-4000-8000-000000000001',
  sales: '00000000-0000-4000-8000-000000000002',
  delivery: '00000000-0000-4000-8000-000000000003',
  finance: '00000000-0000-4000-8000-000000000005',
  outsider: '00000000-0000-4000-8000-000000000004',
};
for (const [role, id] of Object.entries(ids)) {
  await db.query('insert into auth.users values($1,$2,now())', [id, role + '@example.test']);
  if (role !== 'outsider')
    await db.query('insert into public.kira_members(email,name,role) values($1,$2,$3)', [
      role + '@example.test',
      role,
      role,
    ]);
}
async function as(role) {
  await db.exec('set role authenticated');
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [ids[role] || '']);
}
async function call(payload) {
  return (await db.query('select public.kira_save($1::jsonb) result', [JSON.stringify(payload)])).rows[0]
    .result;
}
async function state() {
  return (await db.query('select public.kira_workspace() result')).rows[0].result;
}
const owner = 'admin@example.test';
const save = (kind, data, clientId = '', extra = {}) => call({ kind, data, clientId, owner, ...extra });
let count = 0;
async function rejects(fn, pattern) {
  await assert.rejects(fn, pattern);
  count++;
}
await as('outsider');
await rejects(state, /غير مضاف/);
await as('admin');
assert.equal((await state()).me.role, 'admin');
count++;
await rejects(() => db.query('select * from public.kira_records'), /permission denied/);
await rejects(() => db.query("select public.kira_total('{}'::jsonb)"), /permission denied/);
const c = await save('client', { name: 'شركة اختبار', status: 'محتمل' });
count++;
await save('settings', { name: 'Kira Studio' });
const draft = {
  title: 'فاتورة',
  docKind: 'invoice',
  currency: 'EGP',
  items: [{ name: 'خدمة', qty: 2, price: 1000.25, details: 'تجربة' }],
  discount: 100,
  taxRate: 14,
  status: 'صادر',
  date: '2026-10-08',
};
const doc = await save('document', draft, c.id);
let snapshot = await state(),
  d = snapshot.rows.find((r) => r.id === doc.id);
assert.equal(d.data.clientSnapshot.name, 'شركة اختبار');
assert.ok(d.data.number.startsWith('KR-INV-'));
count++;
await rejects(() => save('document', d.data, c.id, { id: d.id, version: d.version }), /ثابت/);
await save(
  'payment',
  { documentId: d.id, amount: 1000, date: '2026-10-08', method: 'تحويل بنكي' },
  c.id,
);
await rejects(
  () =>
    save('payment', { documentId: d.id, amount: 1200, date: '2026-10-08', method: 'تحويل بنكي' }, c.id),
  /أكبر من المتبقي/,
);
await rejects(
  () => save('document', { ...draft, items: [{ name: 'سيئ', qty: -1, price: 100 }] }, c.id),
  /خارج الحدود/,
);
await rejects(() => save('document', { ...draft, discount: 5000 }, c.id), /الخصم أكبر/);
await rejects(
  () => save('deal', { title: 'سيئ', value: -1, currency: 'EGP', stage: 'جديد' }, c.id),
  /خارج الحدود/,
);
const task = await save('task', { title: 'متابعة', status: 'مفتوحة', priority: 'عادية' }, c.id);
let t = (await state()).rows.find((r) => r.id === task.id);
await save('task', { ...t.data, status: 'مكتملة' }, c.id, { id: t.id, version: t.version });
await rejects(() => save('task', t.data, c.id, { id: t.id, version: t.version }), /عدّل شخص آخر/);
const historical = await save(
  'deal',
  { title: 'مستورد', value: 100, currency: 'EGP', stage: 'مكتسبة', imported: true },
  c.id,
);
assert.equal((await state()).rows.find((r) => r.id === historical.id).data.closedAt, '');
count++;
const salesClient = await save('client', { name: 'عميل المبيعات', status: 'نشط' }, '', {
  owner: 'sales@example.test',
});
await as('sales');
snapshot = await state();
assert.equal(
  snapshot.rows.some((r) => r.id === c.id),
  false,
);
assert.equal(
  snapshot.rows.some((r) => r.id === salesClient.id),
  true,
);
count++;
await rejects(() => save('document', draft, salesClient.id), /الفواتير للحسابات/);
await rejects(
  () =>
    call({
      action: 'member',
      member: { email: 'hack@example.test', name: 'اختبار', role: 'admin', active: 1 },
    }),
  /للمدير فقط/,
);
await rejects(() => save('note', { title: 'غير مصرح', channel: 'ملاحظة' }, c.id), /اختر عميلًا/);
await as('admin');
await save('task', { title: 'تسليم', status: 'مفتوحة', priority: 'عادية' }, c.id, {
  owner: 'delivery@example.test',
});
await as('delivery');
snapshot = await state();
assert.ok(snapshot.rows.some((r) => r.id === c.id));
assert.ok(!snapshot.rows.some((r) => ['document', 'payment', 'deal'].includes(r.kind)));
count++;
await rejects(() => save('client', { name: 'غير مسموح', status: 'نشط' }), /غير مسموح/);
await as('admin');
await rejects(
  () => call({ action: 'member', member: { email: owner, name: 'admin', role: 'sales', active: 1 } }),
  /لا يمكنك/,
);
assert.ok((await state()).activities.length > 0);
count++;
console.log(
  `PASS: ${count} database checks — permissions, outsider denial, direct-access denial, document snapshots, immutable documents, payment limits, validation, concurrency versions and historical imports.`,
);
await db.exec('reset role');
const financeSave = async (data, extra = {}) =>
  (await db.query('select public.kira_finance_save($1::jsonb) id', [JSON.stringify({ data, ...extra })]))
    .rows[0].id;
const financeList = async () =>
  (await db.query('select public.kira_finance_list() result')).rows[0].result;
for (const role of ['outsider', 'sales', 'delivery']) {
  await as(role);
  await rejects(financeList, /غير مضاف|للمدير/);
  await rejects(() => financeSave({}), /غير مضاف|للمدير/);
}
await as('admin');
await rejects(() => db.query('select * from public.kira_finance'), /permission denied/);
const expense = {
  kind: 'expense',
  title: 'إيجار',
  amount: 500,
  currency: 'EGP',
  date: '2026-10-01',
  status: 'pending',
  employee: '',
  notes: '',
};
const fid = await financeSave(expense);
assert.equal((await financeList()).length, 1);
await rejects(() => financeSave({ ...expense, amount: -1 }), /موجب/);
await rejects(() => financeSave({ ...expense, amount: 1.111 }), /منزلتين/);
await rejects(() => financeSave({ ...expense, date: '2026-02-30' }), /date|range/);
await rejects(() => financeSave({ ...expense, status: 'paid' }), /مطلوبان/);
await rejects(() => financeSave({ ...expense, kind: 'salary' }), /الموظف/);
await financeSave({ ...expense, status: 'paid', paidDate: '2026-10-08' }, { id: fid, version: 1 });
await rejects(() => financeSave(expense, { id: fid, version: 1 }), /تغير/);
assert.equal((await financeList())[0].version, 2);
await db.exec('reset role');
await db.exec('set role anon');
await rejects(financeList, /permission denied/);
console.log(
  'PASS: finance access controls, required payroll fields, dates, amounts, and concurrent edit protection.',
);
await db.exec('reset role');

const beat = async () => (await db.query('select public.kira_heartbeat() as result')).rows[0].result;
await db.exec('set role anon');
await rejects(beat, /permission denied/);
await as('outsider');
await rejects(beat, /غير مضاف/);
await as('admin');
await rejects(() => db.query('select * from public.kira_presence'), /permission denied/);
await rejects(() => db.query('delete from public.kira_presence'), /permission denied/);
assert.deepEqual(await beat(), [owner]);
assert.deepEqual(await beat(), [owner]);
await as('sales');
assert.deepEqual(await beat(), [owner, 'sales@example.test']);
await db.exec("reset role; update public.kira_presence set seen_at = now() - interval '46 seconds'");
assert.deepEqual(await beat(), ['sales@example.test']);
await db.exec("update public.kira_members set active=false where role='sales'");
await as('sales');
await rejects(beat, /غير مضاف/);
await rejects(state, /غير مضاف/);
await as('admin');
assert.ok(!(await state()).scores.totals.some((m) => m.email === 'sales@example.test'));
assert.deepEqual(await beat(), [owner]);
console.log(
  'PASS: verified presence, duplicate tabs, expiry, disabled accounts and denied direct access.',
);
await db.exec("reset role; update public.kira_members set active=true where role='sales'");
await as('finance');
assert.equal((await state()).me.role, 'finance');
assert.equal((await financeList()).length, 1);
await financeSave({ ...expense, kind: 'salary', employee: 'QA' });
assert.equal((await financeList()).length, 2);
await rejects(() => save('deal', { title: 'test' }, c.id), /غير مسموح/);
await as('delivery');
await save('project', { title: 'تسليم', status: 'قيد التنفيذ' }, c.id);
await rejects(() => save('deal', {}, c.id), /غير مسموح/);
await as('sales');
const lead = await save('client', { name: 'عمل تجريبي', status: 'محتمل' });
const deal = await save('deal', { title: 'عرض', value: 2000, currency: 'EGP', stage: 'جديد' }, lead.id);
const opened = (await state()).rows.find((r) => r.id === deal.id);
await as('admin');
const changed = { ...opened.data, stage: 'مؤهل' };
await save('deal', changed, lead.id, {
  id: deal.id,
  version: opened.version,
  owner: 'sales@example.test',
});
await as('sales');
await rejects(
  () =>
    save('deal', { ...opened.data, stage: 'تفاوض' }, lead.id, { id: deal.id, version: opened.version }),
  /عدّل شخص آخر/,
);
assert.equal((await state()).rows.find((r) => r.id === deal.id).data.stage, 'مؤهل');
{
  await as('admin');
  const secret = await save('client', { name: 'Hidden customer', status: 'محتمل' });
  const won = await save(
    'deal',
    { title: 'Private sale', currency: 'EGP', value: 793215, stage: 'مكتسبة' },
    secret.id,
  );
  const task = await save(
    'task',
    { title: 'Private task', priority: 'عادية', status: 'مكتملة', completedOn: '1999-01-04' },
    secret.id,
  );
  const report = await state();
  const today = (await db.query("select to_char(now() at time zone 'Africa/Cairo','YYYY-MM-DD') as iso"))
    .rows[0].iso;
  const points = (s) => s.scores.totals.find((t) => t.email === owner);
  assert.equal(report.scores.month, today.slice(0, 7));
  assert.equal(report.scores.totals.length, 4);
  assert.deepEqual(points(report), { email: owner, tasks: 2, deals: 1, points: 70 });
  assert.deepEqual(Object.keys(report.scores).sort(), ['month', 'totals']);
  for (const row of report.scores.totals)
    assert.deepEqual(Object.keys(row).sort(), ['deals', 'email', 'points', 'tasks']);
  const { sharedScores, standings, rulesFor } = await import('../lib/race.ts');
  const getBoard = (s) =>
    standings(sharedScores(s.scores, s.members).totals, s.members, rulesFor(null, s.members));
  for (const role of ['sales', 'delivery', 'finance', 'admin']) {
    await as(role);
    const current = await state();
    assert.deepEqual(current.scores, report.scores);
    assert.deepEqual(getBoard(current), getBoard(report));
    if (role === 'sales' || role === 'delivery') {
      assert.ok(!current.rows.some((r) => r.id === secret.id || r.clientId === secret.id));
      assert.ok(!current.activities.some((a) => a.clientId === secret.id));
      assert.doesNotMatch(JSON.stringify(current), /Hidden customer|Private sale|Private task|793215/);
      await rejects(() => db.query('select kira_private.workspace_rows()'), /permission denied/);
      await rejects(() => db.query('select * from public.kira_records'), /permission denied/);
    }
  }
  assert.equal(sharedScores(null, report.members), null);
  assert.equal(sharedScores({ ...report.scores, totals: [] }, report.members), null);
  const completed = report.rows.find((r) => r.id === task.id);
  assert.equal(completed.data.completedOn, today);
  const update = async (r, patch) => {
    await save(r.kind, { ...r.data, ...patch }, secret.id, { id: r.id, version: r.version });
    return (await state()).rows.find((t) => t.id === r.id);
  };
  const stable = await update(completed, { completedOn: '2099-01-01' });
  assert.equal(stable.data.completedOn, today);
  const reopened = await update(stable, { status: 'مفتوحة' });
  assert.equal(reopened.data.completedOn, '');
  assert.equal(points(await state()).points, 60);
  const sale = report.rows.find((r) => r.id === won.id);
  const newSale = await update(sale, { stage: 'جديد' });
  assert.equal(points(await state()).points, 10);
  await update(newSale, { stage: 'مكتسبة' });
  await update(reopened, { status: 'مكتملة' });
  assert.deepEqual((await state()).scores, report.scores);
  console.log(
    'PASS: same monthly standings for all four roles, hidden customer and amount isolated, server clock, stable edits, reopening and re-closing.',
  );
}
await as('outsider');
for (const name of rpcNames)
  await rejects(() => db.query('select public.' + name.replace('(jsonb)', "('{}'::jsonb)")), /غير مضاف/);
await db.exec(
  "reset role; update auth.users set email_confirmed_at=null where email='sales@example.test'",
);
await as('sales');
await rejects(state, /أكد بريدك/);
await rejects(beat, /أكد بريدك/);
console.log(
  'PASS: all 4 roles exercise permitted writes, cross-session conflicts, outsider and unconfirmed access denied.',
);
{
  await as('admin');
  const settings = (await state()).rows.find((r) => r.kind === 'settings');
  const league = { task: 12, deal: 45, goals: { m1: { team: 'Kira', target: 200 } } };
  await save('settings', { ...settings.data, league }, '', {
    id: settings.id,
    version: settings.version,
  });
  const finished = await save(
    'task',
    { title: 'مهمة', status: 'مكتملة', priority: 'عادية', completedOn: '2000-01-01' },
    c.id,
  );
  const saved = (await state()).rows.find((r) => r.id === finished.id);
  assert.equal(
    saved.data.completedOn,
    (await db.query("select to_char(now() at time zone 'Africa/Cairo','YYYY-MM-DD') as iso")).rows[0]
      .iso,
  );
  assert.equal((await state()).scores.totals.find((m) => m.email === owner).points, 3 * 12 + 45);
  await as('delivery');
  const shared = (await state()).rows.find((r) => r.id === settings.id);
  assert.deepEqual(shared.data.league, league);
  assert.equal(shared.data.name, settings.data.name);
  await rejects(
    () =>
      save('settings', { ...shared.data, league: {} }, '', { id: settings.id, version: shared.version }),
    /غير مسموح/,
  );
  console.log(
    'PASS: shared goals, admin-only editing, preserved studio settings and task completion date.',
  );
}
{
  const data = {
    title: 'Standalone memo',
    status: 'مفتوحة',
    priority: 'عادية',
    due: '',
    notes: 'Only me and admin',
  };
  await as('sales');
  await rejects(() => save('task', data), /أكد بريدك/);
  await db.exec(
    "reset role; update auth.users set email_confirmed_at=now() where email='sales@example.test'",
  );
  await as('outsider');
  await rejects(() => save('task', data), /غير مضاف/);
  const created = {};
  for (const role of ['admin', 'sales', 'delivery', 'finance']) {
    await as(role);
    const email = role + '@example.test';
    const score = async () => (await state()).scores.totals.find((r) => r.email === email).points;
    const before = await score();
    const { id } = await save('task', { ...data, title: role + ' ' + data.title });
    created[role] = id;
    const get = async () => (await state()).rows.find((r) => r.id === id);
    assert.equal((await get()).owner, email);
    assert.equal((await get()).clientId, '');
    const done = { ...data, status: 'مكتملة', completedOn: '2000-01-01' };
    await save('task', done, '', { id, version: 1 });
    assert.notEqual((await get()).data.completedOn, '2000-01-01');
    assert.equal(await score(), before + 12);
    await rejects(() => save('task', data, '', { id, version: 1 }), /تم تعديل/);
    await save('task', done, '', { id, version: 2 });
    assert.equal(await score(), before + 12);
    await save('task', data, '', { id, version: 3 });
    assert.equal(await score(), before);
    await rejects(() => save('task', { ...data, projectId: c.id }), /المشروع/);
    await rejects(() => save('task', { ...data, title: '  ' }), /العنوان/);
    await rejects(() => db.query("select kira_private.save_linked('{}')"), /permission denied/);
  }
  for (const role of ['sales', 'delivery', 'finance', 'admin']) {
    await as(role);
    const snapshot = await state();
    const mine = snapshot.rows.filter((r) => r.kind === 'task' && !r.clientId);
    assert.equal(mine.length, role === 'admin' ? 4 : 1);
    assert.doesNotMatch(JSON.stringify(snapshot.activities), /Standalone memo/);
    if (role !== 'admin') {
      assert.equal(mine[0].id, created[role]);
      await rejects(() => save('task', data, '', { id: created.admin, version: 4 }), /غير مسموح/);
    }
    if (role === 'finance') await rejects(() => save('task', data, c.id), /غير مسموح/);
  }
  await rejects(() => save('task', data, '', { id: task.id, version: 2 }), /غير مسموح/);
  await rejects(() => save('task', data, c.id, { id: created.admin, version: 4 }), /نقل السجل/);
  await save('task', data, '', { id: created.finance, version: 4 });
  assert.equal((await state()).rows.find((r) => r.id === created.finance).owner, 'finance@example.test');
  console.log(
    'PASS: standalone tasks, four roles, visibility, ownership, version and link checks, points and reopening.',
  );
}
{
  await as('admin');
  const account = 'outsider@example.test';
  const changeMember = async (role, active) =>
    call({ action: 'member', member: { name: 'Test Member', email: account, role, active } });
  const projectClient = await save('client', { name: 'Permitted client', status: 'نشط' });
  const other = await save('client', { name: 'Other client', status: 'نشط' });
  const studio = (await state()).rows.find((r) => r.kind === 'settings');
  await save('settings', { ...studio.data, bank: 'SAMPLE_BANK_ONLY', iban: 'SAMPLE_IBAN_ONLY' }, '', {
    id: studio.id,
    version: studio.version,
  });
  await save('service', { name: 'SAMPLE_SERVICE_ONLY', price: 500, currency: 'EGP' });
  await save(
    'deal',
    { title: 'SAMPLE_DEAL_ONLY', stage: 'جديد', value: 5100, currency: 'EGP' },
    projectClient.id,
  );
  await save(
    'document',
    {
      title: 'SAMPLE_PROPOSAL_ONLY',
      docKind: 'proposal',
      currency: 'EGP',
      items: [{ name: 'example', qty: 1, price: 2000 }],
      discount: 0,
      taxRate: 0,
      status: 'مسودة',
      date: '2026-10-08',
    },
    projectClient.id,
  );
  await changeMember('delivery', 1);
  await as('outsider');
  const firstLogin = await state();
  assert.equal(firstLogin.me.email, account);
  assert.equal(firstLogin.me.role, 'delivery');
  assert.equal(firstLogin.rows.filter((r) => r.kind === 'client').length, 0);
  await rejects(() => db.query('select public.kira_finance_list()'), /متاحة للمدير/);
  await rejects(() => changeMember('admin', 1), /للمدير فقط/);
  console.log(
    'Verified accepted user was blocked until membership and could not administer team or view finance.',
  );
  await as('admin');
  await save('project', { title: 'Assigned project', status: 'لم يبدأ' }, projectClient.id, {
    owner: account,
  });
  await as('outsider');
  const after = await state();
  assert(!after.rows.some((r) => r.id === other.id));
  assert(after.rows.some((r) => r.id === projectClient.id));
  assert(!after.rows.some((r) => ['deal', 'document', 'payment'].includes(r.kind)));
  assert.doesNotMatch(
    JSON.stringify(after),
    /SAMPLE_BANK_ONLY|SAMPLE_IBAN_ONLY|SAMPLE_SERVICE_ONLY|SAMPLE_DEAL_ONLY|SAMPLE_PROPOSAL_ONLY/,
  );
  assert(after.activities.some((a) => a.message.includes('Assigned project')));
  await rejects(() => db.query('select kira_private.member_rows()'), /permission denied/);
  await as('finance');
  const authorized = await state();
  assert.match(JSON.stringify(authorized), /SAMPLE_BANK_ONLY/);
  assert.match(JSON.stringify(authorized.activities), /SAMPLE_DEAL_ONLY/);
  assert.match(JSON.stringify(authorized), /SAMPLE_SERVICE_ONLY/);
  assert.deepEqual(after.scores, authorized.scores);
  await as('admin');
  await changeMember('delivery', 0);
  await as('outsider');
  await rejects(state, /غير مضاف/);
  await rejects(() => db.query('select public.kira_heartbeat()'), /غير مضاف/);
  console.log(
    'PASS: accepted account needs an active membership, delivery feed and settings isolation, deactivation.',
  );
}
{
  const payload = {
    title: 'Assignment',
    due: '2026-12-31',
    dueTime: '13:00',
    status: 'مفتوحة',
    priority: 'عاجلة',
    notes: 'Review',
    assignedBy: 'injected',
  };
  const deliver = 'delivery@example.test',
    finance = 'finance@example.test';
  const dispatch = async (actor, id, receipt = null) =>
    (await db.query('select public.kira_task_dispatch($1,$2,$3) as j', [ids[actor], id, receipt]))
      .rows[0].j;
  await as('admin');
  const { id, notify } = await save('task', payload, '', { owner: deliver, assign: true });
  assert.equal(notify, true);
  const file = id + '/00000000-0000-4000-8000-000000000004_dGVzdA.pdf';
  const upload = (path) => db.query("insert into storage.objects values('kira-tasks',$1)", [path]);
  const files = async () => (await db.query('select * from storage.objects')).rows.length;
  await upload(file);
  await rejects(() => upload(file + '.html'), /row-level security/);
  await rejects(() => dispatch('admin', id), /permission denied/);
  await db.exec('reset role;set role service_role');
  await rejects(() => dispatch('sales', id), /Admin required/);
  const first = await dispatch('admin', id);
  assert.equal(first.email, deliver);
  assert.equal(first.by, 'admin');
  assert.equal(first.time, '13:00');
  assert.deepEqual(await dispatch('admin', id), {});
  assert.equal((await dispatch('admin', id, first.receipt)).done, true);
  await as('sales');
  assert.equal(await files(), 0);
  await rejects(() => upload(file), /row-level security/);
  await rejects(
    () => save('task', payload, '', { id, version: 1, assign: true, owner: 'sales@example.test' }),
    /غير مسموح/,
  );
  assert(!(await state()).rows.some((r) => r.id === id));
  await as('delivery');
  let row = (await state()).rows.find((r) => r.id === id);
  assert.equal(row.fileCount, 1);
  assert.equal(await files(), 1);
  assert.equal(row.owner, deliver);
  const moved = await save('task', { ...payload, status: 'قيد التنفيذ' }, '', {
    id,
    version: 1,
    assign: true,
    owner: finance,
  });
  assert.equal(moved.notify, false);
  row = (await state()).rows.find((r) => r.id === id);
  assert.equal(row.owner, deliver);
  assert.equal(row.data.status, 'قيد التنفيذ');
  await as('admin');
  assert.equal((await state()).rows.find((r) => r.id === id).mail, 'sent');
  await rejects(() => save('task', payload, '', { owner: 'unknown@example.test' }), /نشط/);
  await rejects(() => save('task', { ...payload, dueTime: '25:89' }), /وقت/);
  const switched = await save('task', payload, '', { id, version: 2, owner: finance, assign: true });
  assert.equal(switched.notify, true);
  await as('delivery');
  assert.equal(await files(), 0);
  await as('finance');
  assert.equal(await files(), 1);
  await save('task', { ...payload, status: 'مكتملة' }, '', { id, version: 3 });
  await as('admin');
  assert.equal((await state()).rows.find((r) => r.id === id).mail, null);
  const linked = await save('task', payload, c.id, { owner: finance, assign: true });
  await as('finance');
  await save('task', { ...payload, status: 'قيد التنفيذ' }, c.id, { id: linked.id, version: 1 });
  await as('admin');
  const ownTask = await save('task', payload);
  assert.equal(ownTask.notify, false);
  await db.exec('reset role;set role service_role');
  assert.deepEqual(await dispatch('admin', id), {});
  assert.equal((await dispatch('admin', linked.id)).email, finance);
  console.log(
    'PASS: task assignment, in-progress, private files, reassignment, queue leases and financial role.',
  );
}
// Upgrade an already-populated database before exercising the new policy.
await db.exec('reset role');
const operationsMigration = await fs.readFile(
  new URL('../supabase/migrations/20261225124641_team_operations.sql', import.meta.url),
  'utf8',
);
await db.exec(operationsMigration.replace(/-- CRON-BEGIN[\s\S]*?-- CRON-END/, ''));
{
  const ops = async (p) =>
    (await db.query('select public.kira_ops($1::jsonb) as x', [JSON.stringify(p)])).rows[0].x;
  const portal = async (k) => (await db.query('select public.kira_portal($1) as x', [k])).rows[0].x;
  const employee = 'delivery@example.test';
  const staff = 'sales@example.test';
  const job = { title: 'Important', status: 'مفتوحة', priority: 'عادية', notes: 'private only' };
  await as('admin');
  const { id } = await save('task', job, '', { owner: employee });
  assert.equal((await state()).copies.length, 1);
  const copy = await ops({ action: 'backup', day: (await state()).copies[0].day });
  assert.ok(copy['public.kira_records'].length);
  assert.ok(copy['public.kira_finance']);
  await as('sales');
  await rejects(() => ops({ action: 'thread', id }), /متاحة/);
  await rejects(() => ops({ action: 'backup' }), /غير مسموح/);
  await rejects(() => ops({ action: 'share', id: c.id, selection: [doc.id] }), /غير مسموح/);
  await as('delivery');
  let s = await state();
  assert.ok(!s.copies && !s.shares && s.inbox.find((x) => x.task === id));
  const work = async (status, version, extra = {}) =>
    save('task', { ...job, requiresReview: false, status }, '', { id, version, ...extra });
  await rejects(() => work('مكتملة', 1), /الاعتماد/);
  await work('قيد التنفيذ', 1);
  await ops({ action: 'start', id });
  await rejects(() => ops({ action: 'start', id }), /المؤقت/);
  await rejects(() => ops({ action: 'comment', id, text: 'No', mentions: [staff] }), /المنشن/);
  await ops({ action: 'comment', id, text: 'review', mentions: [owner] });
  await work('متوقفة', 2);
  let thread = await ops({ action: 'thread', id });
  assert.ok(thread.time[0].stop);
  assert.equal(thread.events.filter((e) => e.kind === 'comment').length, 1);
  await work('قيد المراجعة', 3);
  await as('admin');
  s = await state();
  assert.ok(s.inbox.some((x) => x.task === id && x.body.includes('أشار')));
  await ops({ action: 'read', id: s.inbox[0].id });
  assert.ok((await state()).inbox.find((x) => x.id === s.inbox[0].id).seen);
  await rejects(() => work('مطلوب تعديل', 4), /التعديلات/);
  await work('مطلوب تعديل', 4, { reviewNote: 'revise' });
  await as('delivery');
  await work('قيد المراجعة', 5);
  const score = async () => (await state()).scores.totals.find((x) => x.email === employee).tasks;
  const tasksBefore = await score();
  await as('admin');
  await work('مكتملة', 6);
  assert.equal(await score(), tasksBefore + 1);
  await as('delivery');
  await rejects(() => work('مفتوحة', 7), /الاعتماد/);
  await as('admin');
  let mt = await ops({
    action: 'meeting',
    date: '2027-01-05T12:35',
    text: 'handover',
    minutes: 30,
    guests: [employee],
  });
  await as('sales');
  assert.ok(!(await state()).meetings.some((x) => x.id === mt.id));
  await rejects(() => ops({ action: 'cancel', id: mt.id }), /غير مسموح/);
  await as('delivery');
  assert.ok((await state()).meetings.some((x) => x.id === mt.id && x.date === '2027-01-05T12:35'));
  await as('admin');
  await ops({ action: 'cancel', id: mt.id });
  assert.ok(!(await state()).meetings.some((x) => x.id === mt.id));
  const pj = await save(
    'project',
    { title: 'Launch', status: 'قيد التنفيذ', notes: 'staff eyes only' },
    c.id,
  );
  const share = { action: 'share', id: c.id, selection: [pj.id, doc.id], text: 'welcome', days: 7 };
  await rejects(() => ops({ ...share, selection: [id] }), /لنفس العميل/);
  const key = (await ops(share)).key;
  assert.equal(key.length, 64);
  await db.exec('reset role;set role anon');
  await rejects(() => state(), /permission denied/);
  await rejects(() => ops({ action: 'thread', id }), /permission denied/);
  await rejects(() => db.query('select * from kira_private.links'), /permission denied/);
  const view = await portal(key);
  assert.equal(view.items.length, 2);
  assert.doesNotMatch(
    JSON.stringify(view),
    /staff eyes only|owner_email|private only|Snapshot|@example/,
  );
  assert.equal(await portal(key.slice(0, 60) + 'ZZZZ'), null);
  await as('admin');
  const rotated = (await ops(share)).key;
  assert.equal(await portal(key), null);
  await ops({ action: 'revoke', id: c.id });
  assert.equal(await portal(rotated), null);
  console.log(
    'PASS: permissions, notifications, mentions, clocks, reviews, scoring, calendar, snapshots and isolated client links.',
  );
}

await db.exec('reset role');
await db.exec(
  await fs.readFile(
    new URL('../supabase/migrations/20261225231141_workspace_recycle_bin.sql', import.meta.url),
    'utf8',
  ),
);
{
  const op = async (action, extra = {}) =>
    (await db.query('select public.kira_ops($1::jsonb) as x', [JSON.stringify({ ...extra, action })]))
      .rows[0].x;
  const find = async (id) => (await state()).rows.find((x) => x.id === id);
  await as('admin');
  assert.equal((await state()).binEnabled, true);
  const customer = await save('client', { name: 'Recycle', status: 'محتمل' });
  const job = { title: 'Reversible', priority: 'عادية', status: 'مفتوحة' };
  const t = await save('task', job, customer.id);
  const args = { kind: 'task', id: t.id, version: 1, count: 1 };
  const group = { kind: 'client', id: customer.id, version: 1, count: 2 };
  for (const role of ['sales', 'delivery', 'finance']) {
    await as(role);
    assert.equal((await state()).binEnabled, undefined);
    for (const a of ['trash', 'bin', 'restore']) await rejects(() => op(a, args), /غير مسموح/);
  }
  await as('admin');
  await rejects(() => op('trash', { ...group, count: 1 }), /عدد/);
  assert.ok(await find(t.id));
  await op('start', args);
  await op('trash', args);
  assert.ok(!(await find(t.id)));
  assert.ok(!(await state()).archived.some((x) => x.id === t.id));
  await rejects(() => op('restoreTask', args), /سلة/);
  await rejects(() => save('task', job, customer.id, args), /سلة/);
  await rejects(() => op('restore', args), /تغير/);
  await op('trash', { ...group, count: 1 });
  await rejects(() => op('restore', { ...args, version: 2 }), /استعد/);
  await rejects(() => save('task', job, customer.id), /سلة/);
  await op('restore', { ...group, version: 2 });
  await op('restore', { ...args, version: 2 });
  assert.equal((await find(t.id)).started, null);
  const inv = await save('document', draft, customer.id);
  const pay = { documentId: inv.id, amount: 1500, date: '2026-10-08', method: 'تحويل بنكي' };
  const first = await save('payment', pay, customer.id);
  const share = { id: customer.id, selection: [inv.id], days: 7 };
  const { key } = await op('share', share);
  await rejects(() => op('trash', { kind: 'document', version: 1, count: 1, id: inv.id }), /مرتبطة/);
  const money = { kind: 'payment', version: 1, count: 1, id: first.id };
  await op('trash', money);
  await save('payment', pay, customer.id);
  await rejects(() => op('restore', { ...money, version: 2 }), /إجمالي/);
  await op('trash', { ...group, count: 4, version: 3 });
  assert.equal((await op('bin')).find((x) => x.id === customer.id).count, 4);
  assert.ok(!(await find(t.id)));
  await rejects(() => op('share', share), /محذوف/);
  await op('restore', { ...group, version: 4 });
  assert.equal((await db.query('select public.kira_portal($1) as x', [key])).rows[0].x, null);
  assert.equal((await find(t.id)).version, 5);
  assert.ok(!(await find(first.id)));
  const budget = { kind: 'finance', version: 2, id: fid };
  await op('trash', budget);
  assert.ok(!(await financeList()).some((x) => x.id === fid));
  await rejects(() => financeSave(expense, { id: fid, version: 3 }), /تغير/);
  await op('restore', { ...budget, version: 3 });
  assert.equal((await financeList()).find((x) => x.id === fid).version, 4);
  console.log(
    'PASS: admin-only recycle bin, stale changes, group restore, clock stops, portal revocation, payment limits and finance.',
  );
}
await db.exec('reset role');
await db.exec(
  await fs.readFile(
    new URL('../supabase/migrations/20261225234704_studio_project_requests.sql', import.meta.url),
    'utf8',
  ),
);
{
  const ingest = async (p) =>
    (await db.query('select public.kira_studio_request($1::jsonb) as x', [JSON.stringify(p)])).rows[0].x;
  const sample = {
    id: crypto.randomUUID(),
    name: 'Client Alpha',
    phone: '+20 100 000 0000',
    email: 'alpha@example.test',
    message: 'Private concept',
    service: 'Branding',
  };
  await db.exec(
    "insert into kira_private.studio_connector(key_hash) values(sha256(convert_to(repeat('a',64),'UTF8'))); set role anon",
  );
  await rejects(() => ingest(sample), /Forbidden/);
  await rejects(() => db.query('select * from kira_private.studio_receipts'), /permission denied/);
  await db.query("select set_config('request.headers',$1,false)", [
    JSON.stringify({ 'x-kira-studio': 'a'.repeat(64) }),
  ]);
  assert.equal((await ingest({ check: true })).ready, true);
  await rejects(() => ingest({ ...sample, email: 'bad' }), /Invalid project/);
  assert.deepEqual(await ingest(sample), { accepted: true });
  await ingest(sample);
  await ingest({
    ...sample,
    id: crypto.randomUUID(),
    email: 'Alpha@example.test',
    service: 'Marketing',
  });
  await as('admin');
  await rejects(() => ingest(sample), /permission denied/);
  const initial = await state();
  const imported = initial.rows.filter((r) => r.kind === 'client' && r.data.email === sample.email);
  assert.equal(imported.length, 1);
  const pipeline = initial.rows.filter((r) => r.kind === 'deal' && r.clientId === imported[0].id);
  assert.equal(pipeline.length, 2);
  assert.ok(
    pipeline.every(
      (r) => r.data.stage === 'جديد' && r.data.value === 0 && r.data.notes.includes(sample.message),
    ),
  );
  for (const role of ['admin', 'sales', 'delivery', 'finance']) {
    await as(role);
    let current = await state();
    let inbound = current.inbox.filter((n) => n.body === 'طلب مشروع جديد من موقع كيرا');
    assert.equal(inbound.length, 2);
    if (role === 'admin' || role === 'sales')
      assert.ok(inbound.every((n) => pipeline.some((r) => r.id === n.lead)));
    else assert.ok(inbound.every((n) => !n.lead && !JSON.stringify(n).includes(sample.name)));
  }
  await as('admin');
  await db.query('select public.kira_ops($1::jsonb)', [
    JSON.stringify({ action: 'trash', kind: 'client', id: imported[0].id, count: 3, version: 1 }),
  ]);
  assert.equal((await state()).inbox.filter((n) => n.body.includes('موقع كيرا')).length, 0);
  console.log(
    'PASS: authenticated one-way studio intake, no anonymous reads, duplicate delivery, repeat enquiries, scoped alerts and trash.',
  );
}
{
  await db.exec('reset role');
  await as('admin');
  const oldProject=await save('client',{name:'Legacy flow',status:'نشط'});
  const data={title:'Layout test',priority:'عادية',status:'مفتوحة',flowLane:'brief'};
  const old=await save('task',data,oldProject.id);
  const place=()=>save('task',{...data,flowPoint:{x:60,y:90}},oldProject.id,{id:old.id,version:1});
  const first=await place();
  assert.equal(first.id,old.id);
  assert.equal(first.notify,false);
  const placed=(await state()).rows.find(r=>r.id===old.id);
  assert.equal(placed.version,2);
  assert.deepEqual(placed.data.flowPoint,{x:60,y:90});
  await assert.rejects(place);
  console.log('PASS: pre-upgrade task layout persists with version checks and no assignment email.');
  await db.exec('reset role');
  await db.exec(await fs.readFile(new URL('../supabase/migrations/20261230194000_glass_workflows.sql',import.meta.url),'utf8'));
  await db.exec(`create schema realtime;
    create table realtime.messages(topic text, extension text, event text, payload jsonb, private boolean);
    alter table realtime.messages enable row level security;
    grant usage on schema realtime to anon,authenticated;
    grant select on realtime.messages to anon,authenticated;
    create function realtime.topic() returns text language sql stable as $$select current_setting('realtime.topic',true)$$;
    create function realtime.send(jsonb,text,text,boolean) returns void language sql as $$
      insert into realtime.messages values($3,'broadcast',$2,$1,$4)
    $$;`);
  await db.exec(await fs.readFile(new URL('../supabase/migrations/20261231113000_instant_workspace.sql',import.meta.url),'utf8'));
  const profiles=async (p=null)=>(await db.query('select public.kira_profiles($1::jsonb) as directory',[p?JSON.stringify(p):null])).rows[0].directory;
  await db.exec('set role anon');
  await assert.rejects(()=>profiles(),/permission denied/);
  await as('outsider');
  await assert.rejects(()=>profiles(),/غير مضاف/);
  await as('admin');
  const entry={job:'Creative director',bio:'Hello',photo:'',version:0};
  await profiles(entry);
  await assert.rejects(()=>profiles(entry),/Profile changed/);
  await assert.rejects(()=>profiles({...entry,photo:'<html>',version:1}),/check constraint/);
  await as('sales');
  await assert.rejects(()=>profiles({...entry,uid:ids.admin}),/Invalid profile/);
  assert.equal((await profiles())[owner].bio,'Hello');
  await profiles({...entry,bio:'Sales'});
  assert.equal((await profiles())[owner].bio,'Hello');
  await assert.rejects(()=>db.query('select * from kira_private.profiles'),/permission denied/);
  await as('admin');
  const customer=await save('client',{name:'Workflow',status:'نشط'});
  const project=await save('project',{title:'Brand',status:'قيد التنفيذ'},customer.id);
  const step={title:'Brief',status:'مفتوحة',priority:'عادية',projectId:project.id,flowLane:'brief'};
  const root=await save('task',step,customer.id);
  const design={...step,title:'Design',flowLane:'design',flowAfter:[root.id]};
  const mid=await save('task',design,customer.id);
  const update=(id,data)=>save('task',data,customer.id,{id,version:1});
  await assert.rejects(()=>db.query('select public.kira_ops($1::jsonb)',[JSON.stringify({action:'trash',kind:'task',id:root.id,version:1,count:1})]),/KIRA_FLOW_CHILD/);
  const clock=action=>db.query('select public.kira_ops($1::jsonb)',[JSON.stringify({action,id:mid.id})]);
  await assert.rejects(()=>clock('start'),/KIRA_FLOW_BLOCKED/);
  await assert.rejects(()=>update(mid.id,{...design,status:'مكتملة'}),/KIRA_FLOW_BLOCKED/);
  const parallel=await save('task',{...design,flowLane:'brief'},customer.id);
  const branch=await save('task',{...design,flowLane:'brief',flowAfter:[mid.id,parallel.id]},customer.id);
  await assert.rejects(()=>update(root.id,{...step,flowAfter:[branch.id]}),/KIRA_FLOW_CYCLE/);
  await assert.rejects(()=>update(root.id,{...step,flowAfter:[root.id]}),/KIRA_FLOW_CYCLE/);
  await assert.rejects(()=>save('task',{...design,flowAfter:[mid.id,mid.id]},customer.id),/KIRA_FLOW_LINK/);
  const project2=await save('project',{title:'Other',status:'لم يبدأ'},customer.id);
  await assert.rejects(()=>save('task',{...design,projectId:project2.id},customer.id),/KIRA_FLOW_LINK/);
  await assert.rejects(()=>update(root.id,{...step,projectId:project2.id}),/KIRA_FLOW_CHILD/);
  await update(root.id,{...step,status:'مكتملة'});
  await clock('start');
  const reopen=()=>save('task',step,customer.id,{id:root.id,version:2});
  await assert.rejects(reopen,/KIRA_FLOW_REOPEN/);
  await clock('stop');
  await update(mid.id,{...design,status:'قيد التنفيذ'});
  await assert.rejects(reopen,/KIRA_FLOW_REOPEN/);
  assert.deepEqual((await state()).rows.find(r=>r.id===mid.id).data.flowAfter,[root.id]);
  const position=(id,version,x=64)=>db.query('select public.kira_position_task($1::jsonb)',[JSON.stringify({id,version,x,y:44})]);
  await assert.rejects(()=>position(branch.id,1,-9),/KIRA_FLOW_LINK/);
  await as('sales');
  await assert.rejects(()=>position(branch.id,1),/KIRA_FLOW_STALE/);
  await as('admin');
  await position(branch.id,1);
  await assert.rejects(()=>position(branch.id,1),/KIRA_FLOW_STALE/);
  const moved=(await state()).rows.find(r=>r.id===branch.id);
  assert.deepEqual(moved.data.flowPoint,{x:64,y:44});
  assert.deepEqual(moved.data.flowAfter,[mid.id,parallel.id]);
  assert.equal(moved.data.status,'مفتوحة');

  // A profile belongs to its signed-in member, including a newly activated user.
  const photo='data:image/jpeg;base64,/9j/2Q==';
  await profiles({...entry,photo,version:1});
  for (const role of ['sales','delivery','finance']){
    await as(role);
    const roster=await profiles();
    assert.equal(roster[owner].photo,photo);
    assert.equal(roster[owner].uid,undefined);
    const email=role+'@example.test';
    await profiles({...entry,job:role,photo,version:roster[email]?.version||0});
    await assert.rejects(()=>position(branch.id,2),/KIRA_FLOW_STALE/);
  }
  await as('admin');
  for(const role of ['sales','delivery','finance'])
    assert.equal((await profiles())[role+'@example.test'].job,role);
  await db.exec('reset role');
  ids.joiner='00000000-0000-4000-8000-000000000006';
  await db.query("insert into auth.users values($1,'joiner@example.test',now())",[ids.joiner]);
  await db.query("insert into public.kira_members(email,name,role) values('joiner@example.test','New joiner','delivery')");
  await as('joiner');
  assert.equal((await profiles())['joiner@example.test'],undefined);
  await profiles({...entry,job:'New joiner',photo});
  await as('admin');
  assert.equal((await profiles())['joiner@example.test'].photo,photo);
  await db.exec("reset role; update public.kira_members set active=false where email='joiner@example.test'");
  await as('admin');
  assert.equal((await profiles())['joiner@example.test'],undefined);
  await as('joiner');
  await assert.rejects(()=>profiles(),/غير مضاف/);
  await assert.rejects(()=>position(branch.id,2),/غير مضاف/);
  await as('admin');
  const assigned=await save('task',{...step,title:'Shared order'},customer.id,{owner:'delivery@example.test'});
  await as('delivery');
  await position(assigned.id,1,144);
  await as('admin');
  assert.deepEqual((await state()).rows.find(r=>r.id===assigned.id).data.flowPoint,{x:144,y:44});
  const notices=async()=> (await db.query('select * from realtime.messages')).rows;
  await db.exec("select set_config('realtime.topic','kira:team',false)");
  const received=await notices();
  for (const event of ['profiles','workspace','thread']) assert.ok(received.some(n=>n.event===event),event);
  assert.ok(received.every(n=>n.private && n.topic==='kira:team' && !Object.keys(n.payload).length));
  await assert.rejects(()=>db.query("insert into realtime.messages(topic) values('kira:team')"),/permission denied/);
  await as('delivery');
  assert.equal((await notices()).length,received.length);
  await as('joiner');assert.equal((await notices()).length,0);
  await as('outsider');assert.equal((await notices()).length,0);
  await db.exec('reset role; set role anon');assert.equal((await notices()).length,0);
  await as('admin');
  const shareLink=async()=> (await db.query('select public.kira_ops($1::jsonb) as res',[JSON.stringify({action:'share',id:customer.id,selection:[project.id],days:2})])).rows[0].res.key;
  const guest=async key=>(await db.query('select public.kira_portal($1) as view',[key])).rows[0].view;
  const firstLink=await shareLink();
  const signal=(await guest(firstLink)).signal;
  assert.match(signal,/^[a-f0-9-]{36}$/);
  await save('task',{...step,title:'Private team detail'},customer.id);
  const nextLink=await shareLink();
  assert.equal(await guest(firstLink),null);
  assert.notEqual((await guest(nextLink)).signal,signal);
  await db.exec('reset role');
  const guestSignals=(await notices()).filter(n=>!n.private);
  assert.ok(guestSignals.filter(n=>n.topic==='kira:portal:'+signal).length>=2);
  assert.ok(guestSignals.every(n=>n.event==='refresh' && !Object.keys(n.payload).length));
  await db.exec('begin; update public.kira_records set updated_at=now() where kind=\'task\';');
  const afterBatch=await notices();
  await db.exec('rollback');
  assert.equal(afterBatch.filter(n=>n.private).length,(await notices()).filter(n=>n.private).length+1);
  console.log('PASS: live team scopes, read-only RLS, transaction grouping, portal updates and revocation.');
  await db.exec(await fs.readFile(new URL('../supabase/migrations/20261231092751_team_activity_chat.sql',import.meta.url),'utf8'));
  const team=async(op,params={})=>(await db.query('select public.kira_team($1::jsonb) result',[JSON.stringify({op,...params})])).rows[0].result;
  const token='ef0011a7-025c-46aa-877d-fde2d87255b0';
  const dm={room:'delivery@example.test',body:' confidential test ',nonce:token};
  await db.exec('set role anon');
  await assert.rejects(()=>team('summary'),/permission denied/);
  await as('outsider');await assert.rejects(()=>team('counts'),/غير مضاف/);
  await as('admin');
  const sent=await team('send',dm);
  assert.deepEqual(await team('send',dm),sent);
  await assert.rejects(()=>team('send',{...dm,room:null}),/KIRA_CHAT_RECIPIENT/);
  await assert.rejects(()=>team('send',{...dm,room:owner}),/KIRA_CHAT_RECIPIENT/);
  await assert.rejects(()=>team('send',{...dm,body:'  '}),/KIRA_CHAT_BODY/);
  await assert.rejects(()=>team('send',{...dm,room:'joiner@example.test'}),/KIRA_CHAT_RECIPIENT/);
  await team('send',{...dm,room:'',nonce:token.slice(0,-1)+'1',body:'team only'});
  assert.deepEqual((await team('counts')).unread,{});
  await as('sales');
  assert.equal((await team('history',{room:owner})).messages.length,0);
  assert.equal((await team('history',{room:dm.room})).messages.length,0);
  assert.equal((await team('history',{room:''})).messages.length,1);
  await assert.rejects(()=>team('read',{room:'',id:sent.id}),/KIRA_CHAT_RECEIPT/);
  await as('delivery');
  assert.deepEqual((await team('counts')).unread,{[owner]:1,'':1});
  assert.equal((await team('history',{room:owner})).messages[0].body,'confidential test');
  assert.deepEqual((await team('read',{room:owner,id:sent.id})).unread,{'':1});
  await team('send',{room:'sales@example.test',nonce:token,body:'between two'});
  for(const table of ['team_feed','chat','chat_reads'])await assert.rejects(()=>db.query('select * from kira_private.'+table),/permission denied/);
  const selfTask=await save('task',{...step,title:'My private task',projectId:'',flowLane:undefined},'');
  const opTeam=(action,extra={})=>db.query('select public.kira_ops($1::jsonb)',[JSON.stringify({action,id:selfTask.id,...extra})]);
  await opTeam('start');
  await opTeam('comment',{text:'internal-only'});
  const ownView=await team('summary');
  assert.equal(ownView.roster[dm.room].task,selfTask.id);
  assert.ok(ownView.feed.some(x=>x.verb==='comment'&&x.target===selfTask.id));
  assert.doesNotMatch(JSON.stringify(ownView),/internal-only|confidential test/);
  await as('sales');
  const masked=await team('summary');
  assert.equal(masked.roster[dm.room].busy,true);
  assert.equal(masked.roster[dm.room].task,null);
  assert.ok(!JSON.stringify(masked).includes(selfTask.id));
  assert.doesNotMatch(JSON.stringify(masked),/My private task/);
  await as('admin');
  assert.equal((await team('history',{room:dm.room})).messages.length,1);
  assert.equal((await team('history',{room:'sales@example.test'})).messages.length,0);
  assert.ok((await team('feed',{actor:dm.room})).feed.every(x=>x.actor===dm.room));
  await as('delivery');await opTeam('stop');
  assert.equal((await team('summary')).roster[dm.room].busy,false);
  await db.exec('reset role; alter table storage.objects add column owner_id text,add column metadata jsonb;grant usage on schema auth to authenticated;');
  await db.exec(await fs.readFile(new URL('../supabase/migrations/20261231104930_chat_media_monthly_reports.sql',import.meta.url),'utf8'));
  await as('admin');
  const path='acb9d4b2-7c82-4aef-b98c-2038e0a4c11a.png';
  const richasset={name:'مراجعة.png',path};
  const richFirst={room:dm.room,nonce:'fedcba98-0000-4000-a123-000000000010',body:'',files:[richasset],reply:sent.id,mentions:[dm.room]};
  const sendFile=()=>team('send',richFirst);
  await assert.rejects(sendFile,/KIRA_CHAT_FILES/);
  const uploadChat=(uid)=>db.query("insert into storage.objects(bucket_id,name,owner_id,metadata) values('kira-chat',$1,$2,$3)",[path,uid,JSON.stringify({mimetype:'image/png',size:456})]);
  const downloadChat=async()=> (await db.query("select name from storage.objects where bucket_id='kira-chat' and name=$1",[path])).rows.length;
  await assert.rejects(()=>uploadChat(ids.sales),/row-level security/);
  await uploadChat(ids.admin);
  const richFirstId=(await sendFile()).id;
  assert.equal((await sendFile()).id,richFirstId);
  await assert.rejects(()=>team('send',{...richFirst,files:[{path,name:'fake.exe'}]}),/KIRA_CHAT_FILES/);
  await assert.rejects(()=>team('send',{...richFirst,room:''}),/KIRA_CHAT_REPLY/);
  await assert.rejects(()=>team('send',{...richFirst,mentions:['sales@example.test']}),/KIRA_CHAT_TAGS/);
  await as('delivery');
  assert.equal(await downloadChat(),1);
  assert.equal((await team('counts')).latest[owner].mentioned,true);
  await team('react',{room:owner,id:richFirstId,mark:'🔥'});
  const richView=async()=> (await team('history',{room:owner})).messages.at(-1);
  assert.equal((await richView()).reactions[dm.room],'🔥');
  assert.equal((await richView()).files[0].size,456);
  assert.equal((await richView()).reply.body,'confidential test');
  await team('react',{room:owner,id:richFirstId,mark:''});
  assert.deepEqual((await richView()).reactions,{});
  await as('sales');
  assert.equal(await downloadChat(),0);
  await assert.rejects(()=>team('react',{room:owner,id:richFirstId,mark:'🔥'}),/KIRA_CHAT_REACTION/);
  await assert.rejects(()=>team('send',{...richFirst,room:'',reply:null}),/KIRA_CHAT_FILES/);
  await as('admin');
  const finishTask=await save('task',{title:'Completion report',status:'مكتملة',priority:'عادية',due:'2020-04-08'},'');
  const month=(await db.query("select to_char(now() at time zone 'Africa/Cairo','YYYY-MM') as m")).rows[0].m;
  const monthly=async()=> (await team('month',{month})).tasks.filter(r=>r.id===finishTask.id);
  assert.equal((await monthly()).length,1);
  assert.equal((await monthly())[0].owner,owner);
  await assert.rejects(()=>team('month',{month:'2026-13'}),/KIRA_MONTH/);
  await as('sales');assert.deepEqual(await monthly(),[]);
  await as('admin');
  await db.exec("reset role");
  await db.query("update public.kira_records set owner_email='delivery@example.test' where id=$1",[finishTask.id]);
  await as('admin');
  assert.equal((await monthly())[0].owner,owner);
  await db.exec("reset role");
  await db.query("insert into kira_private.archived(task) values($1)",[finishTask.id]);
  await as('admin');assert.deepEqual(await monthly(),[]);
  await assert.rejects(()=>db.query('select * from kira_private.chat_reactions'),/permission denied/);
  await assert.rejects(()=>db.query('select * from kira_private.task_months'),/permission denied/);
  // Offline push integration. No HTTP calls, scheduler or real push endpoints.
  await db.exec(`reset role;
    create table auth.sessions(id uuid primary key,user_id uuid,not_after timestamptz);
    insert into auth.sessions select id,id,null from auth.users;
    create function auth.jwt() returns jsonb language sql as $$select jsonb_build_object('session_id',auth.uid())$$;
    create schema if not exists vault;
    create table vault.decrypted_secrets(name text,decrypted_secret text);
    insert into vault.decrypted_secrets values ('kira_workspace_push_transport','local-only');
    create schema if not exists extensions;
    create function extensions.http_post(text,text,text) returns table(status int,content text) language sql as $$
      select 200,jsonb_object_agg(x->>'id',201)::text from jsonb_array_elements($2::jsonb->'batch') x
    $$;`);
  const pushSQL=await fs.readFile(new URL('../supabase/migrations/20261231112608_web_push.sql',import.meta.url),'utf8');
  await db.exec(pushSQL.slice(pushSQL.indexOf('create table kira_private.push_devices'),pushSQL.indexOf('select cron.schedule')));
  await db.exec(await fs.readFile(new URL('../supabase/migrations/20261231162226_push_test_receipt.sql',import.meta.url),'utf8'));
  const device=async(op,p={})=>(await db.query('select public.kira_device($1::jsonb) as v',[JSON.stringify({op,...p})])).rows[0].v;
  const pushRegistration={endpoint:'https://fcm.googleapis.com/fcm/send/example-offline',key:'B'+'a'.repeat(86),auth:'b'.repeat(22),prefs:{chat:true,mention:true,task:true,due:true}};
  const pending=async()=>{await db.exec('reset role');return (await db.query('select kira_private.push_batch() b')).rows[0].b};
  await db.exec('set role anon');await assert.rejects(()=>device('list'),/permission denied/);
  await as('delivery');
  await assert.rejects(()=>device('save',{...pushRegistration,endpoint:'https://example.test/bad'}),/check constraint/);
  const reg=await device('save',pushRegistration);
  assert.ok(reg.id);assert.equal((await device('status',pushRegistration)).id,reg.id);
  await assert.rejects(()=>db.query('select * from kira_private.push_devices'),/permission denied/);
  await as('sales');assert.deepEqual(await device('list'),[]);
  await assert.rejects(()=>device('save',pushRegistration),/KIRA_RESUBSCRIBE/);
  await as('admin');
  const pushMention=await team('send',{...dm,nonce:crypto.randomUUID(),mentions:[dm.room]});
  await team('send',{...dm,nonce:crypto.randomUUID(),room:'sales@example.test'});
  const batch1=await pending();assert.equal(batch1.length,1);assert.equal(batch1[0].data.kind,'mention');assert(!JSON.stringify(batch1).includes(dm.body.trim()));
  await as('delivery');
  assert.equal((await device('room',{message:pushMention.id})).room,owner);
  await team('read',{room:owner,id:pushMention.id});assert.equal((await pending()).length,0);
  await as('admin');await team('send',{...dm,room:'',nonce:crypto.randomUUID()});
  assert.equal((await pending())[0].data.kind,'chat');
  await db.exec('select kira_private.push_send()');assert.equal((await pending()).length,0);
  await as('delivery');await device('test',{id:reg.id});await assert.rejects(()=>device('test',{id:reg.id}),/KIRA_WAIT/);
  const probe=(await pending())[0].data;
  assert.equal(probe.kind,'test');assert.ok(probe.receipt);
  const confirm=async (proof,closed)=>db.query('select public.kira_push_receipt($1,$2,$3)',[probe.id,proof,closed]);
  await db.exec('select kira_private.push_send();set role anon');
  await confirm(crypto.randomUUID(),false);
  await as('delivery');assert.equal((await device('result',{id:probe.id})).confirmed,false);
  await db.exec('set role anon');
  await confirm(probe.receipt,true);await confirm(probe.receipt,false);
  await as('sales');assert.equal(await device('result',{id:probe.id}),null);
  await as('delivery');const receipt=await device('result',{id:probe.id});
  assert(receipt.confirmed&&receipt.closed&&receipt.elapsedMs>=0);
  console.log('PASS: single use test receipt, unguessable proof, closed tab and isolated read status.');
  await as('delivery');
  const pushTask=await call({kind:'task',owner:dm.room,data:{title:'Offline push task',status:'مفتوحة',priority:'عادية',due:'',notes:''}});
  assert.equal((await pending())[0].data.kind,'task');
  await db.exec('select kira_private.push_send()');
  await db.query(`update public.kira_records set data=data||jsonb_build_object('due',to_char((now()+interval '25 minutes') at time zone 'Africa/Cairo','YYYY-MM-DD'),'dueTime',to_char((now()+interval '25 minutes') at time zone 'Africa/Cairo','HH24:MI')) where id=$1`,[pushTask.id]);
  await db.exec('select kira_private.push_reminders();select kira_private.push_reminders()');
  const matches=(await pending()).filter(x=>x.data.task===pushTask.id);
  assert.equal(matches.length,1);assert.equal(matches[0].data.kind,'due');
  await db.query("update public.kira_records set data=data||'{\"status\":\"مكتملة\"}'::jsonb where id=$1",[pushTask.id]);
  assert.equal((await pending()).some(x=>x.data.task===pushTask.id),false);
  await as('delivery');await device('logout');assert.deepEqual(await device('list'),[]);
  console.log('PASS: chat and task push, private routing, muted readers, reminder deduplication, cancellation and device logout.');
  console.log('PASS: chat media storage, reactions, replies, tags, receipt race, frozen monthly attribution and archive filtering.');
  await db.exec("reset role;update public.kira_members set active=false where email='delivery@example.test'");
  await as('delivery');await assert.rejects(()=>team('history',{room:owner}),/غير مضاف/);
  await db.exec('reset role');
  assert.doesNotMatch(JSON.stringify(await notices()),/confidential test|internal-only|between two/);
  console.log('PASS: chat isolation, read cursors, retry deduplication, active members, activity and hidden timers.');
  console.log('PASS: four team roles, joiner, deactivation, shared profile photos and assigned movement.');
  console.log('PASS: profiles, self-only updates, membership, cross-project isolation, dependency order and parent completion.');
}
await db.close();
const { financeSummary } = await import('../lib/finance.ts');
const fr = (kind, amount, status = 'pending', currency = 'EGP', date = '2026-10-01', paidDate = '') => ({
  id: kind,
  data: { kind, amount, status, currency, date, paidDate },
});
const inv = {
  id: 'invoice',
  kind: 'document',
  data: {
    docKind: 'invoice',
    status: 'صادر',
    currency: 'EGP',
    date: '2026-10-01',
    items: [{ qty: 1, price: 1000 }],
    discount: 100,
    taxRate: 10,
  },
};
const payment = {
  id: 'payment',
  kind: 'payment',
  data: { documentId: 'invoice', amount: 400, date: '2026-11-01' },
};
const entries = [
  fr('expense', 100, 'paid', 'EGP', '2026-10-01', '2026-10-02'),
  fr('salary', 200),
  fr('asset', 500, 'paid', 'EGP', '2026-10-01', '2026-10-02'),
  fr('income', 50),
  fr('income', 999, 'paid', 'USD'),
  fr('expense', 888, 'void'),
];
const summary = financeSummary(entries, [inv, payment], '2026-10', 'EGP');
assert.equal(summary.revenue, 950);
assert.equal(summary.profit, 650);
assert.equal(summary.cash, -600);
assert.equal(summary.receivables, 640);
assert.equal(summary.payables, 200);
assert.equal(summary.assets, 500);
assert.equal(financeSummary(entries, [inv, payment], '2026-11', 'EGP').cash, 400);
console.log(
  'PASS: invoice tax excluded from operating revenue, partial payments, payment dates, assets separated from expenses, payroll accrual, currency isolation and void entries.',
);

{
  const { createTour } = await import('../lib/tour.ts');
  const first = createTour();
  const demoCustomer = (await first.readWorkspace()).rows.find((x) => x.kind === 'client');
  const group = (await first.readWorkspace()).rows.filter(
    (x) => x.id === demoCustomer.id || x.clientId === demoCustomer.id,
  );
  const demoArgs = {
    id: demoCustomer.id,
    kind: demoCustomer.kind,
    version: demoCustomer.version,
    count: group.length,
  };
  await first.demoOp('trash', demoArgs);
  assert.ok(!(await first.readWorkspace()).rows.some((x) => group.some((r) => r.id === x.id)));
  assert.equal((await first.demoOp('bin', {}))[0].count, group.length);
  await first.demoOp('restore', { ...demoArgs, version: demoArgs.version + 1 });
  assert.equal(
    (await first.readWorkspace()).rows.filter((x) => group.some((r) => r.id === x.id)).length,
    group.length,
  );
  assert.deepEqual(await first.demoOp('bin', {}), []);
  const plain = await first.saveRecord({
    kind: 'task',
    clientId: '',
    data: { title: 'مهمة تجريبية', status: 'مفتوحة', priority: 'عادية' },
  });
  const copy = await first.readWorkspace();
  assert.equal(copy.rows.find((r) => r.id === plain.id).owner, copy.me.email);
  assert.equal(copy.rows.find((r) => r.id === plain.id).clientId, '');
  const task = copy.rows.find((r) => r.kind === 'task' && r.clientId);
  await first.saveRecord({ ...task, data: { ...task.data, status: 'مكتملة' } });
  assert.equal((await first.readWorkspace()).rows.find((r) => r.id === task.id).data.status, 'مكتملة');
  assert.equal(
    (await createTour().readWorkspace()).rows.find((r) => r.id === task.id).data.status,
    'مفتوحة',
  );
  assert.ok(copy.activities.every((a) => Number.isFinite(Date.parse(a.createdAt))));
  assert.ok(copy.members.every((m) => m.email.endsWith('@example.test')));
  assert.ok((await first.heartbeat()).every((email) => copy.members.some((m) => m.email === email)));
  await assert.rejects(() => first.saveRecord({ action: 'member' }), /الحساب الفعلي/);
  console.log(
    'PASS: interactive tour isolation, simulated roster, activity dates, reset and member controls.',
  );
}

{
  const { checkNewPassword } = await import('../lib/password.ts');
  const sample = 'Synthetic-only test phrase ✓';
  const digest = Buffer.from(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(sample)))
    .toString('hex')
    .toUpperCase();
  let attempts = 0;
  const mock =
    (body, status = 200) =>
    async (url, options) => {
      attempts++;
      assert.equal(url, 'https://api.pwnedpasswords.com/range/' + digest.slice(0, 5));
      assert.equal(options.credentials, 'omit');
      assert.equal(options.referrerPolicy, 'no-referrer');
      assert.equal(options.cache, 'no-store');
      assert.deepEqual(options.headers, { 'Add-Padding': 'true' });
      assert.equal(options.body, undefined);
      return new Response(body, { status });
    };
  await assert.rejects(() => checkNewPassword('abc', mock('')), /١٢/);
  assert.equal(attempts, 0);
  const tail = digest.slice(5);
  await assert.rejects(
    () => checkNewPassword(sample, mock('0'.repeat(35) + ':0\r\n' + tail + ':8\r\n')),
    /تسريبات/,
  );
  await checkNewPassword(sample, mock(tail + ':0\n' + '0'.repeat(35) + ':8'));
  await assert.rejects(() => checkNewPassword(sample, mock('', 503)), /تعذّر فحص/);
  await assert.rejects(() => checkNewPassword(sample, mock('<html>')), /تعذّر فحص/);
  console.log(
    'PASS: new password privacy, minimum length, leaked value, padding, unavailable and invalid provider responses.',
  );
}

{
  const { focusPlan } = await import('../lib/focus.ts');
  const date = '2026-12-24';
  const make = (id, due, done = false, stamp = date + 'T10:00:00Z', urgent = false) => ({
    id,
    kind: 'task',
    data: { due, status: done ? 'مكتملة' : 'مفتوحة', priority: urgent ? 'عاجلة' : 'عادية' },
    updatedAt: stamp,
  });
  const rows = [
    make('later', '2026-12-26'),
    make('friday', '2026-12-25'),
    make('saturday', '2026-12-19', true, '2026-12-19T12:00:00Z'),
    make('old', '2026-11-30', true, '2026-12-01T12:00:00Z'),
    make('undated', ''),
    make('done', date, true),
    make('late', '2026-12-18'),
    make('due', date),
    make('urgent', date, false, undefined, true),
    { ...make('deal', date), kind: 'deal' },
  ];
  const today = focusPlan(rows, date);
  assert.deepEqual(
    today.plan.map((r) => r.id),
    ['late', 'urgent', 'due', 'done'],
  );
  assert.equal(today.finished, 1);
  assert.equal(today.remaining, 3);
  const week = focusPlan(rows, date, true);
  assert.deepEqual(
    [week.start, week.end, week.finished, week.remaining],
    ['2026-12-19', '2026-12-25', 2, 4],
  );
  assert.equal(focusPlan([], date).plan.length, 0);
  const closed = rows.map((r) =>
    r.id === 'late' ? make('late', '2026-12-18', true, '2026-12-23T22:15:00Z') : r,
  );
  const after = focusPlan(closed, date);
  assert.equal(after.finished, 2);
  assert.equal(after.plan.length, 4);
  assert.equal(focusPlan([make('last', date, true)], date).remaining, 0);
  console.log('PASS: Cairo daily and weekly goals, priority, carry-over, empty periods and completion.');
}

{
  const { standings, rulesFor, aggregate, withCompletion, reached, memberKey, stamp } = await import(
    '../lib/race.ts'
  );
  const members = ['a', 'b', 'c', 'd'].map((name, i) => ({
    name,
    email: name + '@example.test',
    active: i !== 3,
  }));
  const rules = rulesFor(null, members);
  const [a, b, c, d] = members;
  assert.deepEqual([rules.task, rules.deal, rules.goals[memberKey(a)].target], [10, 50, 100]);
  const t = {
    id: '1',
    kind: 'task',
    owner: a.email,
    updatedAt: '2026-11-30T23:00:00Z',
    data: { status: 'مكتملة' },
  };
  const deal = {
    id: '2',
    kind: 'deal',
    owner: b.email,
    data: { stage: 'مكتسبة', closedAt: '2026-12-01' },
  };
  assert.equal(stamp(t), '2026-12-01');
  assert.equal(withCompletion(t.data, t, '2027-01-02').completedOn, '2026-12-01');
  const todo = { ...t, data: withCompletion({ status: 'مفتوحة' }, t, '2026-12-04') };
  assert.equal(stamp(todo), '');
  assert.equal(withCompletion(t.data, todo, '2027-01-02').completedOn, '2027-01-02');
  const scores = (rows) => standings(aggregate(rows, members, '2026-12'), members, rules);
  const first = scores([
    t,
    t,
    deal,
    { ...deal, id: '3', owner: c.email },
    { ...deal, id: '4', owner: d.email },
    { ...deal, id: '5', data: { ...deal.data, closedAt: '' } },
    { ...deal, id: '6', data: { ...deal.data, stage: 'مفقودة' } },
    { ...deal, id: '7', data: { ...deal.data, closedAt: '2026-11-20' } },
    { ...t, id: '8', data: { ...t.data, completedOn: '2026-11-01' } },
  ]);
  assert.deepEqual(
    first.people.map((p) => [p.name, p.points, p.rank]),
    [
      ['b', 50, 1],
      ['c', 50, 1],
      ['a', 10, 3],
    ],
  );
  assert.deepEqual(
    first.teams.map((p) => [p.points, p.percent]),
    [
      [50, 50],
      [60, 30],
    ],
  );
  const win = scores([deal, { ...deal, id: '10' }]);
  assert.deepEqual(
    reached(win.people, first.people).map((p) => p.name),
    ['b'],
  );
  assert.equal(reached(win.teams, first.teams).length, 1);
  assert.equal(reached(win.people, win.people).length, 0);
  assert.equal(scores([todo]).people[0].points, 0);
  assert.equal(scores([{ ...t, owner: c.email }]).people[0].name, 'c');
  console.log(
    'PASS: monthly ranking, ties, active roster, normalized team goals, Cairo dates, ownership, undo, deduplication and crossing a target.',
  );
}

{
  const { handle } = await import('../supabase/functions/kira-invite/index.ts');
  const { automaticInvite, invitationCallback, inviteStatus } = await import('../lib/invitations.ts');
  const me = { role: 'admin', active: 1, email: 'manager@example.test' };
  const email = 'new@example.test',
    member = { email, active: 1, role: 'sales' };
  const p = { action: 'member', member, newMember: true };
  assert.equal(automaticInvite(p, false), email);
  for (const invalid of [
    { ...p, newMember: false },
    { ...p, member: { ...member, active: 0 } },
    { ...p, action: 'other' },
  ])
    assert.equal(automaticInvite(invalid, false), '');
  assert.equal(automaticInvite(p, true), '');
  assert.equal(inviteStatus('unknown'), 'unavailable');
  assert.equal(
    invitationCallback('#access_token=test&refresh_token=placeholder&type=invite', '').token,
    'test',
  );
  assert.equal(
    invitationCallback('#access_token=test&refresh_token=placeholder&type=recovery', '').token,
    null,
  );
  assert.equal(invitationCallback('#error=access_denied&error_code=otp_expired', '').broken, true);
  assert.equal(invitationCallback('#type=invite', '').broken, true);
  const config = {
    SUPABASE_ANON_KEY: 'public-test',
    SUPABASE_SERVICE_ROLE_KEY: 'server-test',
    SUPABASE_URL: 'https://example.test',
  };
  const request = (data, authorization = 'Bearer example') =>
    new Request('https://example.test/invite', {
      method: 'POST',
      headers: { authorization },
      body: JSON.stringify(data),
    });
  for (const origin of [
    'https://workspace.kira-studios.com',
    'https://kareem-cmd.github.io',
    'https://invalid.example',
  ]) {
    const r = await handle(
      new Request('https://example.test/invite', { method: 'OPTIONS', headers: { origin } }),
      () => undefined,
    );
    assert.equal(
      r.headers.get('Access-Control-Allow-Origin'),
      origin.includes('invalid') ? null : origin,
    );
    assert.equal(r.status, origin.includes('invalid') ? 403 : 200);
  }
  const simulate = async (actor, target, req, result = 200, code = '') => {
    let sent = 0;
    const r = await handle(
      req,
      (k) => config[k],
      async (url, init) => {
        if (url.endsWith('/rpc/kira_workspace')) {
          assert.equal(init.headers.Authorization, 'Bearer example');
          assert.equal(init.headers.apikey, 'public-test');
          return actor
            ? Response.json({ me: actor, members: [target] })
            : Response.json({}, { status: 401 });
        }
        sent++;
        assert.equal(init.headers.get('apikey'), 'server-test');
        assert.equal(
          new URL(url).searchParams.get('redirect_to'),
          'https://workspace.kira-studios.com/',
        );
        assert.deepEqual(JSON.parse(init.body), { email });
        return Response.json({ privateData: 'hidden', error_code: code }, { status: result });
      },
    );
    const body = await r.json();
    assert.deepEqual(Object.keys(body), ['status']);
    return [r.status, body.status, sent];
  };
  assert.deepEqual(await simulate(me, member, request({ email }, '')), [401, 'denied', 0]);
  for (const actor of [null, { ...me, role: 'sales' }, { ...me, active: 0 }, { ...me, email }]) {
    assert.deepEqual(await simulate(actor, member, request({ email, role: 'admin' })), [
      403,
      'denied',
      0,
    ]);
  }
  for (const target of [
    { ...member, active: 0 },
    { ...member, email: 'other@example.test' },
  ])
    assert.deepEqual(await simulate(me, target, request({ email })), [403, 'denied', 0]);
  assert.deepEqual(
    await simulate(
      me,
      member,
      request({ email, role: 'admin', redirect_to: 'https://invalid.example' }),
    ),
    [200, 'sent', 1],
  );
  for (const [status, code, label] of [
    [422, 'email_exists', 'registered'],
    [429, '', 'limited'],
    [500, '', 'mail_failed'],
  ])
    assert.deepEqual(await simulate(me, member, request({ email }), status, code), [200, label, 1]);
  console.log(
    'PASS: member invite gating, role checks, fixed site, mail failures, duplicate accounts and invite-only password callback.',
  );
}

{
  const { validateAttachment, prettyFileName, compareTasks, overdue, taskLink } = await import(
    '../lib/tasks.ts'
  );
  const id = '12345678-abcd-4321-8234-123456789abc';
  const file = { name: 'مراجعة تصميم كيرا.pdf', size: 1024 };
  const { encoded } = validateAttachment(file);
  assert.equal(prettyFileName(id + '_' + encoded), file.name);
  assert.throws(() => validateAttachment({ ...file, size: 10485761 }));
  assert.throws(() => validateAttachment({ ...file, name: 'a.html' }));
  assert.equal(taskLink('?task=' + id), id);
  assert.equal(taskLink('?task=invalid'), null);
  const a = { data: { status: 'قيد التنفيذ', due: '2026-12-30', dueTime: '12:00' } };
  const b = { data: { status: 'مكتملة', due: '2026-12-01' } };
  assert.ok(compareTasks(a, b) < 0);
  assert.equal(overdue(a, '2026-12-30', '12:01'), true);
  assert.equal(overdue(a, '2026-12-30', '11:59'), false);
  assert.equal(overdue(b, '2026-12-30', '12:01'), false);
  console.log('PASS: Arabic filenames, file limits, deep links, sorting and deadlines.');
}

{
  const { preferences, defaultPrefs, monthDays, groupByDay, blankFilters, filterTasks } = await import(
    '../lib/dashboard.ts'
  );
  const today = '2026-12-25';
  const task = (id, due, status, extra = {}) => ({
    kind: 'task',
    id,
    clientId: 'client',
    data: { title: 'تصميم', priority: 'عادية', status, due, ...extra },
  });
  const rows = [
    task('late', '2026-12-24', 'مفتوحة'),
    task('review', today, 'قيد المراجعة', {
      dueTime: '07:30',
      priority: 'عاجلة',
      projectId: 'p',
      title: 'مُراجعة 2',
    }),
    task('due', today, 'قيد التنفيذ', { dueTime: '15:00' }),
    task('closed', '2026-12-23', 'مكتملة'),
    task('week', '2026-12-31', 'قيد التنفيذ'),
    task('next', '2027-01-01', 'مفتوحة'),
    { ...task('none', '', 'متوقفة'), clientId: '' },
    { kind: 'client', data: { name: 'test' } },
  ];
  const find = (patch) =>
    filterTasks(rows, { ...blankFilters, ...patch }, today, () => '', '09:00').map((r) => r.id);
  assert.deepEqual(find({ period: 'week' }), ['review', 'due', 'week']);
  assert.deepEqual(find({ period: 'late' }), ['late', 'review']);
  assert.deepEqual(find({ status: 'unfinished', period: 'month' }), ['late', 'review', 'due', 'week']);
  assert.deepEqual(
    find({
      status: 'قيد المراجعة',
      period: 'today',
      priority: 'عاجلة',
      client: 'client',
      project: 'p',
      query: 'مراجعة ٢',
    }),
    ['review'],
  );
  assert.deepEqual(find({ period: 'none', client: 'none' }), ['none']);
  assert.deepEqual(find({ priority: 'عاجلة', status: 'مكتملة' }), []);
  assert.equal(groupByDay(rows.slice(0, -1)).get(today).length, 2);
  assert.equal(groupByDay(rows.slice(0, -1)).get('')[0].id, 'none');
  assert.equal(monthDays('2024-02').includes('2024-02-29'), true);
  assert.equal(monthDays('2027-01').length, 42);
  assert.equal(monthDays('2027-01')[0], '2026-12-26');
  assert.deepEqual(preferences({ layout: 'bad', home: -1, role: 'admin', race: 'false' }), defaultPrefs);
  assert.deepEqual(preferences({ layout: 'month', home: 3, race: false, team: true }), {
    ...defaultPrefs,
    layout: 'month',
    home: 3,
    race: false,
  });
  console.log(
    'PASS: dashboard filters, Cairo deadlines, month rollover, task groups and presentation settings.',
  );
}
