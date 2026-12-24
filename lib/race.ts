import type { Row, Member } from './model';

export type Goal = { team: string; target: number };
export type Rules = { task: number; deal: number; goals: Record<string, Goal> };
export type Totals = { email: string; tasks: number; deals: number; points?: number };
export type SharedScores = { month: string; totals: Required<Totals>[] };
export function sharedScores(
  report: SharedScores | null | undefined,
  members: Member[],
): SharedScores | null {
  if (!report || !/^\d{4}-(0[1-9]|1[0-2])$/.test(report.month) || !Array.isArray(report.totals))
    return null;
  const expected = new Set(members.filter((m) => m.active).map((m) => m.email));
  for (const item of report.totals) {
    if (
      !item ||
      !expected.delete(item.email) ||
      ![item.tasks, item.deals, item.points].every((n) => Number.isSafeInteger(n) && n >= 0)
    )
      return null;
  }
  return expected.size ? null : report;
}
export type Result = {
  id: string;
  name: string;
  team: string;
  target: number;
  points: number;
  tasks: number;
  deals: number;
  rank: number;
  count: number;
  percent: number;
};
const cairo = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Cairo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
export function stamp(row: Row) {
  if (row.kind === 'deal') return row.data.stage === 'مكتسبة' ? row.data.closedAt || '' : '';
  if (row.kind !== 'task' || row.data.status !== 'مكتملة') return '';
  if (row.data.completedOn) return String(row.data.completedOn);
  const d = new Date(row.updatedAt);
  return Number.isFinite(d.getTime()) ? cairo.format(d) : '';
}
export function withCompletion(data: Row['data'], previous: Row | undefined, today: string) {
  if (data.status !== 'مكتملة') return { ...data, completedOn: '' };
  return { ...data, completedOn: (previous && stamp(previous)) || today };
}
// Keep addresses out of the studio settings payload. The key is only a preference identifier.
export function memberKey(member: Member) {
  let a = 2166136261,
    b = 5381;
  for (const ch of member.email.toLowerCase()) {
    a = Math.imul(a ^ ch.charCodeAt(0), 16777619);
    b = Math.imul(b, 33) ^ ch.charCodeAt(0);
  }
  return 'm' + (a >>> 0).toString(36) + '-' + (b >>> 0).toString(36);
}
function number(v: unknown, fallback: number, max = 100000) {
  return typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= max ? v : fallback;
}
export function rulesFor(raw: any, people: Member[]): Rules {
  const goals: Record<string, Goal> = {};
  const teams = ['البرق', 'الشُّعلة'];
  [...people]
    .sort((a, b) => a.email.localeCompare(b.email, 'en'))
    .forEach((m, i) => {
      const id = memberKey(m),
        g = raw?.goals?.[id];
      goals[id] = {
        team: typeof g?.team === 'string' && g.team.trim() ? g.team.trim().slice(0, 32) : teams[i % 2],
        target: number(g?.target, 100),
      };
    });
  return { task: number(raw?.task, 10, 1000), deal: number(raw?.deal, 50, 1000), goals };
}
export function aggregate(rows: Row[], people: Member[], month: string): Totals[] {
  const index = new Map(people.map((m) => [m.email, { email: m.email, tasks: 0, deals: 0 }]));
  const counted = new Set<string>();
  for (const r of rows) {
    const s = index.get(r.owner);
    if (!s || counted.has(r.id) || !stamp(r).startsWith(month + '-')) continue;
    counted.add(r.id);
    if (r.kind === 'task') s.tasks++;
    else if (r.kind === 'deal') s.deals++;
  }
  return [...index.values()];
}
export function teamKey(name: string) {
  return name.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ');
}
export function standings(totals: Totals[], members: Member[], rules: Rules) {
  const active = members.filter((m) => m.active);
  const byId = new Map(totals.map((s) => [s.email, s]));
  const people: Result[] = active.map((m) => {
    const s = byId.get(m.email),
      id = memberKey(m);
    const { target, team } = rules.goals[id];
    const tasks = s?.tasks || 0,
      deals = s?.deals || 0;
    const points = s?.points ?? tasks * rules.task + deals * rules.deal;
    return {
      name: m.name,
      id,
      team,
      target,
      points,
      tasks,
      deals,
      count: 1,
      rank: 0,
      percent: Math.floor((100 * points) / target),
    };
  });
  const teams = new Map<string, Result>();
  for (const p of people) {
    const key = teamKey(p.team);
    const t = teams.get(key) || {
      id: key,
      name: p.team,
      team: p.team,
      target: 0,
      points: 0,
      tasks: 0,
      deals: 0,
      count: 0,
      rank: 0,
      percent: 0,
    };
    t.points += p.points;
    t.tasks += p.tasks;
    t.deals += p.deals;
    t.count++;
    t.target += p.target;
    t.percent = Math.floor((100 * t.points) / t.target);
    teams.set(key, t);
  }
  function rank(list: Result[], compare: (a: Result, b: Result) => number) {
    list.sort((a, b) => compare(a, b) || a.name.localeCompare(b.name, 'ar') || a.id.localeCompare(b.id));
    list.forEach((p, i) => (p.rank = i && compare(p, list[i - 1]) === 0 ? list[i - 1].rank : i + 1));
    return list;
  }
  return {
    people: rank(people, (a, b) => b.points - a.points),
    teams: rank([...teams.values()], (a, b) => b.points * a.target - a.points * b.target),
  };
}
export function reached(now: Result[], prev: Result[]) {
  return now.filter((s) => {
    const old = prev.find((p) => p.id === s.id);
    return old && old.target === s.target && old.points < old.target && s.points >= s.target;
  });
}
