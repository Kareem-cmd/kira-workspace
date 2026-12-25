import { useState, useRef } from 'react';
import {
  Plus,
  ChevronDown,
  ArrowUpLeft,
  UserRoundPlus,
  SlidersHorizontal,
  Search,
  X,
  CheckCheck,
} from 'lucide-react';
import { day, type Row } from '@/lib/model';
import { taskStages, compareTasks } from '@/lib/tasks';
import { blankFilters, periods, type Filters } from '@/lib/dashboard';
import { TaskSurface, LayoutPicker, type TaskProps } from './task-board';
import type { LayoutControl } from './use-layout';
import './my-tasks.css';

export type TaskScope = {
  filters: Filters;
  changeFilters: (f: Filters) => void;
  rows: Row[];
  own: Row[];
  projects: Row[];
  clients: Row[];
  owner: string;
  reveal: (assigned: boolean) => void;
};
type Props = TaskScope & {
  actions: Omit<TaskProps, 'list'>;
  control: LayoutControl;
  all: () => void;
  create: (title: string) => Promise<void>;
  more: (title: string, onSaved: (assigned?: boolean) => void) => void;
};
const count = (n: number) => n.toLocaleString('ar-EG');
export function MyTasks({
  filters,
  changeFilters,
  rows,
  own,
  projects,
  clients,
  owner,
  reveal,
  control,
  actions,
  all,
  create,
  more,
}: Props) {
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [adding, compose] = useState(false);
  const [expanded, expand] = useState(false);
  const [limit, setLimit] = useState(6);
  const field = useRef<HTMLInputElement>(null);
  const { busy, admin } = actions;
  const list = [...rows].sort(compareTasks);
  const byList = control.value.layout === 'list';
  const choices: { key: keyof Filters; label: string; values: [string, string][] }[] = [
    {
      key: 'status',
      label: 'الحالة',
      values: [
        ['', 'كل الحالات'],
        ['unfinished', 'غير مكتملة'],
        ...taskStages.map((s): [string, string] => [s, s]),
      ],
    },
    { key: 'period', label: 'موعد التسليم', values: Object.entries(periods) },
    {
      key: 'priority',
      label: 'الأولوية',
      values: [
        ['', 'كل الأولويات'],
        ['عاجلة', 'عاجلة'],
        ['عادية', 'عادية'],
      ],
    },
    {
      key: 'client',
      label: 'العميل',
      values: [
        ['', 'كل العملاء'],
        ['none', 'بدون عميل'],
        ...clients.map((r): [string, string] => [r.id, r.data.name]),
      ],
    },
    {
      key: 'project',
      label: 'المشروع',
      values: [
        ['', 'كل المشروعات'],
        ['none', 'بدون مشروع'],
        ...projects.map((r): [string, string] => [r.id, r.data.title]),
      ],
    },
  ];
  const active = choices.filter((x) => filters[x.key]);
  function change(patch: Partial<Filters>) {
    setLimit(6);
    changeFilters({ ...filters, ...patch });
  }
  function clear() {
    changeFilters(blankFilters);
    setLimit(6);
  }
  function revealTask(assigned = false) {
    reveal(assigned);
    setTitle('');
    setError('');
    compose(false);
    setLimit(6);
  }
  async function submit() {
    if (busy || saving || !title.trim()) return;
    setSaving(true);
    setError('');
    try {
      await create(title.trim());
      revealTask(false);
      setLimit(
        Math.max(
          6,
          1 + own.filter((r) => r.data.status !== 'مكتملة' && r.data.due && r.data.due <= day()).length,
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
    <section id="dashboard-tasks" aria-label="مساحة المهام" className="dash-tasks my-tasks">
      <div className="task-title">
        <h2>
          المهام <span aria-live="polite">{count(list.length)}</span>
        </h2>
        <LayoutPicker control={control} />
        <div className="task-actions">
          {!adding && (
            <button className="quick-task" onClick={() => compose(true)}>
              <Plus size={16} />
              مهمة سريعة
            </button>
          )}
          <button
            className="secondary"
            disabled={busy || saving}
            onClick={() => more(title.trim(), revealTask)}
          >
            <UserRoundPlus size={16} />
            {admin ? 'إسناد مهمة' : 'مهمة بتفاصيل'}
          </button>
        </div>
      </div>
      <div className="task-tools">
        <label className="task-search">
          <Search size={16} />
          <input
            type="search"
            value={filters.query}
            onChange={(e) => change({ query: e.target.value })}
            aria-label="بحث في المهام"
            placeholder="ابحث عن مهمة…"
          />
        </label>
        <button aria-expanded={expanded} onClick={() => expand(!expanded)}>
          <SlidersHorizontal size={15} />
          تصفية {active.length ? count(active.length) : ''}
        </button>
        {active.map(({ key, values, label }) => (
          <button
            className="filter-tag"
            key={key}
            aria-label={'إلغاء فلتر ' + label}
            onClick={() => change({ [key]: '' })}
          >
            {values.find(([v]) => filters[key] === v)?.[1] || label} <X size={13} />
          </button>
        ))}
        {!!(active.length || filters.query) && (
          <button className="clear-tasks" onClick={clear}>
            مسح الفلاتر
          </button>
        )}
        <button className="all-tasks" onClick={all}>
          صفحة المهام <ArrowUpLeft size={15} />
        </button>
      </div>
      {expanded && (
        <div className="task-options">
          {choices.map(({ key, label, values }) => (
            <label key={key}>
              {label}
              <select
                aria-label={'تصفية المهام حسب ' + label}
                value={filters[key]}
                onChange={(e) => change({ [key]: e.target.value })}
              >
                {values.map(([v, t]) => (
                  <option key={v} value={v}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      )}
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

      {list.length > 0 ? (
        <>
          <TaskSurface
            {...actions}
            layout={control.value.layout}
            list={byList ? list.slice(0, limit) : list}
            key={JSON.stringify([
              owner,
              filters.query,
              filters.period,
              filters.status,
              filters.client,
              filters.project,
              filters.priority,
            ])}
            compact={byList}
          />
          {byList && list.length > 6 && (
            <button className="slab-link" onClick={() => setLimit(limit < list.length ? limit + 12 : 6)}>
              {limit < list.length ? 'عرض المزيد (' + count(list.length - limit) + ')' : 'عرض أقل'}
              <ChevronDown size={15} />
            </button>
          )}
        </>
      ) : (
        <div className="panel task-none">
          {active.length || filters.query ? (
            <>
              <Search size={22} />
              مفيش مهام مطابقة للفلاتر.
              <button className="text-button" onClick={clear}>
                عرض كل المهام
              </button>
            </>
          ) : (
            <>
              <CheckCheck size={23} /> مفيش مهام هنا حاليًا. تقدر تضيف مهمة سريعة.
            </>
          )}
        </div>
      )}
    </section>
  );
}
