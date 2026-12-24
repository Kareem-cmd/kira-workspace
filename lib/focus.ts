import type { Row } from './model';

// Visible tasks due in the period, plus unfinished carry-over and carry-over closed in the period.
const shifted = (date: string, n: number) => {
  const d = new Date(date + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const cairo = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Cairo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
export function focusPlan(rows: Row[], today: string, week = false) {
  const start = week ? shifted(today, -((new Date(today + 'T12:00:00Z').getUTCDay() + 1) % 7)) : today;
  const end = week ? shifted(start, 6) : today;
  const done = (r: Row) => r.data.status === 'مكتملة';
  const urgent = (r: Row) => Number(r.data.priority === 'عاجلة');
  const plan = rows
    .filter((r) => {
      if (r.kind !== 'task' || !r.data.due || r.data.due > end) return false;
      if (!done(r) || r.data.due >= start) return true;
      if (r.data.completedOn) return r.data.completedOn >= start && r.data.completedOn <= today;
      const updated = new Date(r.updatedAt);
      return (
        Number.isFinite(updated.getTime()) &&
        cairo.format(updated) >= start &&
        cairo.format(updated) <= today
      );
    })
    .sort(
      (a, b) =>
        Number(done(a)) - Number(done(b)) ||
        a.data.due.localeCompare(b.data.due) ||
        urgent(b) - urgent(a) ||
        a.id.localeCompare(b.id),
    );
  const finished = plan.filter(done).length;
  return { plan, finished, remaining: plan.length - finished, start, end };
}
