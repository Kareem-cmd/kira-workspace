import { createClient } from '@supabase/supabase-js';
import config from '../public-config.json';
const url = import.meta.env.VITE_SUPABASE_URL || config.url;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || config.publishableKey;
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
  const { data, error } = await supabase.rpc('kira_save', { payload });
  if (error) throw Object.assign(Error(problem(error.message)), { code: error.code });
  return data;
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
  return supabase!.rpc(name, payload ? { payload } : undefined);
}
export const onlineStore = { readWorkspace, saveRecord, heartbeat, financeRequest };
export type Store = typeof onlineStore;
