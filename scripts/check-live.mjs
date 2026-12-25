// Public endpoints only. Never send member credentials or log response bodies.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const config = JSON.parse(readFileSync(new URL('../public-config.json', import.meta.url), 'utf8'));
const db = process.env.VITE_SUPABASE_URL || config.url;
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || config.publishableKey;
assert.match(db, /^https:\/\/[a-z0-9]+\.supabase\.co\/?$/);
assert.match(key, /^sb_publishable_[a-zA-Z0-9_-]+$/);
const site = new URL('https://kareem-cmd.github.io/kira-workspace/');
// Retry connection failures only. A wrong access decision must never be hidden by a retry.
async function probe(url, options = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, {
        ...options,
        signal: AbortSignal.timeout(15000),
        redirect: 'error',
        cache: 'no-store',
      });
      if (attempt || ![502, 503, 504].includes(res.status)) return res;
      await res.body?.cancel();
    } catch (e) {
      if (attempt) throw e;
    }
    console.log('Transient connectivity problem. Retrying the same read once.');
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }
}
const checks = {
  async 'Published site and JavaScript'() {
    const page = await get(site);
    const html = await page.text();
    assert.ok(html.includes('<title>Kira Workspace'));
    const script = html.match(/src="([^"]+\/assets\/index-[\w-]+\.js)"/)?.[1];
    assert.ok(script, 'Missing main bundle');
    const asset = new URL(script, site);
    assert.ok(asset.href.startsWith(site.href));
    const js = await get(asset);
    assert.ok(js.headers.get('content-type')?.includes('javascript'));
    const bundle = await js.text();
    assert.ok(
      bundle.includes(db) && bundle.includes(key),
      'The built site points to another Supabase project or key',
    );
  },
  async 'Email sign-in and confirmation'() {
    const auth = await get(new URL('/auth/v1/settings', db), { headers: { apikey: key } });
    const settings = await auth.json();
    assert.equal(settings.external?.email, true, 'Email sign-in unavailable');
    assert.equal(settings.mailer_autoconfirm, false, 'Check email verification settings');
  },
  // Supabase Storage lists bucket metadata from the project's Postgres storage schema.
  // Expect a successful, empty anonymous read under the current access policy.
  async 'Database responds and storage metadata stays private'() {
    const response = await get(new URL('/storage/v1/bucket?limit=1', db), { headers: { apikey: key } });
    const body = await response.json();
    assert.ok(
      response.status === 200 && Array.isArray(body) && body.length === 0,
      'Expected an empty public bucket list. Check Storage access policies.',
    );
  },
  async 'Workspace refuses guest access'() {
    await deniedRead('kira_workspace');
  },
  async 'Finance refuses guest access'() {
    await deniedRead('kira_finance_list');
  },
  async 'Task discussions and team operations refuse guest access'() {
    await deniedRead('kira_ops', { p: { action: 'thread' } });
  },
  async 'Missing client portal link returns no data'() {
    const r = await get(new URL('/rest/v1/rpc/kira_portal', db), {
      method: 'POST',
      headers: { apikey: key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ k: '0'.repeat(64) }),
    });
    const response = await r.text();
    assert.ok(response.trim() === 'null' || !response.trim(), 'Unexpected portal response');
  },
};
async function deniedRead(name, params = {}) {
  const r = await probe(new URL('/rest/v1/rpc/' + name, db), {
    method: 'POST',
    headers: { apikey: key, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (![401, 403].includes(r.status)) {
    await r.body?.cancel();
    throw Error(
      'Unexpected status for anonymous read. Expected permission denied, received ' + r.status,
    );
  }
  const denied = await r.json();
  assert.ok(denied.code === '42501', 'Expected a database permission check');
}
async function get(url, options = {}) {
  const res = await probe(url, options);
  if (!res.ok) throw Error('HTTP ' + res.status);
  return res;
}
for (const [name, check] of Object.entries(checks)) {
  try {
    await check();
    console.log('PASS', name);
  } catch (err) {
    console.error('FAIL', name, err.cause?.code || err.message);
    process.exitCode = 1;
  }
}
