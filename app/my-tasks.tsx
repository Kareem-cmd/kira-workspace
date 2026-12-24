import { useState, useRef, type ReactNode } from 'react';
import { ListChecks, Plus, ChevronDown } from 'lucide-react';
import { day, type Row } from '@/lib/model';
import './my-tasks.css';

type Props = {
  rows: Row[];
  renderList: (rows: Row[]) => ReactNode;
  create: (title: string) => Promise<void>;
  more: (title: string, onSaved: () => void) => void;
  busy: boolean;
};

export function MyTasks({ rows, renderList, create, more, busy }: Props) {
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [completed, showCompleted] = useState(false);
  const [limit, setLimit] = useState(4);
  const field = useRef<HTMLInputElement>(null);
  const pending = rows
    .filter((r) => r.data.status !== 'مكتملة')
    .sort(
      (a, b) =>
        (a.data.due || '9999').localeCompare(b.data.due || '9999') ||
        Number(b.data.priority === 'عاجلة') - Number(a.data.priority === 'عاجلة') ||
        b.updatedAt.localeCompare(a.updatedAt),
    );
  const done = rows
    .filter((r) => r.data.status === 'مكتملة')
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const list = completed ? done : pending;
  const count = (n: number) => n.toLocaleString('ar-EG');
  function revealTask() {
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
    <section className="panel slab my-tasks" aria-label="مهامي بدون عميل">
      <div className="slab-title">
        <h2>
          <ListChecks size={20} aria-hidden />
          مهامي
        </h2>
        <div className="segment" role="group" aria-label="حالة مهامي">
          {[pending, done].map((group, i) => (
            <button
              key={i}
              aria-pressed={completed === !!i}
              onClick={() => {
                showCompleted(!!i);
                setLimit(4);
              }}
            >
              {i ? 'مكتملة' : 'مفتوحة'} · {count(group.length)}
            </button>
          ))}
        </div>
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
          placeholder="أضف مهمة لليوم بدون عميل…"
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
          مهمة بتفاصيل
        </button>
      </form>
      {error && (
        <p role="alert" className="late">
          {error}
        </p>
      )}
      <p className="task-help">
        {completed && !done.length
          ? 'لسه مفيش مهام مكتملة.'
          : !completed && done.length && !pending.length
            ? 'أنجزت كل مهامك العادية. أحسنت!'
            : 'المهمة العادية بتظهر ليك وللمدير فقط. اضغط على عنوانها لتعديل الموعد والأولوية.'}
      </p>
      {list.length > 0 && renderList(list.slice(0, limit))}
      {list.length > limit && (
        <button className="slab-link" onClick={() => setLimit(limit + 8)}>
          عرض المزيد ({count(list.length - limit)}) <ChevronDown size={16} />
        </button>
      )}
    </section>
  );
}
