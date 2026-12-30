import { supabase, problem } from './supabase';
import type { Row } from './model';
export type Notice = {
  id: string;
  body: string;
  title: string;
  seen: boolean;
  at: string;
  task?: string;
  lead?: string | null;
  meeting?: string;
};
export type Meeting = {
  id: string;
  host: string;
  title: string;
  notes: string;
  date: string;
  guests: string[];
  minutes: number;
};
export type Share = { client: string; until: string; selection: string[]; message: string };
export type Copy = { day: string; created: string; bytes: number };
export type Entry = {
  id: string;
  by: string;
  kind: string;
  text: string;
  at: string;
  mentions: string[];
};
export type WorkTime = { person: string; start: string; stop: string | null };
export type Thread = { events: Entry[]; time: WorkTime[] };
export type Extras = {
  binEnabled?: boolean;
  inbox?: Notice[];
  meetings?: Meeting[];
  shares?: Share[];
  copies?: Copy[];
  archived?: { id: string; title: string }[];
};
export type Act = (action: string, payload?: Record<string, unknown>) => Promise<any>;
export async function operation(action: string, payload: Record<string, unknown> = {}) {
  const { data, error } = await supabase!
    .rpc('kira_ops', { p: { ...payload, action } })
    .retry(false)
    .abortSignal(AbortSignal.timeout(25000));
  if (error) throw Error(problem(error.message));
  return data;
}
export const localDate = (s: string) =>
  new Date(s).toLocaleString(document.documentElement.lang==='en'?'en-GB':'ar-EG', {
    timeZone: 'Africa/Cairo',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
export const elapsed = (start: string, stop?: string | null) =>
  Math.max(0, Math.floor(((stop ? Date.parse(stop) : Date.now()) - Date.parse(start)) / 1000));
export const duration = (seconds: number) =>
  [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, Math.floor(seconds) % 60]
    .map((x) => String(x).padStart(2, '0'))
    .join(':');
export const timeOf = (r: Row) => (r.seconds || 0) + (r.started ? elapsed(r.started) : 0);
export function blankExtras(): Extras {
  return { inbox: [], meetings: [], shares: [], copies: [], archived: [] };
}
