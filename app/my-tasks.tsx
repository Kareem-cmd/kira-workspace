import { useState, useRef, type ReactNode } from 'react';
import { compareTasks, overdue } from '@/lib/tasks';
import { ListChecks, Plus, ChevronDown, ArrowUpLeft, UserRoundPlus } from 'lucide-react';
import { day, type Row } from '@/lib/model';
import './my-tasks.css';

type Props = {
  rows: Row[];
  teamRows?: Row[];
  all: () => void;
  renderList: (rows: Row[]) => ReactNode;
  create: (title: string) => Promise<void>;
  more: (title: string, onSaved: (assigned?: boolean) => void) => void;
  busy: boolean;
};

export function MyTasks({ rows, teamRows, all, renderList, create, more, busy }: Props) {
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [completed, showCompleted] = useState(false);
  const [limit, setLimit] = useState(4);
  const field = useRef<HTMLInputElement>(null);
  const [team, chooseTeam] = useState(false);
  const current = team && teamRows ? teamRows : rows;
  const pending = current.filter((r) => r.data.status !== 'مكتملة').sort(compareTasks);
  const done = current.filter((r) => r.data.status === 'مكتملة').sort(compareTasks);
  const today = day();
  const late = pending.filter((r) => overdue(r, today)).length;
  const list = completed ? done : pending;
  const count = (n: number) => n.toLocaleString('ar-EG');
  function revealTask(assigned = false) {
    chooseTeam(assigned && !!teamRows);
    setTitle('');
    setError('');
    showCompleted(false);
    setLimit(4);
  }
  async function submit() {
    if (busy || saving || !title.trim()) return;
    setSaving(true);
    setError('');
    try {
      await create(title.trim());
      setTitle('');
      showCompleted(false);
      chooseTeam(false);
      const due = day();
      // Keep the newest ordinary task visible even with an overdue backlog.
      setLimit(Math.max(4, 1 + pending.filter((r) => r.data.due && r.data.due <= due).length));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذّر الحفظ. راجع اتصالك.');
    } finally {
      setSaving(false);
      field.current?.focus();
    }
  }
  return (
    <section className="panel slab my-tasks" aria-label="مهامي">
      <div className="slab-title">
        <h2>
          <ListChecks size={20} aria-hidden />
          {team ? 'مهام الفريق' : 'مهامي'}
        </h2>
        {teamRows && (
          <div className="segment" role="group" aria-label="اختيار المهام">
            {['مهامي', 'الفريق'].map((s, i) => (
              <button
                key={s}
                aria-pressed={team === !!i}
                onClick={() => {
                  chooseTeam(!!i);
                  showCompleted(false);
                  setLimit(4);
                }}
              >
                {s}
              </button>
            ))}
          </div>
        )}
        <button className="k-board-link" onClick={all}>
          لوحة المهام <ArrowUpLeft size={15} />
        </button>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <input
          ref={field}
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
          onClick={() => more(title.trim(), revealTask)}
        >
          {teamRows ? (
            <>
              <UserRoundPlus size={16} />
              إسناد مهمة
            </>
          ) : (
            'مهمة بتفاصيل'
          )}
        </button>
      </form>
      {error && (
        <p role="alert" className="late">
          {error}
        </p>
      )}
      <div className="k-tabs" role="group" aria-label="حالة مهامي">
        {[pending, done].map((group, i) => (
          <button
            key={i}
            aria-pressed={completed === !!i}
            onClick={() => {
              showCompleted(!!i);
              setLimit(4);
            }}
          >
            {i ? 'مكتملة' : 'غير مكتملة'} <b>{count(group.length)}</b>
          </button>
        ))}
        {!completed && late > 0 && <span className="late">{count(late)} متأخرة</span>}
      </div>
      {!list.length && (
        <p className="k-empty">
          {completed
            ? 'لسه مفيش مهام مكتملة.'
            : done.length
              ? 'كل المهام اتعملت. شغل ممتاز!'
              : 'مفيش مهام معلّقة. أضف مهمة أو افتح اللوحة.'}
        </p>
      )}
      {list.length > 0 && renderList(list.slice(0, limit))}
      {list.length > limit && (
        <button className="slab-link" onClick={() => setLimit(limit + 8)}>
          عرض المزيد ({count(list.length - limit)}) <ChevronDown size={16} />
        </button>
      )}
    </section>
  );
}
