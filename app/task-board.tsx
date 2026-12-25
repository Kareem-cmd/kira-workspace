import { useState } from 'react';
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
  UserRound,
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
  deadline,
} from '@/lib/tasks';

type Props = {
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
}: Props) {
  const [drag, setDrag] = useState(''),
    [over, highlight] = useState('');
  const today = day();
  const sorted = [...list].sort(compareTasks);
  function item(r: Row) {
    const allowed = canEdit(r) && !busy,
      done = r.data.status === 'مكتملة',
      late = overdue(r, today),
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
                ? 'تسليم للمراجعة '
                : done
                  ? 'إعادة فتح '
                  : r.data.status === 'قيد المراجعة'
                    ? 'اعتماد '
                    : 'إتمام ') + r.data.title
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
                  عاجلة
                </span>
              )}
              <span>
                <UserRound size={13} />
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
          <span className={'k-due' + (late ? ' late' : '')} title="بتوقيت القاهرة">
            <CalendarClock size={14} />
            {late ? 'متأخرة · ' : ''}
            {deadline(r, today)}
          </span>
          <label className="k-state">
            <span>{r.data.status}</span>
            {allowed && !(moderated && done) && (
              <>
                <ChevronDown size={13} />
                <select
                  aria-label={'حالة ' + r.data.title}
                  value={r.data.status}
                  onChange={(e) => change(r, e.target.value)}
                >
                  {availableStates(admin, needsApproval(r), r.data.status).map((s) => (
                    <option key={s}>{s}</option>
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
        {sorted.length ? sorted.map(item) : <p className="k-empty">مفيش مهام للعرض هنا.</p>}
      </div>
    );
  return (
    <div className={'k-board op-board' + (stage ? ' op-filtered' : '')}>
      {taskStages.map((s, i) => {
        if (stage && stage !== s) return null;
        const group = sorted.filter((r) => r.data.status === s);
        return (
          <section
            aria-label={s}
            key={s}
            className={'k-column' + (over === s ? ' over' : '')}
            data-state={i}
            onDragOver={(e) => {
              if (drag) {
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
              if (r && canEdit(r) && r.data.status !== s && !busy) change(r, s);
              setDrag('');
              highlight('');
            }}
          >
            <h3>
              {s}
              <b>{group.length}</b>
            </h3>
            {group.map(item)}
            {!group.length && <p className="k-empty">{drag ? 'أفلت المهمة هنا' : 'لا توجد مهام'}</p>}
          </section>
        );
      })}
    </div>
  );
}
export function TasksView(props: Props) {
  const [board, setBoard] = useState(() => {
    try {
      return localStorage.getItem('kira-task-view') === 'board';
    } catch {
      return false;
    }
  });
  function view(on: boolean) {
    setBoard(on);
    try {
      localStorage.setItem('kira-task-view', on ? 'board' : 'list');
    } catch {}
  }
  return (
    <div className="k-views">
      <div className="k-switch">
        <h2>
          عدد المهام <small>{props.list.length.toLocaleString('ar-EG')}</small>
        </h2>
        <div className="segment" role="group" aria-label="عرض المهام">
          <button aria-pressed={board} onClick={() => view(true)}>
            <Columns3 size={15} /> لوحة
          </button>
          <button aria-pressed={!board} onClick={() => view(false)}>
            <List size={16} /> قائمة
          </button>
        </div>
      </div>
      <TaskRows {...props} board={board} />
    </div>
  );
}
