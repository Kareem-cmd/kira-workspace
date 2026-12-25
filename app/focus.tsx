import { useState } from 'react';
import { ArrowUpLeft } from 'lucide-react';
import { focusPlan } from '@/lib/focus';
import { day, type Row } from '@/lib/model';
import { Horizon } from './horizon';
import { Count } from './effects';

type Props = {
  rows: Row[];
  team: boolean;
  person?: string;
  drill: (title: string, list: Row[]) => void;
  all: () => void;
};
export function Focus({ rows, team, drill, all, person }: Props) {
  const [week, setWeek] = useState(false);
  const { plan, finished, remaining } = focusPlan(rows, day(), week);
  const pct = plan.length
    ? remaining
      ? Math.min(99, Math.round((finished * 100) / plan.length))
      : 100
    : 0;
  const heading = person ? 'إنجاز ' + person : team ? 'إنجاز الفريق' : 'إنجازي';
  const title = heading + ' · ' + (week ? 'الأسبوع' : 'اليوم') + ' والمتأخرات';
  return (
    <section className="moment work-progress" aria-label={title}>
      <Horizon />
      <div className="progress-heading">
        <h2>{heading}</h2>
        <div role="group" aria-label="فترة الهدف">
          {['اليوم', 'الأسبوع'].map((label, i) => (
            <button key={label} aria-pressed={week === !!i} onClick={() => setWeek(!!i)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <button
        className="progress-read"
        onClick={() => (plan.length ? drill(title, plan) : all())}
        title={title}
      >
        {plan.length ? (
          <>
            <strong dir="ltr">
              <Count value={pct} arabic />٪
            </strong>
            <span>
              {remaining
                ? 'اكتمل ' +
                  finished.toLocaleString('ar-EG') +
                  ' من ' +
                  plan.length.toLocaleString('ar-EG') +
                  ' مهام'
                : 'عاش، كل المهام خلصت!'}
            </span>
          </>
        ) : (
          <span>مفيش مهام مستحقة</span>
        )}
        <ArrowUpLeft size={16} />
      </button>
      <div className="progress-track">
        <i style={{ width: pct + '%' }} />
      </div>
    </section>
  );
}
