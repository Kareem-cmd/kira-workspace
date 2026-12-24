import { Count } from './effects';
import { useEffect, useState, useRef, type CSSProperties } from 'react';
import { ArrowLeft, Check, Flag, Sparkles, Trophy, CalendarDays } from 'lucide-react';
import { focusPlan } from '@/lib/focus';
import { day, canWrite, type Member, type Row } from '@/lib/model';
import { Horizon } from './horizon';

type Props = {
  rows: Row[];
  me: Member;
  due: Row[];
  name: (id: string) => string;
  open: (r: Row) => void;
  drill: (title: string, list: Row[]) => void;
  go: (page: number) => void;
  addTask: () => void;
  mine: boolean;
  busy: boolean;
  toggle: (r: Row) => void;
};
export function Focus({ rows, me, due, name, open, drill, go, addTask, mine, busy, toggle }: Props) {
  const [week, setWeek] = useState(false);
  const today = day();
  const selected = (r: Row) => !mine || r.owner === me.email;
  const { plan, finished, remaining, end } = focusPlan(rows.filter(selected), today, week);
  const ratio = plan.length ? finished / plan.length : 0;
  const pct = remaining ? Math.min(99, Math.round(ratio * 100)) : plan.length ? 100 : 0;
  const isClear = finished > 0 && !remaining;
  const deadline = due.filter((r) => selected(r) && r.kind !== 'task' && r.data.due <= end)[0];
  const first = remaining ? plan[0] : deadline;
  const canFinish =
    first?.kind === 'task' &&
    (first.clientId
      ? canWrite(me.role, 'task') && (me.role !== 'sales' || first.owner === me.email)
      : me.role === 'admin' || first.owner === me.email);
  const [reward, celebrate] = useState(false);
  const last = useRef({
    week,
    mine,
    finished,
    today,
    ids: plan.filter((r) => r.data.status !== 'مكتملة').map((r) => r.id),
  });
  useEffect(() => {
    const before = last.current;
    const hit =
      before.week === week &&
      before.mine === mine &&
      today === before.today &&
      finished > before.finished &&
      plan.some((r) => r.data.status === 'مكتملة' && before.ids.includes(r.id));
    last.current = {
      week,
      mine,
      finished,
      today,
      ids: plan.filter((r) => r.data.status !== 'مكتملة').map((r) => r.id),
    };
    if (hit) celebrate(true);
    if (before.week !== week || before.mine !== mine || before.finished > finished) celebrate(false);
  }, [rows, week, mine, today, finished]);
  useEffect(() => {
    if (!reward) return;
    const timer = setTimeout(() => celebrate(false), 2400);
    return () => clearTimeout(timer);
  }, [reward]);
  const heading = isClear
    ? week
      ? 'خلصنا متابعات الأسبوع!'
      : 'خلصنا متابعات اليوم!'
    : !plan.length
      ? deadline
        ? 'موعدك الجاي مستنيك'
        : 'نخطّط للخطوة الجاية؟'
      : remaining === 1 && finished
        ? 'فاضل خطوة واحدة!'
        : finished
          ? 'عاش، كمّل بنفس الحماس!'
          : 'نبدأ بأول متابعة؟';
  const hasClients = rows.some((r) => r.kind === 'client');
  const create = hasClients && canWrite(me.role, 'task');
  const period = week ? 'الأسبوع' : 'اليوم';
  const title = (mine ? 'متابعاتي' : 'متابعات الفريق') + ' · ' + period + ' والمتأخرات';
  const caption = first
    ? [
        first.data.due < today
          ? 'متأخر'
          : first.data.due === today
            ? 'اليوم'
            : first.data.due.slice(5).split('-').reverse().join('/'),
        first.clientId ? name(first.clientId) : first.owner === me.email ? 'مهمة عادية' : 'مهمة للفريق',
        (first.kind === 'deal' && first.data.nextAction) || first.data.title,
      ]
        .filter(Boolean)
        .join('  ·  ')
    : isClear
      ? 'خد نفس وراجع إنجازك.'
      : create
        ? 'مفيش مهام مستحقة. أضف مهمة أو متابعة لعميل.'
        : hasClients
          ? 'مفيش مواعيد معلّقة. راجع جدول العمل.'
          : 'بداية جديدة مع أول عميل.';
  const view = () => (plan.length ? drill(title, plan) : go(8));
  return (
    <section
      className={'moment' + (isClear ? ' cleared' : '') + (reward ? ' bravo' : '')}
      aria-label="تقدّم المتابعات"
    >
      <Horizon />
      <div className="moment-copy">
        <div className="moment-head">
          <span>
            {isClear ? <Trophy size={16} /> : <Flag size={15} />} {mine ? 'متابعاتي' : 'متابعات الفريق'}
          </span>
          <div className="segment" role="group" aria-label="فترة الهدف">
            {['اليوم', 'الأسبوع'].map((v, i) => (
              <button key={i} aria-pressed={week === !!i} onClick={() => setWeek(!!i)}>
                {v}
              </button>
            ))}
          </div>
        </div>
        <h2 aria-live="polite">{reward && !isClear ? 'عاش! متابعة كمان خلصت' : heading}</h2>
        {first ? (
          <button className="up-next" onClick={() => open(first)} title={caption}>
            {caption}
          </button>
        ) : (
          <p className="up-next">{caption}</p>
        )}
        <div className="moment-acts">
          {canFinish && first ? (
            <button
              className="go-focus"
              key={first.id}
              onClick={() => toggle(first)}
              disabled={busy}
              title={caption}
            >
              <Check size={16} />
              {first.clientId ? 'إتمام المتابعة' : 'إتمام المهمة'}
            </button>
          ) : (
            <button
              className="go-focus"
              onClick={() =>
                first ? open(first) : isClear ? view() : create ? addTask() : go(hasClients ? 8 : 1)
              }
            >
              {first
                ? 'فتح التفاصيل'
                : isClear
                  ? 'راجع الإنجاز'
                  : create
                    ? 'متابعة جديدة'
                    : hasClients
                      ? 'فتح المتابعات'
                      : 'فتح العملاء'}
              <ArrowLeft size={16} />
            </button>
          )}
          {plan.length > 0 && (
            <button className="plan-link" onClick={view} title={title}>
              <span dir="ltr">
                {finished} / {plan.length}
              </span>{' '}
              {week ? 'الأسبوع' : 'اليوم'} والمتأخرات
            </button>
          )}
        </div>
      </div>
      <button
        className="target-sun"
        onClick={view}
        aria-label={title + '، ' + finished + ' من ' + plan.length}
      >
        <svg viewBox="0 0 200 200" aria-hidden="true">
          <circle
            cx="100"
            cy="100"
            r="89"
            fill="none"
            stroke="currentColor"
            strokeOpacity=".65"
            strokeWidth="4"
            strokeDasharray=".65 4.01"
          />
          <circle
            cx="100"
            cy="100"
            r="80"
            fill="none"
            stroke="currentColor"
            strokeOpacity=".25"
            strokeWidth="7"
          />
          <circle
            className="goal-wave"
            cx="100"
            cy="100"
            r="80"
            fill="none"
            stroke="currentColor"
            strokeWidth="7"
            strokeLinecap="round"
            pathLength="100"
            strokeDasharray="100"
            strokeDashoffset={100 - ratio * 100}
            transform="rotate(-90 100 100)"
          />
          <g className="goal-point" style={{ transform: 'rotate(' + ratio * 360 + 'deg)' }}>
            <circle cx="100" cy="20" r="8" fill="currentColor" opacity=".25" />
            <circle cx="100" cy="20" r="4" fill="white" />
          </g>
        </svg>
        <span>
          {plan.length ? (
            <>
              <strong dir="ltr">
                <Count value={pct} />
                <small>%</small>
              </strong>
              <b>{isClear ? 'اكتمل الهدف' : 'نسبة الإنجاز'}</b>
            </>
          ) : (
            <>
              <CalendarDays size={32} />
              <b>جدول المتابعات</b>
            </>
          )}
        </span>
        {reward && (
          <i aria-hidden="true">
            {Array.from({ length: 22 }, (_, i) => (
              <em
                key={i}
                style={
                  {
                    '--a': (360 * i) / 22 + 'deg',
                    '--fly': 98 + ((i * 37) % 59) + 'px',
                  } as CSSProperties
                }
              />
            ))}
          </i>
        )}
      </button>
      <Sparkles className="gleam" size={18} aria-hidden="true" />
    </section>
  );
}
