import { t as trUI, direction as flowDir, locale as uiLocale } from '@/lib/locale';
import {Avatar} from './profile';
import { useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, UsersRound } from 'lucide-react';
import { layouts, monthDays, groupByDay, type Layout } from '@/lib/dashboard';
import type { LayoutControl } from './use-layout';
import {
  Check,
  MessageSquareText,
  Timer,
  Send,
  CalendarClock,
  ListChecks,
  Paperclip,
  MailCheck,
  MailWarning,
  Clock3,
  Columns3,
  List,
  GripVertical,
  Flag,
  ChevronDown,
} from 'lucide-react';
import { day, type Row } from '@/lib/model';
import { TimeLabel } from './work-log';
import {
  needsApproval,
  availableStates,
  taskStages,
  compareTasks,
  overdue,
  cairoTime,
  deadline,
} from '@/lib/tasks';

export type TaskProps = {
  list: Row[];
  admin: boolean;
  canEdit: (r: Row) => boolean;
  open: (r: Row) => void;
  ownerName: (email: string) => string;
  clientName: (id: string) => string;
  change: (r: Row, status: string) => void;
  busy: boolean;
  board?: boolean;
  stage?: string;
  compact?: boolean;
};
function MailStatus({ mail }: { mail: Row['mail'] }) {
  if (!mail) return null;
  const Icon = mail === 'sent' ? MailCheck : mail === 'failed' ? MailWarning : Clock3;
  return (
    <span className={'k-receipt ' + mail}>
      <Icon size={13} />
      {
        {
          sent: 'قبِل خادم البريد الإشعار',
          failed: 'تعذّر الإرسال',
          retry: 'بانتظار تأكيد الإرسال',
          pending: 'بانتظار الإرسال',
        }[mail]
      }
    </span>
  );
}
export function TaskRows({
  list,
  admin,
  canEdit,
  open,
  ownerName,
  clientName,
  change,
  busy,
  board = false,
  stage,
  compact = false,
}: TaskProps) {
  const [drag, setDrag] = useState(''),
    [over, highlight] = useState('');
  const today = day(),
    now = cairoTime();
  function canDrop(r: Row, s: string) {
    return (
      canEdit(r) &&
      !busy &&
      r.data.status !== s &&
      availableStates(admin, needsApproval(r), r.data.status).some((t) => t === s) &&
      !(!admin && needsApproval(r) && r.data.status === 'مكتملة')
    );
  }
  const sorted = [...list].sort(compareTasks);
  function item(r: Row) {
    const allowed = canEdit(r) && !busy,
      done = r.data.status === 'مكتملة',
      late = overdue(r, today, now),
      urgent = r.data.priority === 'عاجلة';
    const moderated = needsApproval(r) && !admin;
    const steps = Array.isArray(r.data.steps) ? r.data.steps : [];
    const count = steps.filter((s: any) => s?.done === true).length;
    return (
      <article
        key={r.id}
        className={'k-item' + (drag === r.id ? ' dragging' : '')}
        data-state={taskStages.indexOf(r.data.status)}
        draggable={board && allowed && !stage && !(moderated && done)}
        onDragStart={(e) => {
          if (!board || !allowed) {
            e.preventDefault();
            return;
          }
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', r.id);
          setDrag(r.id);
        }}
        onDragEnd={() => {
          setDrag('');
          highlight('');
        }}
      >
        <div className="k-item-body">
          <button
            className="k-tick"
            role="checkbox"
            aria-checked={done}
            aria-label={
              (moderated
                ? trUI('تسليم للمراجعة ')
                : done
                  ? trUI('إعادة فتح ')
                  : r.data.status === 'قيد المراجعة'
                    ? trUI('اعتماد ')
                    : trUI('إتمام ')) + r.data.title
            }
            disabled={!allowed || (moderated && (done || r.data.status === 'قيد المراجعة'))}
            onClick={() => change(r, moderated ? 'قيد المراجعة' : done ? 'مفتوحة' : 'مكتملة')}
          >
            {moderated && !done ? (
              <Send size={13} className="op-send" />
            ) : (
              <Check size={14} strokeWidth={3} />
            )}
          </button>
          <button className="k-open" onClick={() => open(r)}>
            <strong>{r.data.title}</strong>
            <span className="k-meta">
              {urgent && !done && (
                <span className="late">
                  <Flag size={12} />
                  {trUI("عاجلة")}
                </span>
              )}
              <span>
                <Avatar email={r.owner} name={ownerName(r.owner)} size={19}/>
                {ownerName(r.owner)}
              </span>
              {r.clientId && <span>{clientName(r.clientId)}</span>}
              {!compact && !!steps.length && (
                <span>
                  <ListChecks size={14} />
                  <bdi>
                    {count} / {steps.length}
                  </bdi>
                </span>
              )}
              {!compact && !!r.fileCount && (
                <span>
                  <Paperclip size={12} />
                  {r.fileCount}
                </span>
              )}
              {!compact && !!r.comments && (
                <span>
                  <MessageSquareText size={13} />
                  {r.comments}
                </span>
              )}
              {!!(r.started || (!compact && r.seconds)) && (
                <span>
                  <Timer size={14} />
                  <TimeLabel row={r} />
                </span>
              )}
              {(!compact || r.mail !== 'sent') && <MailStatus mail={r.mail} />}
            </span>
          </button>
          {board && allowed && !stage && !(moderated && done) && (
            <GripVertical size={16} className="k-grip" />
          )}
        </div>
        {!!steps.length && board && (
          <div className="k-track">
            <i style={{ width: (100 * count) / steps.length + '%' }} />
          </div>
        )}
        <div className="k-item-end">
          <span className={'k-due' + (late ? ' late' : '')} title={trUI("بتوقيت القاهرة")}>
            <CalendarClock size={14} />
            {late ? trUI('متأخرة · ') : ''}
            {deadline(r,today).split(' · ').map(trUI).join(' · ')}
          </span>
          <label className="k-state">
            <span>{trUI(r.data.status)}</span>
            {allowed && !(moderated && done) && (
              <>
                <ChevronDown size={13} />
                <select
                  aria-label={trUI('حالة ') + r.data.title}
                  value={r.data.status}
                  onChange={(e) => change(r, e.target.value)}
                >
                  {availableStates(admin, needsApproval(r), r.data.status).map((s) => (
                    <option key={s} value={s}>{trUI(s)}</option>
                  ))}
                </select>
              </>
            )}
          </label>
        </div>
      </article>
    );
  }
  if (!board)
    return (
      <div className={'k-list' + (compact ? ' compact' : '')}>
        {sorted.length ? sorted.map(item) : <p className="k-empty">{trUI("مفيش مهام للعرض هنا.")}</p>}
      </div>
    );
  return (
    <div className={'k-board op-board' + (stage ? ' op-filtered' : '')}>
      {taskStages.map((s, i) => {
        if (stage && stage !== s) return null;
        const group = sorted.filter((r) => r.data.status === s);
        const moving = drag ? sorted.find((r) => r.id === drag) : undefined;
        return (
          <section
            aria-label={trUI(s)}
            key={s}
            className={'k-column' + (over === s ? ' over' : '')}
            data-state={i}
            onDragOver={(e) => {
              if (moving && canDrop(moving, s)) {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                highlight(s);
              }
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) highlight('');
            }}
            onDrop={(e) => {
              e.preventDefault();
              const r = sorted.find((t) => t.id === drag);
              if (r && canDrop(r, s)) change(r, s);
              setDrag('');
              highlight('');
            }}
          >
            <h3>
              {trUI(s)}
              <b>{group.length}</b>
            </h3>
            {group.map(item)}
            {!group.length && (
              <p className="k-empty">
                {moving && canDrop(moving, s) ? trUI('أفلت المهمة هنا') : trUI('لا توجد مهام')}
              </p>
            )}
          </section>
        );
      })}
    </div>
  );
}

const viewNames = { list: 'قائمة', board: 'كانبان', month: 'تقويم', groups: 'حسب المسؤول' };
const icons = { list: List, board: Columns3, month: CalendarDays, groups: UsersRound };
export function LayoutPicker({ control }: { control: LayoutControl }) {
  return (
    <div className="layout-picker" role="group" aria-label={trUI("طريقة عرض المهام")}>
      {layouts.map((value) => {
        const Icon = icons[value];
        return (
          <button
            key={value}
            type="button"
            aria-pressed={control.value.layout === value}
            onClick={() => {
              if (value !== control.value.layout) control.update({ layout: value });
            }}
          >
            <Icon size={16} />
            {trUI(viewNames[value])}
          </button>
        );
      })}
    </div>
  );
}
const fmt = (n: number) => n.toLocaleString(uiLocale());
const toDate = (date: string) => new Date(date + 'T12:00Z');
function monthLabel(month: string) {
  return toDate(month + '-01').toLocaleDateString(uiLocale(), {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
function TaskMonth(props: TaskProps) {
  const today = day(),
    days = groupByDay([...props.list].sort(compareTasks));
  const first = Array.from(days.keys()).filter(Boolean).sort();
  const anchor = first.find((d) => d >= today) || first[first.length - 1] || today;
  const [cursor, go] = useState(anchor);
  const month = cursor.slice(0, 7),
    cells = monthDays(month);
  const [undated, setUndated] = useState(!first.length && days.has(''));
  const pick = (date: string) => {
    go(date);
    setUndated(false);
  };
  const count = first.filter((d) => d.startsWith(month)).reduce((n, d) => n + days.get(d)!.length, 0);
  const selected = undated ? '' : cursor;
  const page = (delta: number) => {
    const d = toDate(month + '-01');
    d.setUTCMonth(d.getUTCMonth() + delta);
    const key = d.toISOString().slice(0, 7);
    pick(first.find((date) => date.startsWith(key)) || key + '-01');
  };
  return (
    <div className="task-month">
      <div className="month-top">
        <button aria-label={trUI("الشهر السابق")} onClick={() => page(-1)}>
          <ChevronRight size={18} />
        </button>
        <strong>{monthLabel(month)}</strong>
        <button aria-label={trUI("الشهر التالي")} onClick={() => page(1)}>
          <ChevronLeft size={18} />
        </button>
        <button onClick={() => pick(today)}>{trUI("اليوم")}</button>
        {days.has('') && (
          <button aria-pressed={undated} onClick={() => setUndated(!undated)}>
            {trUI("بدون موعد (")}{fmt(days.get('')!.length)})
          </button>
        )}
        <small>{fmt(count)} {trUI("في الشهر")}</small>
      </div>
      <div className="month-grid">
        {['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'].map((label) => (
          <span key={label}>{flowDir()==='ltr'?trUI(label).slice(0,3):label}</span>
        ))}
        {cells.map((d) => {
          const list = days.get(d) || [];
          return (
            <button
              key={d}
              data-faint={!d.startsWith(month)}
              aria-current={d === today ? 'date' : undefined}
              aria-pressed={selected === d}
              aria-label={d + trUI(' · عدد المهام ') + fmt(list.length)}
              onClick={() => pick(d)}
            >
              <span>{fmt(Number(d.slice(-2)))}</span>
              {list.length > 0 && (
                <>
                  <b>{fmt(list.length)}</b>
                  <small title={list[0].data.title}>{list[0].data.title}</small>
                </>
              )}
            </button>
          );
        })}
      </div>
      <div className="chosen-day">
        <strong>
          {undated
            ? trUI('بدون موعد')
            : toDate(cursor).toLocaleDateString(uiLocale(), {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
                timeZone: 'UTC',
              })}
        </strong>
        {!!first.length && !days.has(selected) && (
          <button onClick={() => pick(first.find((d) => d >= cursor) || first[first.length - 1])}>
            {trUI("اذهب ليوم فيه مهام")} <ChevronLeft size={15} />
          </button>
        )}
      </div>
      <TaskRows {...props} list={days.get(selected) || []} />
    </div>
  );
}
function ByOwner(props: TaskProps) {
  const groups = new Map<string, Row[]>();
  for (const r of [...props.list].sort(compareTasks)) {
    if (!groups.has(r.owner)) groups.set(r.owner, []);
    groups.get(r.owner)!.push(r);
  }
  return (
    <div className="owner-groups">
      {Array.from(groups, ([owner, list]) => {
        const done = list.filter((r) => r.data.status === 'مكتملة').length;
        return (
          <details key={owner} open>
            <summary>
              <ChevronDown size={16} />
              <strong>{props.ownerName(owner) || trUI('بدون مسؤول')}</strong>
              <progress max={list.length} value={done} aria-label={trUI("المهام المكتملة")} />
              <span>
                {trUI("اكتمل")} {fmt(done)} {trUI("من")} {fmt(list.length)}
              </span>
            </summary>
            <TaskRows {...props} list={list} />
          </details>
        );
      })}
    </div>
  );
}
export function TaskSurface({ layout, ...props }: TaskProps & { layout: Layout }) {
  if (!props.list.length) return <p className="k-empty">{trUI("لا توجد مهام مطابقة.")}</p>;
  if (layout === 'month') return <TaskMonth {...props} />;
  if (layout === 'groups') return <ByOwner {...props} />;
  return <TaskRows {...props} board={layout === 'board'} />;
}
export function TasksView({ control, ...props }: TaskProps & { control: LayoutControl }) {
  return (
    <div className="k-views">
      <div className="k-switch">
        <h2>
          {trUI("عدد المهام")} <small>{fmt(props.list.length)}</small>
        </h2>
        <LayoutPicker control={control} />
      </div>
      <TaskSurface {...props} layout={control.value.layout} />
    </div>
  );
}
