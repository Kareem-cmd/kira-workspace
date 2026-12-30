import { t as trUI, direction as flowDir, locale as uiLocale } from '@/lib/locale';
import { useState } from 'react';
import { ArrowUpLeft, SlidersHorizontal, Maximize2, Minimize2, Trophy, ChevronLeft } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { defaultPrefs, panels, type Preferences, type Filters } from '@/lib/dashboard';
import { taskStages, overdue, cairoTime } from '@/lib/tasks';
import { type Member, type Row, day } from '@/lib/model';
import type { Result } from '@/lib/race';
import type { LayoutControl } from './use-layout';
import { Horizon } from './horizon';
import { Count } from './effects';

const fmt = (n: number) => n.toLocaleString(uiLocale());
const switches = [
  ['metrics', 'أرقام الشركة'],
  ['visuals', 'رسم الأداء والأولويات'],
  ['agenda', 'المواعيد والتسليمات'],
  ['race', 'متصدّرو الشهر'],
  ['workFirst', 'اعرض المهام قبل الأرقام والرسوم'],
] as const;

function Personalize({
  control,
  tour,
  choose,
}: {
  control: LayoutControl;
  tour: boolean;
  choose: (n: number) => void;
}) {
  const [draft, set] = useState<Preferences | null>(null);
  return (
    <>
      <button aria-label={trUI("تخصيص اللوحة")} className="dash-custom" onClick={() => set(control.value)}>
        <SlidersHorizontal size={17} />
        <span>{trUI("تخصيص")}</span>
      </button>
      <Dialog
        open={!!draft}
        onOpenChange={(open) => {
          if (!open) set(null);
        }}
      >
        <DialogContent className="race-dialog fx-dialog dash-dialog" dir={flowDir()}>
          <DialogTitle>{trUI("تخصيص اللوحة")}</DialogTitle>
          <DialogDescription>
            {tour ? trUI('الإعدادات دي للجولة التجريبية بس.') : trUI('طريقة العرض والتخصيص بيتحفظوا لحسابك أنت بس.')}
          </DialogDescription>
          {draft && (
            <>
              <label className="display-theme">
                {trUI("ابدأ من")}
                <select
                  value={draft.home}
                  onChange={(e) => set({ ...draft, home: Number(e.target.value) })}
                >
                  {panels.map((p, i) => (
                    <option value={i} key={p}>
                      {trUI(p)}
                    </option>
                  ))}
                </select>
              </label>
              <h3>{trUI("اللوحة المجمّعة")}</h3>
              {switches.map(([k, title]) => (
                <label key={k} className="dash-option">
                  <input
                    type="checkbox"
                    checked={draft[k]}
                    onChange={(e) => set({ ...draft, [k]: e.target.checked })}
                  />
                  {trUI(title)}
                </label>
              ))}
              <div className="dash-save">
                <button
                  className="primary"
                  onClick={() => {
                    control.update(draft);
                    choose(draft.home);
                    set(null);
                  }}
                >
                  {trUI("حفظ التخصيص")}
                </button>
                <button
                  className="text-button"
                  onClick={() => set({ ...defaultPrefs, layout: draft.layout })}
                >
                  {trUI("استرجاع الشكل الأساسي")}
                </button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
export function DashboardOptions({
  showScope,
  owner,
  select,
  me,
  members,
  control,
  wide,
  setWide,
  tour,
  choose,
}: {
  showScope: boolean;
  owner: string;
  select: (s: string) => void;
  me: Member;
  members: Member[];
  control: LayoutControl;
  wide: boolean;
  setWide: (v: boolean) => void;
  tour: boolean;
  choose: (n: number) => void;
}) {
  return (
    <div className="dash-options">
      {showScope && me.role === 'admin' && (
        <select
          aria-label={trUI("تصفية اللوحة حسب المسؤول")}
          value={owner}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">{trUI("كل الفريق")}</option>
          <option value={me.email}>{trUI("شغلي")}</option>
          {members
            .filter((m) => m.email !== me.email)
            .map((m) => (
              <option value={m.email} key={m.email}>
                {m.name}
              </option>
            ))}
        </select>
      )}
      <Personalize control={control} tour={tour} choose={choose} />
      <button
        aria-label={wide ? trUI('استعادة حجم اللوحة') : trUI('توسيع اللوحة')}
        title={wide ? trUI('استعادة حجم اللوحة') : trUI('توسيع اللوحة')}
        aria-pressed={wide}
        onClick={() => setWide(!wide)}
      >
        {wide ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
      </button>
    </div>
  );
}
export function WorkChart({
  tasks,
  filters,
  filter,
  drill,
}: {
  tasks: Row[];
  filters: Filters;
  filter: (f: Filters) => void;
  drill: (label: string, list: Row[]) => void;
}) {
  const today = day();
  const complete = tasks.filter((r) => r.data.status === 'مكتملة');
  const waiting = tasks.filter((r) => ['قيد المراجعة', 'مطلوب تعديل'].includes(r.data.status));
  const now = cairoTime();
  const late = tasks.filter((r) => overdue(r, today, now));
  const pct = tasks.length
    ? Math.min(
        complete.length === tasks.length ? 100 : 99,
        Math.round((100 * complete.length) / tasks.length),
      )
    : 0;
  const stats = [
    { title: 'غير مكتملة', list: tasks.filter((r) => r.data.status !== 'مكتملة') },
    { title: 'للمراجعة والتعديل', list: waiting },
    { title: 'متأخرة', list: late },
  ];
  const stageGroups = taskStages.map((s) => ({ s, items: tasks.filter((r) => r.data.status === s) }));
  return (
    <section className="moment work-chart" aria-label={trUI("تقدّم المهام")}>
      <Horizon />
      <div className="work-chart-head">
        <h2>
          {trUI("تقدّم المهام")}
          {Object.entries(filters).some(([k, v]) => k !== 'status' && v) ? trUI(' · بعد التصفية') : ''}
        </h2>
        <button onClick={() => drill(trUI('تفاصيل تقدّم المهام'), tasks)}>
          {trUI("التفاصيل")} <ArrowUpLeft size={14} />
        </button>
      </div>
      <div className="chart-body">
        <button
          className="chart-dial"
          aria-label={trUI('المهام المكتملة ') + fmt(complete.length) + trUI(' من ') + fmt(tasks.length)}
          onClick={() => drill(trUI('المهام المكتملة'), complete)}
        >
          <svg viewBox="0 0 128 128" aria-hidden="true">
            <circle cx="64" cy="64" r="56" stroke="#ffffff30" fill="none" strokeWidth="8" />
            <circle
              className="dial-value"
              cx="64"
              cy="64"
              r="56"
              fill="none"
              stroke="var(--sun)"
              strokeWidth="8"
              pathLength={100}
              strokeDasharray="100"
              strokeDashoffset={100 - pct}
              transform="rotate(-90 64 64)"
            />
          </svg>
          <span>
            <strong dir="ltr">
              {tasks.length ? (
                <>
                  <Count value={pct} arabic />{trUI("٪")}
                </>
              ) : (
                '—'
              )}
            </strong>
            <small>
              {tasks.length ? fmt(complete.length) + trUI(' من ') + fmt(tasks.length) : trUI('لا توجد مهام')}
            </small>
          </span>
        </button>
        <div className="chart-stats">
          {stats.map(({ title, list }) => (
            <button key={title} onClick={() => drill(trUI(title), list)}>
              <span>{trUI(title)}</span>
              <b>{fmt(list.length)}</b>
            </button>
          ))}
        </div>
      </div>
      <div className="chart-key">
        {stageGroups.map(({ s, items }) => (
          <button
            key={s}
            title={trUI(s) + ' · ' + fmt(items.length)}
            aria-label={trUI('تصفية حسب ') + trUI(s) + ' · ' + fmt(items.length)}
            aria-pressed={filters.status === s}
            onClick={() => filter({ ...filters, status: filters.status === s ? '' : s })}
          >
            <i
              style={{
                width: (tasks.length ? Math.round((100 * items.length) / tasks.length) : 0) + '%',
              }}
            />
            <span>{fmt(items.length)}</span>
            <small>{trUI(s)}</small>
          </button>
        ))}
      </div>
    </section>
  );
}
export function Leaders({ list, show }: { list?: Result[]; show: () => void }) {
  return (
    <section className="dash-leaders">
      <div className="slab-title">
        <h2>
          <Trophy size={18} />
          {trUI("متصدّرو الشهر")}
        </h2>
        <button onClick={show}>
          {trUI("المنافسة")} <ChevronLeft size={15} />
        </button>
      </div>
      {!list ? (
        <p className="fine">{trUI("الترتيب غير متاح حاليًا.")}</p>
      ) : list.some((p) => p.points > 0) ? (
        list
          .filter((p) => p.points > 0)
          .slice(0, 3)
          .map((p) => (
            <button className="top-member" onClick={show} key={p.id}>
              <b>{fmt(p.rank)}</b>
              <span>
                {p.name}
                <progress
                  max={Math.max(p.target, 1)}
                  value={Math.min(p.points, p.target)}
                  aria-label={trUI("التقدم نحو الهدف")}
                />
              </span>
              <strong>{fmt(p.points)} {trUI("نقطة")}</strong>
            </button>
          ))
      ) : (
        <p className="fine">{trUI("الترتيب هيظهر مع أول نقاط الشهر.")}</p>
      )}
    </section>
  );
}
