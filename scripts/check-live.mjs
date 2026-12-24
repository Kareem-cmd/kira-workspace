// Public endpoints only. Never send member credentials or log response bodies.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const config = JSON.parse(readFileSync(new URL('../public-config.json', import.meta.url), 'utf8'));
const db = process.env.VITE_SUPABASE_URL || config.url;
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || config.publishableKey;
assert.match(db, /^https:\/\/[a-z0-9]+\.supabase\.co\/?$/);
assert.match(key, /^sb_publishable_[a-zA-Z0-9_-]+$/);
const site = new URL('https://kareem-cmd.github.io/kira-workspace/');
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
  async 'Workspace refuses guest access'() {
    const r = await fetch(new URL('/rest/v1/rpc/kira_workspace', db), {
      method: 'POST',
      headers: { apikey: key, 'Content-Type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(15000),
      redirect: 'error',
    });
    if (![401, 403].includes(r.status)) {
      await r.body?.cancel();
      throw Error(
        'Unexpected status for anonymous read. Expected permission denied, received ' + r.status,
      );
    }
    const denied = await r.json();
    assert.ok(denied.code === '42501', 'Expected a database permission check');
  },
};
async function get(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(15000),
    redirect: 'error',
    cache: 'no-store',
  });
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
