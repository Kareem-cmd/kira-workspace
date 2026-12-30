import { t as trUI, locale as uiLocale } from '@/lib/locale';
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
    <section className="moment work-progress" aria-label={trUI(title)}>
      <Horizon />
      <div className="progress-heading">
        <h2>{trUI(heading)}</h2>
        <div role="group" aria-label={trUI("فترة الهدف")}>
          {['اليوم', 'الأسبوع'].map((label, i) => (
            <button key={label} aria-pressed={week === !!i} onClick={() => setWeek(!!i)}>
              {trUI(label)}
            </button>
          ))}
        </div>
      </div>
      <button
        className="progress-read"
        onClick={() => (plan.length ? drill(title, plan) : all())}
        title={trUI(title)}
      >
        {plan.length ? (
          <>
            <strong dir="ltr">
              <Count value={pct} arabic />{trUI("٪")}
            </strong>
            <span>
              {remaining
                ? trUI('اكتمل ') +
                  finished.toLocaleString(uiLocale()) +
                  trUI(' من ') +
                  plan.length.toLocaleString(uiLocale()) +
                  trUI(' مهام')
                : trUI('عاش، كل المهام خلصت!')}
            </span>
          </>
        ) : (
          <span>{trUI("مفيش مهام مستحقة")}</span>
        )}
        <ArrowUpLeft size={16} />
      </button>
      <div className="progress-track">
        <i style={{ width: pct + '%' }} />
      </div>
    </section>
  );
}
