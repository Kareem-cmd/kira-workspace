import { createClient } from '@supabase/supabase-js';
import { invitationCallback, inviteStatus, type InviteResult } from './invitations';
import config from '../public-config.json';
const url = import.meta.env.VITE_SUPABASE_URL || config.url;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || config.publishableKey;
// The auth client clears the fragment when it consumes the link.
const callback = invitationCallback(window.location.hash, window.location.search);
export function acceptInviteSession(access?: string) {
  if (!callback.token) return callback.broken ? 'expired' : null;
  if (access === callback.token) {
    callback.token = null;
    return 'invite';
  }
  return 'expired';
}
export const configured = !!url && !!key;
export const supabase = configured
  ? createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null;
export async function readWorkspace() {
  if (!supabase) throw Error('قاعدة البيانات غير متصلة.');
  const { data, error } = await supabase.rpc('kira_workspace').abortSignal(AbortSignal.timeout(15000));
  if (error) throw Object.assign(Error(problem(error.message)), { code: error.code });
  return data;
}
export async function saveRecord(payload: unknown) {
  if (!supabase) throw Error('قاعدة البيانات غير متصلة.');
  const { data, error } = await writeOnce('kira_save', payload);
  if (error) throw Object.assign(Error(problem(error.message)), { code: error.code });
  return data;
}
const uncertain = 'لم يصل تأكيد الحفظ. حدّث البيانات وتحقق من السجل قبل إعادة المحاولة لتجنب التكرار.';
async function writeOnce(name: string, payload: unknown) {
  if (!navigator.onLine) throw Error('اتصالك بالإنترنت مقطوع. لم يُرسل التعديل. حاول بعد رجوع الاتصال.');
  try {
    const result = await supabase!
      .rpc(name, { payload })
      .retry(false)
      .abortSignal(AbortSignal.timeout(25000));
    if (!result.status || result.status >= 500) throw Error(uncertain);
    return result;
  } catch {
    throw Error(uncertain);
  }
}
export const asset = (name: string) => import.meta.env.BASE_URL + name;

export function problem(message: string) {
  if (/fetch|timeout|network|abort|load failed/i.test(message))
    return 'تعذر الاتصال بخادم كيرا. راجع الاتصال وحاول مرة أخرى.';
  if (message === 'Invalid login credentials') return 'البريد أو كلمة المرور غير صحيحة.';
  if (message === 'Email not confirmed') return 'أكد بريدك الإلكتروني أولًا.';
  return message || 'تعذر إكمال العملية. حاول مرة أخرى.';
}
export async function checkConnection(signal: AbortSignal) {
  if (!configured) return false;
  try {
    return (
      await fetch(url + '/auth/v1/settings', { headers: { apikey: key }, signal, cache: 'no-store' })
    ).ok;
  } catch {
    return false;
  }
}
export async function heartbeat(): Promise<string[]> {
  const { data, error } = await supabase!.rpc('kira_heartbeat').abortSignal(AbortSignal.timeout(9500));
  if (error || !Array.isArray(data)) throw error || Error('حالة الاتصال غير متاحة');
  return data;
}
export async function financeRequest(
  name: string,
  payload?: unknown,
): Promise<{ data: any; error: { message: string } | null }> {
  if (payload !== undefined) return writeOnce(name, payload);
  return supabase!.rpc(name).abortSignal(AbortSignal.timeout(15000));
}
export const onlineStore = { readWorkspace, saveRecord, heartbeat, financeRequest };
export type Store = typeof onlineStore;

export async function sendInvitation(email: string): Promise<InviteResult> {
  if (!supabase) return 'unavailable';
  try {
    const { data, error } = await supabase.functions.invoke('kira-invite', {
      body: { email },
      signal: AbortSignal.timeout(35000),
    });
    if (error) return [401, 403].includes(error.context?.status) ? 'denied' : 'unavailable';
    return inviteStatus(data?.status);
  } catch {
    return 'unavailable';
  }
}
