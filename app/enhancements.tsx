import { Count } from './effects';
import { Focus } from './focus';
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
  Check,
  FileText,
  Activity as Pulse,
} from 'lucide-react';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
const themes = { ruby: 'ياقوت', classic: 'لؤلؤي', night: 'منتصف الليل', sand: 'رملي', forest: 'زمرّد' };
export function ThemePicker() {
  const [theme, setTheme] = useState(() => {
    try {
      const v = localStorage.getItem('kira-theme');
      return v && Object.hasOwn(themes, v) ? v : 'ruby';
    } catch {
      return 'ruby';
    }
  });
  useEffect(() => {
    document.documentElement.dataset.kiraTheme = theme;
    try {
      localStorage.setItem('kira-theme', theme);
    } catch {}
    return () => {
      delete document.documentElement.dataset.kiraTheme;
    };
  }, [theme]);
  return (
    <label className="theme-swatch">
      <Palette size={18} />
      <select aria-label="ثيم الموقع" value={theme} onChange={(e) => setTheme(e.target.value)}>
        {Object.entries(themes).map(([key, title]) => (
          <option key={key} value={key}>
            {title}
          </option>
        ))}
      </select>
    </label>
  );
}
export type Presence = string[] | null;
export function Status({ member, online }: { member: Member; online: Presence }) {
  const here = member.active && online?.includes(member.email);
  return (
    <span className="status">
      <i className={'online-dot ' + (here ? 'here' : '')} />
      {!member.active ? 'موقوف' : !online ? 'الحالة غير متاحة' : here ? 'متصل الآن' : 'غير متصل'}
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
        <h2>{tour ? 'فريق تجريبي' : 'الفريق الآن'}</h2>
        <button onClick={go}>
          كل الفريق <ChevronLeft size={15} />
        </button>
      </div>
      <div className="team-list">
        {team.slice(0, 5).map((m) => (
          <button key={m.email} onClick={go}>
            <span className="face">{m.name.slice(0, 1)}</span>
            <span>
              <b>{m.name}</b>
              <small>{roles[m.role]}</small>
            </span>
            <Status member={m} online={online} />
          </button>
        ))}
      </div>
      {!online && <p className="fine">الحضور غير متاح حاليًا.</p>}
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
      [title, r.data.name, email, phone, contact, industry, number, name, stage, nextAction].join(' '),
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
      <DialogContent className="finder" dir="rtl">
        <DialogTitle>بحث في مساحة العمل</DialogTitle>
        <DialogDescription className="sr-only">ابحث عن سجل أو أنشئ سجلًا جديدًا</DialogDescription>
        <div className="search">
          <Search size={18} />
          <input
            autoFocus
            placeholder="اسم، رقم تليفون، مستند، مشروع…"
            aria-label="بحث شامل"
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
                {labels[k]}
              </button>
            ))}
          </div>
        )}
        <span className="fine">{q ? list.length + ' نتيجة' : 'أحدث السجلات'}</span>
        <div className="found">
          {list.slice(0, limit).map((r) => (
            <button
              key={r.id}
              onClick={() => {
                close();
                open(r);
              }}
            >
              <span>{labels[r.kind]}</span>
              <b>
                {r.data.name || r.data.title}
                <small>
                  {r.kind === 'client'
                    ? r.data.industry
                    : r.kind === 'task' && !r.clientId
                      ? 'مهمة عادية'
                      : name(r.clientId)}{' '}
                  {r.data.number}
                </small>
              </b>
              <ArrowUpLeft size={16} />
            </button>
          ))}
          {!list.length && <p>لا توجد نتائج مطابقة.</p>}
          {list.length > limit && <button onClick={() => more((n) => n + 30)}>عرض المزيد</button>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
function Timeline({
  activities,
  name,
  showClient,
}: {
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
      day: d.toLocaleDateString('ar-EG', { weekday: 'short', timeZone: 'Africa/Cairo' }),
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
    <section className="panel slab tempo">
      <div className="slab-title">
        <h2>نشاط الفريق</h2>
        <span className="fine">
          أيام النشاط <b dir="ltr">{days.filter((d) => d.events.length).length} / 7</b>
        </span>
      </div>
      <div className="tempo-n">
        <strong>
          <Count value={current.events.length} />
        </strong>{' '}
        حركة {offset === 0 ? 'اليوم' : 'يوم ' + current.day}
        <Pulse size={19} />
        <span className="week-total">
          آخر ٧ أيام · {days.reduce((n, d) => n + d.events.length, 0)} حركة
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
      <div className="events">
        {!current.events.length ? (
          noWeek && lastEvent ? (
            <button onClick={() => showClient(lastEvent.clientId)}>
              <i />
              آخر نشاط · {name(lastEvent.clientId)}
              <time>{dt.format(new Date(lastEvent.createdAt))}</time>
            </button>
          ) : (
            <p className="fine">لا توجد حركات مسجلة في هذا اليوم.</p>
          )
        ) : (
          current.events.slice(0, expanded ? undefined : 2).map((a) => (
            <button
              key={a.id}
              disabled={!a.clientId || name(a.clientId) === '—'}
              onClick={() => showClient(a.clientId)}
            >
              <i />
              {a.message}
              {a.clientId ? ' · ' + name(a.clientId) : ''}
              <time>
                {new Date(a.createdAt).toLocaleTimeString('ar-EG', {
                  hour: 'numeric',
                  minute: '2-digit',
                  timeZone: 'Africa/Cairo',
                })}
              </time>
            </button>
          ))
        )}
        {current.events.length > 2 && (
          <button className="more" onClick={() => expand(!expanded)}>
            {expanded ? 'عرض أقل' : 'عرض باقي الحركات'}
          </button>
        )}
      </div>
      {activities.length >= 500 && <p className="fine">المصدر أحدث ٥٠٠ حركة متاحة لحسابك.</p>}
    </section>
  );
}
export function Overview({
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
  toggle,
  addTask,
  myTasks,
  leaderboard,
  busy,
}: {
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
  toggle: (r: Row) => void;
  addTask: () => void;
  myTasks: React.ReactNode;
  leaderboard: React.ReactNode;
  busy: boolean;
}) {
  const [mine, setMine] = useState(false);
  const today = day(),
    of = (k: Kind) => rows.filter((r) => r.kind === k);
  const clients = of('client').filter((r) => r.data.status !== 'مؤرشف'),
    deals = of('deal'),
    opened = deals.filter((r) => !['مكتسبة', 'مفقودة'].includes(r.data.stage)),
    active = of('project').filter((r) => r.data.status !== 'مكتمل'),
    tasks = of('task').filter((r) => r.data.status !== 'مكتملة'),
    unpaid = of('document').filter(
      (r) => r.data.docKind === 'invoice' && r.data.status === 'صادر' && balance(r) > 0,
    );
  const late = (r: Row) => r.data.due && r.data.due < today;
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
      title: 'متابعات مفتوحة',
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
  const agenda = due.filter((r) => !mine || r.owner === me.email);
  const byStage = stages.map((stage) => deals.filter((r) => r.data.stage === stage)),
    won = byStage[6].length,
    closed = won + byStage[7].length;
  const icons: Partial<Record<Kind, typeof Clock3>> = {
    project: BriefcaseBusiness,
    deal: Layers,
    document: FileText,
  };
  return (
    <>
      <Focus
        rows={rows}
        me={me}
        due={due}
        open={open}
        drill={drill}
        go={go}
        name={name}
        mine={mine}
        addTask={addTask}
        busy={busy}
        toggle={toggle}
      />
      {myTasks}
      <div className="scorecards" style={{ '--count': cards.length } as React.CSSProperties}>
        {cards.map(({ title, list, part, detail, icon: Icon }, i) => (
          <button
            className="panel score"
            style={{ animationDelay: i * 45 + 'ms' } as React.CSSProperties}
            key={title}
            onClick={() => drill(title, list)}
          >
            <span>
              <Icon size={18} />
              {title}
              <ArrowUpLeft size={15} />
            </span>
            <strong key={list.length}>
              <Count value={list.length} />
            </strong>
            <small>
              {part} {detail}
            </small>
            <svg className="share" viewBox="0 0 50 50" aria-hidden="true">
              <circle cx="25" cy="25" r="19" opacity=".15" />
              <circle
                key={part + '/' + list.length}
                cx="25"
                cy="25"
                r="19"
                transform="rotate(-90 25 25)"
                pathLength="100"
                strokeDasharray="100"
                strokeDashoffset={list.length ? 100 - (part * 100) / list.length : 100}
              />
            </svg>
          </button>
        ))}
      </div>
      {leaderboard}
      <div className="overview">
        <section className="panel slab agenda">
          <div className="slab-title">
            <h2>جدول العمل</h2>
            <div className="segment">
              {['الفريق', 'مهامي'].map((v, i) => (
                <button key={v} aria-pressed={mine === !!i} onClick={() => setMine(!!i)}>
                  {v}
                </button>
              ))}
            </div>
          </div>
          <div className="agenda-list">
            {agenda.slice(0, 5).map((r) => {
              const Icon = icons[r.kind] || Clock3;
              const task =
                r.kind === 'task' &&
                (r.clientId
                  ? me.role !== 'finance' && (me.role !== 'sales' || r.owner === me.email)
                  : me.role === 'admin' || r.owner === me.email);
              return (
                <div className="agenda-row" key={r.id}>
                  {task ? (
                    <button
                      aria-label={'إتمام ' + r.data.title}
                      className="tick"
                      disabled={busy}
                      onClick={() => toggle(r)}
                    >
                      <Check size={14} />
                    </button>
                  ) : (
                    <Icon size={18} />
                  )}
                  <button onClick={() => open(r)}>
                    <b>{(r.kind === 'deal' && r.data.nextAction) || r.data.title}</b>
                    <small>
                      {r.kind === 'task' && !r.clientId
                        ? 'مهمة عادية · ' + (members.find((m) => m.email === r.owner)?.name || r.owner)
                        : labels[r.kind] + ' · ' + name(r.clientId)}
                    </small>
                  </button>
                  <time className={late(r) ? 'over' : r.data.due === today ? 'today' : ''}>
                    {late(r) ? 'متأخر · ' : ''}
                    {r.data.due === today ? 'اليوم' : r.data.due.slice(5).split('-').reverse().join('/')}
                  </time>
                </div>
              );
            })}
            {!agenda.length && (
              <div className="calm">
                <CalendarDays />
                <b>مفيش مواعيد معلّقة</b>
                <button onClick={() => go(8)}>فتح المتابعات</button>
              </div>
            )}
          </div>
          <button className="slab-link" onClick={() => drill(mine ? 'مواعيدي' : 'كل المواعيد', agenda)}>
            كل المواعيد ({agenda.length}) <ChevronLeft size={15} />
          </button>
        </section>
        <Timeline activities={activities} name={name} showClient={showClient} />
        {me.role !== 'delivery' && (
          <section className="panel slab">
            <div className="slab-title">
              <h2>مراحل المبيعات</h2>
              <button onClick={() => go(2)}>
                اللوحة <ChevronLeft size={15} />
              </button>
            </div>
            <div className="stage-grid">
              {byStage.map((list, i) => (
                <button key={i} onClick={() => go(2, stages[i])}>
                  <span>{stages[i]}</span>
                  <i>
                    <b
                      style={{ width: (deals.length ? (list.length * 100) / deals.length : 0) + '%' }}
                    />
                  </i>
                  <strong>
                    <Count value={list.length} />
                  </strong>
                </button>
              ))}
            </div>
            {won > 0 && (
              <button className="won-focus" onClick={() => drill('الفرص المكتسبة', byStage[6])}>
                <Trophy size={17} />
                <span>فرص كسبناها</span>
                <strong>
                  <Count value={won} />
                </strong>
                <ChevronLeft size={15} />
              </button>
            )}
            <p className="fine">
              {closed
                ? 'كسبنا ' +
                  won +
                  ' من ' +
                  closed +
                  ' فرص مغلقة · ' +
                  Math.round((won / closed) * 100) +
                  '٪'
                : 'لا توجد فرص مغلقة لحساب نسبة الفوز.'}
            </p>
          </section>
        )}
        <Team online={online} go={() => go(5)} members={members} tour={tour} />
      </div>
    </>
  );
}
