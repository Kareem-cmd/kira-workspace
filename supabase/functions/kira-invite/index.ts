// Only the caller's JWT can open the role-filtered Kira workspace.
const site = 'https://workspace.kira-studios.com/';
function browserHeaders(req: Request) {
 const origin=req.headers.get('origin');
 if(origin && origin!=='https://workspace.kira-studios.com' && origin!=='https://kareem-cmd.github.io') return null;
 return {
  'Access-Control-Allow-Origin': origin || 'https://workspace.kira-studios.com',
  'Vary': 'Origin',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-supabase-api-version',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store'
 };
}
export async function handle(req: Request, env: (key: string) => string | undefined, send = fetch) {
  const cors=browserHeaders(req);
 if(!cors) return new Response(null,{status:403});
 const reply = (status: string, code = 200) => Response.json({ status }, { status: code, headers: cors });
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return reply('invalid', 405);
  const auth = req.headers.get('authorization') || '';
  if (!/^Bearer [^ ]+$/i.test(auth)) return reply('denied', 401);
  const input = await req.json().catch(() => null);
  const email = typeof input?.email === 'string' ? input.email.trim().toLowerCase() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return reply('invalid', 400);
  try {
    const url = env('SUPABASE_URL')!;
    const anon = JSON.parse(env('SUPABASE_PUBLISHABLE_KEYS') || '{}').default || env('SUPABASE_ANON_KEY');
    if (!url || !anon) return reply('unavailable', 503);
    const access = await send(url + '/rest/v1/rpc/kira_workspace', {
      method: 'POST', headers: { apikey: anon, Authorization: auth, 'Content-Type': 'application/json' },
      body: '{}', signal: AbortSignal.timeout(12000), redirect: 'error'
    });
    if (!access.ok) return reply('denied', access.status >= 500 ? 503 : 403);
    const { me, members } = await access.json();
    if (me?.role !== 'admin' || me.active !== 1 || me.email === email ||
      !members.some((m: { email: string; active: number }) => m.email === email && m.active === 1)) return reply('denied', 403);
    const key = JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}').default || env('SUPABASE_SERVICE_ROLE_KEY');
    if (!key) return reply('unavailable', 503);
    const headers = new Headers({ apikey: key, 'Content-Type': 'application/json' });
    if (!key.startsWith('sb_secret_')) headers.set('Authorization', 'Bearer ' + key);
    const response = await send(url + '/auth/v1/invite?redirect_to=' + encodeURIComponent(site), {
      method: 'POST', headers, body: JSON.stringify({ email }), signal: AbortSignal.timeout(20000), redirect: 'error'
    });
    if (response.ok) return reply('sent');
    const err = await response.json().catch(() => ({}));
    if (['email_exists', 'user_already_exists'].includes(err.error_code)) return reply('registered');
    if (response.status === 429) return reply('limited');
    return reply('mail_failed');
  } catch {
    return reply('unavailable', 503);
  }
}
if (typeof Deno !== 'undefined') Deno.serve((req: Request) => handle(req, key => Deno.env.get(key)));
