import type { Row } from './model';
import { overdue, cairoTime } from './tasks.ts';

export const layouts = ['list', 'board', 'month', 'groups'] as const;
export type Layout = (typeof layouts)[number];
export const panels = ['المجمّعة', 'العمل اليومي', 'المؤشرات', 'المنافسة', 'رحلة العميل'];
export const defaultPrefs = {
  layout: 'list' as Layout,
  home: 0,
  metrics: true,
  visuals: true,
  agenda: true,
  race: true,
  workFirst: false,
};
export type Preferences = typeof defaultPrefs;
export function preferences(input: unknown): Preferences {
  const clean = { ...defaultPrefs };
  if (!input || typeof input !== 'object') return clean;
  const raw = input as Record<string, unknown>;
  if (layouts.includes(raw.layout as Layout)) clean.layout = raw.layout as Layout;
  if (
    typeof raw.home === 'number' &&
    Number.isInteger(raw.home) &&
    raw.home >= 0 &&
    raw.home < panels.length
  )
    clean.home = raw.home;
  for (const k of ['metrics', 'visuals', 'agenda', 'race', 'workFirst'] as const) {
    if (typeof raw[k] === 'boolean') clean[k] = raw[k];
  }
  return clean;
}
export const blankFilters = { status: '', priority: '', period: '', project: '', client: '', query: '' };
export type Filters = typeof blankFilters;
export const periods = {
  '': 'كل المواعيد',
  late: 'متأخرة',
  today: 'اليوم',
  week: '٧ أيام قادمة',
  month: 'هذا الشهر',
  none: 'بدون موعد',
};
export function shiftDate(date: string, n: number) {
  const d = new Date(date + 'T12:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function monthDays(month: string) {
  const first = month + '-01';
  const start = shiftDate(first, -((new Date(first + 'T12:00Z').getUTCDay() + 1) % 7));
  const weeks = shiftDate(start, 35).startsWith(month) ? 6 : 5;
  return Array.from({ length: weeks * 7 }, (_, i) => shiftDate(start, i));
}
export function matchesPeriod(r: Row, period: string, today: string, time: string) {
  const due = r.data.due;
  switch (period) {
    case 'today':
      return due === today;
    case 'late':
      return overdue(r, today, time);
    case 'week':
      return !!due && due >= today && due <= shiftDate(today, 6);
    case 'month':
      return !!due && due.slice(0, 7) === today.slice(0, 7);
    case 'none':
      return !due;
    default:
      return true;
  }
}
const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u064B-\u065F\u0640]/g, '')
    .replace(/ى/g, 'ي')
    .replace(/[٠-٩]/g, (n) => String(n.charCodeAt(0) - 1632))
    .trim();
export function filterTasks(
  tasks: Row[],
  filters: Filters,
  today: string,
  describe: (r: Row) => string,
  time = cairoTime(),
) {
  const { status, priority, query, client, project, period } = filters;
  const text = normalize(query);
  return tasks.filter(
    (r) =>
      r.kind === 'task' &&
      (!status || (status === 'unfinished' ? r.data.status !== 'مكتملة' : r.data.status === status)) &&
      (!priority || r.data.priority === priority) &&
      (!project || (project === 'none' ? !r.data.projectId : r.data.projectId === project)) &&
      (!client || (client === 'none' ? !r.clientId : r.clientId === client)) &&
      matchesPeriod(r, period, today, time) &&
      (!text || normalize(r.data.title + ' ' + describe(r)).includes(text)),
  );
}
export function groupByDay(rows: Row[]) {
  const result = new Map<string, Row[]>();
  for (const r of rows) {
    const k = r.data.due || '';
    if (!result.has(k)) result.set(k, []);
    result.get(k)!.push(r);
  }
  return result;
}
