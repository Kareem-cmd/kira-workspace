import { useState, useRef, type ReactNode } from 'react';
import { compareTasks, overdue, taskStages } from '@/lib/tasks';
import {
  Plus,
  ChevronDown,
  ArrowUpLeft,
  UserRoundPlus,
  SlidersHorizontal,
  CheckCheck,
} from 'lucide-react';
import { day, type Row } from '@/lib/model';
import './my-tasks.css';

type Props = {
  rows: Row[];
  teamRows?: Row[];
  team: boolean;
  chooseTeam: (show: boolean) => void;
  all: () => void;
  renderList: (rows: Row[]) => ReactNode;
  create: (title: string) => Promise<void>;
  more: (title: string, onSaved: (assigned?: boolean) => void) => void;
  busy: boolean;
};

function initialCount() {
  return window.matchMedia('(max-width: 620px)').matches ? 2 : 3;
}

export function MyTasks({
  rows,
  teamRows,
  team,
  chooseTeam,
  all,
  renderList,
  create,
  more,
  busy,
}: Props) {
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [stage, chooseStage] = useState('');
  const [pageSize] = useState(initialCount);
  const [limit, setLimit] = useState(pageSize);
  const field = useRef<HTMLInputElement>(null);
  const [adding, compose] = useState(false);
  const current = team && teamRows ? teamRows : rows;
  const pending = current.filter((r) => r.data.status !== 'مكتملة').sort(compareTasks);
  const done = current.filter((r) => r.data.status === 'مكتملة').sort(compareTasks);
  const today = day();
  const late = pending.filter((r) => overdue(r, today)).length;
  const list = !stage
    ? pending
    : stage === 'متأخرة'
      ? pending.filter((r) => overdue(r, today))
      : current.filter((r) => r.data.status === stage).sort(compareTasks);
  const count = (n: number) => n.toLocaleString('ar-EG');
  function revealTask(assigned = false) {
    chooseTeam(assigned && !!teamRows);
    setTitle('');
    setError('');
    compose(false);
    chooseStage('');
    setLimit(pageSize);
  }
  async function submit() {
    if (busy || saving || !title.trim()) return;
    setSaving(true);
    setError('');
    try {
      await create(title.trim());
      setTitle('');
      compose(false);
      chooseStage('');
      chooseTeam(false);
      const due = day();
      // Keep the newest ordinary task visible even with an overdue backlog.
      setLimit(
        Math.max(
          pageSize,
          1 + rows.filter((r) => r.data.status !== 'مكتملة' && r.data.due && r.data.due <= due).length,
        ),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذّر الحفظ. راجع اتصالك.');
    } finally {
      setSaving(false);
      field.current?.focus();
    }
  }
  return (
    <section className="panel slab my-tasks" aria-label={team && teamRows ? 'مهام الفريق' : 'مهامي'}>
      <div className="my-head">
        {teamRows ? (
          <div className="my-scope" role="group" aria-label="اختيار المهام">
            {['مهامي', 'مهام الفريق'].map((s, i) => (
              <button
                key={s}
                aria-pressed={team === !!i}
                onClick={() => {
                  chooseTeam(!!i);
                  chooseStage('');
                  setLimit(pageSize);
                }}
              >
                {s}
              </button>
            ))}
          </div>
        ) : (
          <h2>مهامي</h2>
        )}
        <label className="my-filter">
          <SlidersHorizontal size={14} />
          {stage || 'غير مكتملة'}
          <span>{count(list.length)}</span>
          <ChevronDown size={14} />
          <select
            aria-label={team && teamRows ? 'حالة مهام الفريق' : 'حالة مهامي'}
            value={stage}
            onChange={(e) => {
              chooseStage(e.target.value);
              setLimit(pageSize);
            }}
          >
            {['', ...taskStages, 'متأخرة'].map((s) => (
              <option key={s} value={s}>
                {s || 'غير مكتملة'} ·{' '}
                {count(
                  !s
                    ? pending.length
                    : s === 'متأخرة'
                      ? late
                      : current.filter((r) => r.data.status === s).length,
                )}
              </option>
            ))}
          </select>
        </label>
      </div>
      {adding && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <input
            ref={field}
            autoFocus
            onKeyDown={(e) => {
              if (e.key === 'Escape' && !saving) compose(false);
            }}
            aria-label="عنوان مهمة اليوم"
            placeholder="أضف لنفسك مهمة سريعة لليوم…"
            maxLength={250}
            required
            value={title}
            readOnly={saving}
            onChange={(e) => {
              setTitle(e.target.value);
              setError('');
            }}
          />
          <button className="primary" disabled={busy || saving || !title.trim()} type="submit">
            <Plus size={17} />
            {saving ? 'حفظ…' : 'إضافة'}
          </button>
          <button
            className="secondary"
            type="button"
            disabled={busy || saving}
            onClick={() => compose(false)}
          >
            إلغاء
          </button>
        </form>
      )}
      {error && (
        <p role="alert" className="late">
          {error}
        </p>
      )}
      {!list.length && (
        <p className="k-empty">
          {!stage && <CheckCheck size={22} />}
          {stage
            ? 'مفيش مهام بالحالة دي.'
            : done.length
              ? 'كل المهام اتعملت. شغل ممتاز!'
              : 'مفيش مهام معلّقة. أضف مهمة أو افتح اللوحة.'}
        </p>
      )}
      {list.length > 0 && renderList(list.slice(0, limit))}
      {list.length > pageSize && (
        <button
          className="slab-link"
          onClick={() => setLimit(limit < list.length ? limit + 8 : pageSize)}
        >
          {limit < list.length ? 'عرض المزيد (' + count(list.length - limit) + ')' : 'عرض أقل'}{' '}
          <ChevronDown
            size={16}
            style={{ transform: limit >= list.length ? 'rotate(180deg)' : undefined }}
          />
        </button>
      )}
      <div className="my-foot">
        {!adding && (
          <button className="quick-task" onClick={() => compose(true)}>
            <Plus size={17} />
            مهمة سريعة
          </button>
        )}
        <button disabled={busy || saving} onClick={() => more(title.trim(), revealTask)}>
          <UserRoundPlus size={16} />
          {teamRows ? 'إسناد مهمة' : 'مهمة بتفاصيل'}
        </button>
        <button className="k-board-link" onClick={all}>
          لوحة المهام
          <ArrowUpLeft size={15} />
        </button>
      </div>
    </section>
  );
}
