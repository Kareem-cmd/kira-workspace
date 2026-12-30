import { t as trUI, direction as flowDir, locale as uiLocale } from '@/lib/locale';
import {Brief,type Start} from './studio-overview';
import {CommercialInsights} from './commercial-insights';
import {Avatar} from './profile';
import {Journey} from './journey';
import {previewMode} from '@/lib/supabase';
import { themes, readTheme } from '@/lib/theme';
import { overdue, cairoTime } from '@/lib/tasks';
import { Count } from './effects';
import { Focus } from './focus';
import { DashboardOptions, Leaders, WorkChart } from './dashboard-panels';
import { blankFilters, filterTasks, panels } from '@/lib/dashboard';
import type { Result } from '@/lib/race';
import type { TaskScope } from './my-tasks';
import type { LayoutControl } from './use-layout';
import { Sections } from './sections';
import type { Meeting } from '@/lib/operations';
import { useEffect, useState, useId } from 'react';
import { type Row, type Activity, type Member, roles, day, stages, type Kind } from '@/lib/model';
import {
  Trophy,
  ArrowUpLeft,
  Users,
  Layers,
  BriefcaseBusiness,
  ReceiptText,
  Search,
  ClipboardCheck,
  ChevronLeft,
  Clock3,
  CalendarDays,
  Palette,
  Plus,
  Video,
  FileText,
  Activity as Pulse,
} from 'lucide-react';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
export function ThemePicker({ theme, setTheme }: { theme: string; setTheme: (theme: string) => void }) {
  return (
    <label className="display-theme">
      <Palette size={18} />
      <span>{trUI("ثيم الموقع")}</span>
      <select aria-label={trUI("ثيم الموقع")} value={theme} onChange={(e) => setTheme(e.target.value)}>
        {Object.entries(themes).map(([key, title]) => (
          <option key={key} value={key}>
            {trUI(title)}
          </option>
        ))}
      </select>
    </label>
  );
}
export function useThemeChoice() {
  const [theme, setTheme] = useState(()=>{
    const theme=previewMode && new URLSearchParams(location.search).get('theme');
    return theme==='graphite'?'carbon':theme==='cloud'?'mist':theme==='glass'||theme==='glass-night'?theme:
      previewMode&&!theme?'glass':readTheme();
  });
  useEffect(() => {
    document.documentElement.dataset.kiraTheme = theme;
    try {
      if(!previewMode) localStorage.setItem('kira-theme-glass-v1', theme);
    } catch {}
    return () => {
      delete document.documentElement.dataset.kiraTheme;
    };
  }, [theme]);
  return { theme, setTheme };
}
export type Presence = string[] | null;
export function Status({ member, online }: { member: Member; online: Presence }) {
  const here = member.active && online?.includes(member.email);
  return (
    <span className="status">
      <i className={'online-dot ' + (here ? 'here' : '')} />
      {!member.active ? trUI('موقوف') : !online ? trUI('الحالة غير متاحة') : here ? trUI('متصل الآن') : trUI('غير متصل')}
    </span>
  );
}
export function Team({
  members,
  online,
  go,
  tour,
}: {
  members: Member[];
  online: Presence;
  go: () => void;
  tour: boolean;
}) {
  const team = members
    .filter((m) => m.active)
    .sort((a, b) => Number(!!online?.includes(b.email)) - Number(!!online?.includes(a.email)));
  return (
    <section className="panel slab">
      <div className="slab-title">
        <h2>{tour ? trUI('فريق تجريبي') : trUI('الفريق الآن')}</h2>
        <button onClick={go}>
          {trUI("كل الفريق")} <ChevronLeft size={15} />
        </button>
      </div>
      <div className="team-list">
        {team.slice(0, 5).map((m) => (
          <button key={m.email} onClick={go}>
            <Avatar email={m.email} name={m.name}/>
            <span>
              <b>{m.name}</b>
              <small>{trUI(roles[m.role])}</small>
            </span>
            <Status member={m} online={online} />
          </button>
        ))}
      </div>
      {!online && <p className="fine">{trUI("الحضور غير متاح حاليًا.")}</p>}
    </section>
  );
}
export const labels: Partial<Record<Kind, string>> = {
  client: 'عميل',
  deal: 'فرصة',
  project: 'مشروع',
  task: 'مهمة',
  document: 'مستند',
  note: 'تواصل',
};
export const normalize = (raw: string) =>
  raw
    .toLowerCase()
    .trim()
    .normalize('NFKD')
    .replace(/[\u064B-\u065F\u0640]/g, '')
    .replace(/ى/g, 'ي')
    .replace(/[٠-٩]/g, (n) => String(n.charCodeAt(0) - 1632));
export function matches(r: Row, q: string, name: string) {
  const { title, number, email, phone, contact, industry, stage, nextAction } = r.data;
  const v = normalize(q);
  return (
    !v ||
    normalize(
      [title, r.data.name, email, phone, contact, industry, number, name, stage, nextAction, r.data.source, trUI(r.data.status), trUI(stage), trUI(r.data.source)].join(' '),
    ).includes(v) ||
    (/^[\d+\s-]{4,}$/.test(v) &&
      !!phone &&
      normalize(phone).replace(/\D/g, '').includes(v.replace(/\D/g, '')))
  );
}
type Open = (r: Row) => void;
type Name = (id: string) => string;
type Drill = (title: string, items: Row[]) => void;
export function Finder({
  close,
  rows,
  name,
  open,
  add,
  allow,
}: {
  close: () => void;
  rows: Row[];
  name: Name;
  open: Open;
  add: (k: Kind) => void;
  allow: (k: Kind) => boolean;
}) {
  const [q, set] = useState(''),
    [limit, more] = useState(12);
  const list = rows.filter((r) => labels[r.kind] && matches(r, q, name(r.clientId)));
  return (
    <Dialog open onOpenChange={(v) => !v && close()}>
      <DialogContent className="finder" dir={flowDir()}>
        <DialogTitle>{trUI("بحث في مساحة العمل")}</DialogTitle>
        <DialogDescription className="sr-only">{trUI("ابحث عن سجل أو أنشئ سجلًا جديدًا")}</DialogDescription>
        <div className="search">
          <Search size={18} />
          <input
            autoFocus
            placeholder={trUI("اسم، رقم تليفون، مستند، مشروع…")}
            aria-label={trUI("بحث شامل")}
            value={q}
            onChange={(e) => {
              set(e.target.value);
              more(12);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && list.length) {
                close();
                open(list[0]);
              }
            }}
          />
        </div>
        {!q && (
          <div className="instant">
            {(Object.keys(labels) as Kind[]).filter(allow).map((k) => (
              <button
                key={k}
                onClick={() => {
                  close();
                  add(k);
                }}
              >
                <Plus size={14} />
                {trUI(labels[k])}
              </button>
            ))}
          </div>
        )}
        <span className="fine">{q ? list.length + trUI(' نتيجة') : trUI('أحدث السجلات')}</span>
        <div className="found">
          {list.slice(0, limit).map((r) => (
            <button
              key={r.id}
              onClick={() => {
                close();
                open(r);
              }}
            >
              <span>{trUI(labels[r.kind])}</span>
              <b>
                {r.data.name || r.data.title}
                <small>
                  {r.kind === 'client'
                    ? r.data.industry
                    : r.kind === 'task' && !r.clientId
                      ? trUI('مهمة عادية')
                      : name(r.clientId)}{' '}
                  {r.data.number}
                </small>
              </b>
              <ArrowUpLeft size={16} />
            </button>
          ))}
          {!list.length && <p>{trUI("لا توجد نتائج مطابقة.")}</p>}
          {list.length > limit && <button onClick={() => more((n) => n + 30)}>{trUI("عرض المزيد")}</button>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
function Timeline({
  activities,
  name,
  showClient,
  brief = false,
  personal = false,
}: {
  brief?: boolean;
  personal?: boolean;
  activities: Activity[];
  name: Name;
  showClient: (s: string) => void;
}) {
  const fill = useId(),
    [offset, setOffset] = useState(0);
  const dt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const dates = activities.map((a) => dt.format(new Date(a.createdAt)));
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(day() + 'T12:00Z');
    d.setUTCDate(d.getUTCDate() + i - 6);
    const date = dt.format(d);
    return {
      day: d.toLocaleDateString(uiLocale(), { weekday: 'short', timeZone: 'Africa/Cairo' }),
      events: activities.filter((_, i) => dates[i] === date),
    };
  });
  const max = Math.max(2, ...days.map((d) => d.events.length)),
    current = days[6 - offset];
  const points = days.map(({ events }, i) => [20 + i * 90, 125 - (105 * events.length) / max]);
  const curve = points
    .map(([x, y], i) =>
      i
        ? 'C ' + (x - 45) + ' ' + points[i - 1][1] + ' ' + (x - 45) + ' ' + y + ' ' + x + ' ' + y
        : 'M ' + x + ' ' + y,
    )
    .join(' ');
  const [expanded, expand] = useState(false);
  const lastEvent = activities.find((a) => a.clientId && name(a.clientId) !== '—');
  const noWeek = days.every((d) => !d.events.length);
  return (
    <section className={'panel slab tempo' + (brief ? ' brief-plot' : '')}>
      <div className="slab-title">
        <h2>{personal ? trUI('نشاط المسؤول') : trUI('نشاط الفريق')}</h2>
        <span className="fine">
          {trUI("أيام النشاط")} <b dir="ltr">{days.filter((d) => d.events.length).length} / 7</b>
        </span>
      </div>
      <div className="tempo-n">
        <strong>
          <Count value={current.events.length} />
        </strong>{' '}
        {trUI("حركة")} {offset === 0 ? trUI('اليوم') : trUI('يوم ') + current.day}
        <Pulse size={19} />
        <span className="week-total">
          {trUI("آخر ٧ أيام ·")} {days.reduce((n, d) => n + d.events.length, 0)} {trUI("حركة")}
        </span>
      </div>
      <div className="plot" dir="ltr">
        <svg viewBox="0 0 580 140" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id={fill} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="currentColor" stopOpacity=".32" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[20, 55, 90, 125].map((y) => (
            <path
              key={y}
              d={'M 0 ' + y + 'H580'}
              stroke="currentColor"
              strokeDasharray="4 4"
              opacity=".22"
            />
          ))}
          <path d={curve + ' L560 140 L20 140 Z'} fill={'url(#' + fill + ')'} />
          <path
            className="trace"
            pathLength={1}
            d={curve}
            stroke="currentColor"
            strokeWidth={3}
            fill="none"
          />
        </svg>
        {points.map(([x, y], i) => (
          <button
            style={{ left: x / 5.8 + '%', top: y / 1.4 + '%' }}
            aria-pressed={6 - i === offset}
            key={i}
            aria-label={days[i].day + ' · ' + days[i].events.length}
            onClick={() => {
              setOffset(6 - i);
              expand(false);
            }}
          >
            <i />
          </button>
        ))}
      </div>
      <div className="axis" dir="ltr">
        {days.map(({ day }, i) => (
          <button
            key={i}
            aria-pressed={6 - i === offset}
            onClick={() => {
              setOffset(6 - i);
              expand(false);
            }}
          >
            {day}
          </button>
        ))}
      </div>
      {(!brief || expanded) && (
        <div className="events">
          {!current.events.length ? (
            noWeek && lastEvent ? (
              <button onClick={() => showClient(lastEvent.clientId)}>
                <i />
                {trUI("آخر نشاط ·")} {name(lastEvent.clientId)}
                <time>{dt.format(new Date(lastEvent.createdAt))}</time>
              </button>
            ) : (
              <p className="fine">{trUI("لا توجد حركات مسجلة في هذا اليوم.")}</p>
            )
          ) : (
            current.events.slice(0, expanded ? undefined : 2).map((a) => (
              <button
                key={a.id}
                disabled={!a.clientId || name(a.clientId) === '—'}
                onClick={() => showClient(a.clientId)}
              >
                <i />
                {trUI(a.message)}
                {a.clientId ? ' · ' + name(a.clientId) : ''}
                <time>
                  {new Date(a.createdAt).toLocaleTimeString(uiLocale(), {
                    hour: 'numeric',
                    minute: '2-digit',
                    timeZone: 'Africa/Cairo',
                  })}
                </time>
              </button>
            ))
          )}
          {!brief && current.events.length > 2 && (
            <button className="more" onClick={() => expand(!expanded)}>
              {expanded ? trUI('عرض أقل') : trUI('عرض باقي الحركات')}
            </button>
          )}
        </div>
      )}
      {brief && (
        <button className="event-toggle" aria-expanded={expanded} onClick={() => expand(!expanded)}>
          {expanded ? trUI('إخفاء التفاصيل') : trUI('تفاصيل اليوم المحدد')} <ChevronLeft size={14} />
        </button>
      )}
      {activities.length >= 500 && <p className="fine">{trUI("المصدر أحدث ٥٠٠ حركة متاحة لحسابك.")}</p>}
    </section>
  );
}
export function Overview({
  start,
  rows,
  activities,
  members,
  me,
  online,
  name,
  open,
  go,
  drill,
  due,
  balance,
  showClient,
  tour,
  meetings,
  meeting,
  myTasks,
  leaderboard,
  control,
  wide,
  setWide,
  leaders,
}: {
  start: Start;
  rows: Row[];
  activities: Activity[];
  members: Member[];
  me: Member;
  online: Presence;
  name: Name;
  open: Open;
  go: (n: number, f?: string) => void;
  drill: Drill;
  due: Row[];
  balance: (r: Row) => number;
  showClient: (s: string) => void;
  tour: boolean;
  meetings: Meeting[];
  meeting: (id: string) => void;
  myTasks: (scope: TaskScope) => React.ReactNode;
  control: LayoutControl;
  wide: boolean;
  setWide: (v: boolean) => void;
  leaders?: Result[];
  leaderboard: React.ReactNode;
}) {
  const prefs = control.value;
  const [section, setSection] = useState(()=>{
    const view=previewMode && new URLSearchParams(location.search).get('view');
    return view==='journey'?4:view==='reports'?2:prefs.home;
  });
  const [ownerChoice, selectOwner] = useState('');
  const [filters, changeFilters] = useState(blankFilters);
  const owner = me.role === 'admin' && members.some((m) => m.email === ownerChoice) ? ownerChoice : '';
  const taskOwner = me.role === 'admin' ? owner : me.email;
  const today = day();
  const of = (k: Kind) => rows.filter((r) => r.kind === k && (!owner || r.owner === owner));
  const projects = rows.filter((r) => r.kind === 'project');
  const own = rows.filter((r) => r.kind === 'task' && r.owner === me.email);
  const scope = taskOwner ? rows.filter((r) => r.kind === 'task' && r.owner === taskOwner) : of('task');
  const names = new Map(members.map((m) => [m.email, m.name]));
  const projectNames = new Map(projects.map((r) => [r.id, r.data.title]));
  const describe = (r: Row) =>
    [name(r.clientId), names.get(r.owner), projectNames.get(r.data.projectId)].join(' ');
  const chartTasks = filterTasks(scope, { ...filters, status: '' }, today, describe);
  const filtered = filters.status
    ? filterTasks(chartTasks, { ...blankFilters, status: filters.status }, today, describe)
    : chartTasks;
  const activity = owner
    ? activities.filter((a) => a.actor?.toLowerCase() === owner.toLowerCase())
    : activities;
  const choose = (n: number) => {
    setSection(n);
    expand(false);
  };
  const select = (next: string) => {
    selectOwner(next);
    changeFilters(blankFilters);
    expand(false);
  };
  const combined = section === 0;
  const daily = section === 1;
  const visibleTasks = combined || daily;
  const clients = of('client').filter((r) => r.data.status !== 'مؤرشف'),
    deals = of('deal'),
    opened = deals.filter((r) => !['مكتسبة', 'مفقودة'].includes(r.data.stage)),
    active = of('project').filter((r) => r.data.status !== 'مكتمل'),
    tasks = (combined ? chartTasks : of('task')).filter((r) => r.data.status !== 'مكتملة'),
    unpaid = of('document').filter(
      (r) => r.data.docKind === 'invoice' && r.data.status === 'صادر' && balance(r) > 0,
    );
  const now = cairoTime();
  const late = (r: Row) =>
    r.kind === 'task' ? overdue(r, today, now) : r.data.due && r.data.due < today;
  const cards = [
    {
      title: 'العملاء',
      list: clients,
      icon: Users,
      part: clients.filter((r) => r.data.status === 'نشط').length,
      detail: 'نشط',
    },
    {
      title: 'فرص مفتوحة',
      list: opened,
      icon: Layers,
      part: opened.filter((r) => r.data.stage === 'تفاوض').length,
      detail: 'في التفاوض',
    },
    {
      title: 'مشاريع جارية',
      list: active,
      icon: BriefcaseBusiness,
      part: active.filter((r) => r.data.status === 'بانتظار العميل').length,
      detail: 'بانتظار العميل',
    },
    {
      title: 'مهام غير مكتملة',
      list: tasks,
      icon: ClipboardCheck,
      part: tasks.filter(late).length,
      detail: 'متأخرة',
    },
    {
      title: 'فواتير مستحقة',
      list: unpaid,
      icon: ReceiptText,
      part: unpaid.filter(late).length,
      detail: 'متأخرة',
    },
  ].filter((_, i) => me.role !== 'delivery' || (i !== 1 && i !== 4));
  const byStage = stages.map((stage) => deals.filter((r) => r.data.stage === stage)),
    won = byStage[6].length,
    closed = won + byStage[7].length;
  const icons: Partial<Record<Kind, typeof Clock3>> = {
    project: BriefcaseBusiness,
    deal: Layers,
    document: FileText,
  };
  const agenda = [
    ...due
      .filter((r) => r.kind !== 'task' && (!taskOwner || r.owner === taskOwner))
      .map((r) => ({
        id: r.id,
        date: r.data.due as string,
        time: '',
        type: labels[r.kind],
        icon: icons[r.kind] || Clock3,
        title:
          (r.kind === 'deal' && r.data.nextAction) || r.data.title || r.data.number || name(r.clientId),
        run: () => open(r),
      })),
    ...meetings
      .filter((m) => m.date.slice(0, 10) >= today && (!taskOwner || m.guests.includes(taskOwner)))
      .map((m) => ({
        id: m.id,
        date: m.date.slice(0, 10),
        time: m.date.slice(11),
        type: 'اجتماع',
        icon: Video,
        title: m.title,
        run: () => meeting(m.id),
      })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  const people = members.filter((m) => m.active && online?.includes(m.email));
  const [more, expand] = useState(false);

  const totals = (
    <section className="report-totals" aria-label={trUI("مؤشرات العمل")}>
      {cards.map(({ title, list, part, detail, icon: Icon }) => (
        <button type="button" key={title} onClick={() => drill(trUI(title), list)}>
          <span>
            <Icon size={16} />
            {trUI(title)}
          </span>
          <strong>
            <Count value={list.length} arabic />
          </strong>
          <small>
            {part.toLocaleString(uiLocale())} {trUI(detail)}
          </small>
        </button>
      ))}
    </section>
  );
  const dates = (
    <section className="agenda-lite" aria-label={trUI("المواعيد والتسليمات")}>
      <div className="slab-title">
        <h2>{trUI("المواعيد والتسليمات")}</h2>
        <button onClick={() => go(9)}>
          {trUI("التقويم")}
          <ArrowUpLeft size={15} />
        </button>
      </div>
      {agenda.slice(0, more ? undefined : 3).map(({ id, date, time, type, icon: Icon, title, run }) => (
        <button className="next-appointment" key={id} onClick={run}>
          <Icon size={17} />
          <span>
            <b dir="auto">{title}</b>
            <small>
              {trUI(type)} {time && '· ' + time}
            </small>
          </span>
          <time className={date < today ? 'late' : ''}>
            {date < today ? trUI('متأخر · ') : ''}
            {date === today ? trUI('اليوم') : date.slice(5).split('-').reverse().join('/')}
          </time>
        </button>
      ))}
      {!agenda.length && (
        <button className="free-agenda" onClick={() => go(9)}>
          <CalendarDays size={21} />
          {trUI("مفيش مواعيد أو تسليمات معلّقة")}
        </button>
      )}
      {agenda.length > 3 && (
        <button className="more-dates" onClick={() => expand(!more)}>
          {more ? trUI('عرض أقل') : trUI('كل المواعيد (') + agenda.length.toLocaleString(uiLocale()) + ')'}
        </button>
      )}
    </section>
  );
  const summary=<Brief rows={rows} me={me} members={members} activity={activity} scope={scope} owner={owner} name={name} open={open} drill={drill} start={start} metrics={prefs.metrics} visuals={prefs.visuals}/>;
  return (
    <>
      <div className="overview-nav">
        <Sections label={trUI("أقسام النظرة العامة")} items={[...panels]} value={section} onChange={choose} />
        <DashboardOptions
          showScope={section !== 3 && section!==4}
          owner={owner}
          select={select}
          me={me}
          members={members}
          tour={tour}
          control={control}
          choose={choose}
          wide={wide}
          setWide={setWide}
        />
      </div>
      <div className="unified" hidden={!visibleTasks}>
        {combined && !prefs.workFirst && summary}
        {daily && (
          <><WorkChart tasks={chartTasks} filters={filters} filter={changeFilters} drill={drill}/><div className="daily-pair">
            <Focus
              rows={scope}
              team={!taskOwner}
              person={owner && owner !== me.email ? names.get(owner) : undefined}
              all={() => go(8)}
              drill={drill}
            />
            {dates}
          </div></>
        )}
        {myTasks({
          filters,
          changeFilters,
          rows: filtered,
          own,
          owner,
          projects,
          clients: rows.filter((r) => r.kind === 'client'),
          reveal: (assigned) => select(assigned ? '' : me.email),
        })}
        {combined && prefs.workFirst && summary}
        {combined && (prefs.agenda || prefs.race) && (
          <div className="dash-bottom">
            {prefs.agenda && dates}
            {prefs.race && (
              <Leaders
                list={leaders}
                show={() => {
                  choose(3);
                  window.scrollTo({ top: 0 });
                }}
              />
            )}
          </div>
        )}
      </div>
      {section === 2 && (
        <>
          {totals}
          {me.role!=='delivery'&&<CommercialInsights clients={clients} deals={deals} invoices={unpaid} balance={balance} drill={drill} showFinance={me.role!=='sales'}/>}
          <div className="overview report-grid">
            <Timeline
              key={owner}
              personal={!!owner}
              activities={activity}
              name={name}
              showClient={showClient}
            />
            {me.role !== 'delivery' && (
              <section className="panel slab">
                <div className="slab-title">
                  <h2>{trUI("مراحل المبيعات")}</h2>
                  <button onClick={() => go(2)}>
                    {trUI("اللوحة")} <ChevronLeft size={15} />
                  </button>
                </div>
                <div className="stage-grid">
                  {byStage.map((list, i) => (
                    <button key={i} onClick={() => (owner ? drill(trUI(stages[i]), list) : go(2, stages[i]))}>
                      <span>{trUI(stages[i])}</span>
                      <i>
                        <b
                          style={{
                            width: (deals.length ? (list.length * 100) / deals.length : 0) + '%',
                          }}
                        />
                      </i>
                      <strong>
                        <Count value={list.length} />
                      </strong>
                    </button>
                  ))}
                </div>
                {won > 0 && (
                  <button className="won-focus" onClick={() => drill(trUI('الفرص المكتسبة'), byStage[6])}>
                    <Trophy size={17} />
                    <span>{trUI("فرص كسبناها")}</span>
                    <strong>
                      <Count value={won} />
                    </strong>
                    <ChevronLeft size={15} />
                  </button>
                )}
                <p className="fine">
                  {closed
                    ? trUI('كسبنا ') +
                      won +
                      trUI(' من ') +
                      closed +
                      trUI(' فرص مغلقة · ') +
                      Math.round((won / closed) * 100) +
                      trUI('٪')
                    : trUI('لا توجد فرص مغلقة لحساب نسبة الفوز.')}
                </p>
              </section>
            )}

            {me.role === 'delivery' && (
              <Team online={online} go={() => go(5)} members={members} tour={tour} />
            )}
          </div>
        </>
      )}
      {section === 4 && <Journey rows={rows} members={members} open={open} financial={me.role!=='delivery'}/>}
      {section === 3 && leaderboard}
      <button className="live-line dash-presence" onClick={() => go(5)} title={trUI("عرض الفريق")}>
        <span className={'online-dot ' + (people.length ? 'here' : '')} />
        {online ? people.length.toLocaleString(uiLocale()) + trUI(' متصل الآن') : trUI('حالة الفريق')}
        <ChevronLeft size={15} />
      </button>
    </>
  );
}
