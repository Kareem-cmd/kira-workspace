import {Avatar} from './profile';
import { t as trUI, direction as flowDir, locale as uiLocale } from '@/lib/locale';
import { useState, useId, useRef, useLayoutEffect, type CSSProperties } from 'react';
import {
  Trophy,
  Crown,
  SlidersHorizontal,
  ChevronDown,
  Users,
  Target,
  Zap,
  CheckCheck,
  Handshake,
  Medal,
  ChevronLeft,
  Flag,
  Star,
} from 'lucide-react';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { memberKey, teamKey, type Rules, type Result } from '@/lib/race';
import { type Member, type Row, roles } from '@/lib/model';
import { Count } from './effects';

type Props = {
  board: { people: Result[]; teams: Result[] };
  rules: Rules;
  me: Member;
  members: Member[];
  month: string;
  studio?: Row;
  save: (p: any) => Promise<void>;
  online: string[] | null;
  tour: boolean;
  expanded?: boolean;
};
function Cup() {
  const id = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 184 150" aria-hidden="true" className="cup">
      <defs>
        <linearGradient id={id + 'a'}>
          <stop stopColor="#ca7036" />
          <stop offset=".15" stopColor="#fff4bb" />
          <stop offset=".31" stopColor="#f3b449" />
          <stop offset=".52" stopColor="#fff3bf" />
          <stop offset=".76" stopColor="#e99339" />
          <stop offset=".92" stopColor="#ffce67" />
          <stop offset="1" stopColor="#a94b26" />
        </linearGradient>
        <linearGradient id={id + 'b'} x1=".4" y1="0" x2=".55" y2="1">
          <stop stopColor="#ffea99" />
          <stop offset=".52" stopColor="#d58228" />
          <stop offset="1" stopColor="#9e4327" />
        </linearGradient>
        <linearGradient id={id + 'c'}>
          <stop stopColor="#5d3f49" />
          <stop offset=".3" stopColor="#33212e" />
          <stop offset=".78" stopColor="#1c1023" />
          <stop offset="1" stopColor="#5e4455" />
        </linearGradient>
      </defs>
      <g className="trophy-shape" strokeLinejoin="round">
        <ellipse cx="92" cy="138" rx="65" ry="6" fill="#120919" opacity=".5" />
        <g stroke={'url(#' + id + 'a)'} fill="none" strokeWidth="6">
          <path d="M61 37 C10 17 34 77 65 72" />
          <path d="M123 37 C174 17 150 77 119 72" />
        </g>
        <path d="M84 86 Q91 110 69 114 L115 114 Q93 110 100 86Z" fill={'url(#' + id + 'a)'} />
        <path d="M53 26 C53 103 131 103 131 26Z" fill={'url(#' + id + 'b)'} stroke="#ffde8c" />
        <path d="M54 26 C56 67 71 90 92 91 C114 88 128 65 130 26Z" fill={'url(#' + id + 'a)'} />
        <ellipse
          cx="92"
          cy="26"
          rx="40"
          ry="7"
          fill={'url(#' + id + 'b)'}
          stroke="#ffebae"
          strokeWidth="3"
        />
        <path
          d="M92 43 96 53 108 54 99 62 102 73 92 66 82 73 85 62 76 54 88 53Z"
          fill="#a45724"
          stroke="#fff4cb"
          strokeWidth="1.7"
        />
        <rect x="74" y="88" width="36" height="6" rx="3" fill={'url(#' + id + 'a)'} />
        <rect x="63" y="111" width="58" height="6" rx="3" fill={'url(#' + id + 'a)'} />
        <path d="M61 117H123L128 136H56Z" fill={'url(#' + id + 'c)'} stroke="#986337" />
        <rect x="73" y="121" width="38" height="11" rx="2" fill={'url(#' + id + 'a)'} />
        <path d="M53 136H131" stroke="#f3c56a" strokeWidth="3" strokeLinecap="round" />
      </g>
      {[
        [32, 19],
        [145, 81],
        [43, 97],
        [134, 11],
        [161, 45],
      ].map(([x, y], i) => (
        <path
          key={i}
          className="trophy-star"
          style={{ animationDelay: i * 0.41 + 's' }}
          fill="#ffedbd"
          d={`M${x} ${y - 7}q0 7 6 7 -6 0 -6 7 0 -7 -6 -7 6 0 6 -7`}
        />
      ))}
    </svg>
  );
}
function Settings({
  rules,
  members,
  studio,
  me,
  save,
  tour,
  close,
}: Pick<Props, 'rules' | 'members' | 'studio' | 'me' | 'save' | 'tour'> & { close: () => void }) {
  const [draft, set] = useState(() => structuredClone(rules)),
    [snapshot] = useState(studio),
    [error, fail] = useState(''),
    [busy, wait] = useState(false);
  function edit(id: string, patch: Partial<{ target: number; team: string }>) {
    set((prev) => ({ ...prev, goals: { ...prev.goals, [id]: { ...prev.goals[id], ...patch } } }));
  }
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const next = structuredClone(draft);
    for (const g of Object.values(next.goals)) {
      g.team = g.team.trim().replace(/\s+/g, ' ');
      if (!g.team) {
        fail(trUI('اكتب اسم الفريق لكل عضو.'));
        return;
      }
    }
    if (
      snapshot?.version !== studio?.version ||
      snapshot?.id !== studio?.id ||
      members.some((m) => m.active && !next.goals[memberKey(m)])
    ) {
      fail(trUI('الإعدادات اتغيّرت. اقفل النافذة وافتحها تاني قبل الحفظ.'));
      return;
    }
    wait(true);
    fail('');
    try {
      await save({
        kind: 'settings',
        id: snapshot?.id,
        version: snapshot?.version,
        owner: snapshot?.owner || me.email,
        data: { name: 'Kira Studio', ...snapshot?.data, league: next },
      });
      close();
    } catch (e: any) {
      fail(e.message || 'تعذر حفظ أهداف الفريق.');
    } finally {
      wait(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !busy) close();
      }}
    >
      <DialogContent className="race-dialog" dir={flowDir()}>
        <DialogTitle>{trUI("الأهداف والفرق")}</DialogTitle>
        <DialogDescription>
          {trUI("اكتب نفس اسم الفريق لكل أعضائه. هدف الفريق هو مجموع أهداف أعضائه النشطين.")}
        </DialogDescription>
        <form onSubmit={submit}>
          <div className="weights">
            {(['task', 'deal'] as const).map((k) => (
              <label key={k}>
                {k === 'task' ? trUI('نقاط المهمة المكتملة') : trUI('نقاط الصفقة المكتسبة')}
                <input
                  type="number"
                  required
                  min={1}
                  max={1000}
                  step={1}
                  value={draft[k] || ''}
                  onChange={(e) => set({ ...draft, [k]: Number(e.target.value) })}
                />
              </label>
            ))}
          </div>
          <div className="goals-grid goals-caption">
            <span>{trUI("العضو")}</span>
            <span>{trUI("الفريق")}</span>
            <span>{trUI("هدف الشهر")}</span>
          </div>
          <datalist id="kira-squads">
            {[...new Set(Object.values(draft.goals).map((g) => g.team))].map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
          {members
            .filter((m) => m.active)
            .map((m) => {
              const id = memberKey(m);
              const g = draft.goals[id];
              if (!g) return null;
              return (
                <div className="goals-grid" key={id}>
                  <span>
                    <b>{m.name}</b>
                    <small>{trUI(roles[m.role])}</small>
                  </span>
                  <input
                    list="kira-squads"
                    required
                    maxLength={32}
                    aria-label={trUI('فريق ') + m.name}
                    value={g.team}
                    onChange={(e) => edit(id, { team: e.target.value })}
                  />
                  <input
                    aria-label={trUI('هدف ') + m.name}
                    required
                    type="number"
                    min={1}
                    max={100000}
                    step={1}
                    value={g.target || ''}
                    onChange={(e) => edit(id, { target: Number(e.target.value) })}
                  />
                </div>
              );
            })}
          <p className="fine">
            {tour ? trUI('تعديلات الجولة مؤقتة. ') : ''}{trUI("تعديل النقاط يعيد حساب الشهر الحالي. الأهداف تتكرر شهريًا لحد ما تغيّرها.")}
          </p>
          {error && (
            <p role="alert" className="form-error">
              {trUI(error)}
            </p>
          )}
          <div className="race-actions">
            <button disabled={busy} className="primary">
              {busy ? trUI('جاري الحفظ…') : trUI('حفظ الأهداف')}
            </button>
            <button disabled={busy} type="button" className="secondary" onClick={close}>
              {trUI("إلغاء")}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
export function League(props: Props) {
  const { board, rules, me, members, month, online, expanded } = props;
  const [teams, switchTeam] = useState(false),
    [editing, setEdit] = useState(false),
    [all, showAll] = useState(!!expanded),
    [selected, select] = useState('');
  const mine = board.people.find((p) => p.id === memberKey(me));
  const list = teams ? board.teams : board.people;
  const leader = list[0];
  const tie = leader && list.filter((x) => x.rank === 1).length > 1;
  const own = (p: Result) => (teams ? p.id === teamKey(mine?.team || '') : p.id === mine?.id);
  const self = list.find(own);
  const caption = new Date(month + '-12T12:00:00Z').toLocaleDateString(uiLocale(), {
    timeZone: 'Africa/Cairo',
    month: 'long',
    year: 'numeric',
  });
  const view = all ? list : list.slice(0, 4);
  const previous = useRef(new Map<string, number>());
  const lanes = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const positions = new Map<string, number>();
    const animate =
      document.documentElement.dataset.kiraCalm !== 'yes' &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches;
    lanes.current?.querySelectorAll<HTMLButtonElement>('[data-runner]').forEach((b) => {
      const id = b.dataset.runner!;
      const y = b.offsetTop;
      positions.set(id, y);
      const old = previous.current.get(id);
      if (animate && old !== undefined && old !== y && b.animate)
        b.animate([{ translate: '0 ' + (old - y) + 'px' }, { translate: '0 0' }], {
          duration: 440,
          easing: 'cubic-bezier(.25,.8,.28,1)',
        });
    });
    previous.current = positions;
  }, [list, all]);
  const picked = list.find((r) => r.id === selected);
  const progress = self ? Math.max(0, self.target - self.points) : 0;
  const nextRival = self
    ? list
        .slice()
        .reverse()
        .find((p) => p.rank < self.rank)
    : null;
  const gap =
    nextRival && self
      ? Math.floor((nextRival.points * (teams ? self.target : 1)) / (teams ? nextRival.target : 1)) -
        self.points
      : 0;
  const title = leader?.points ? (tie ? 'تعادل في الصدارة' : leader.name) : 'الصدارة مستنيّة أول نقطة';
  return (
    <section className="league panel" aria-label={trUI("لوحة المنافسة")}>
      <div className="league-head">
        <h2>
          <Trophy size={19} />
          {trUI("لوحة المنافسة")}
        </h2>
        <span>{trUI(caption)}</span>
        <div className="segment" role="group" aria-label={trUI("نوع المنافسة")}>
          <button
            aria-pressed={!teams}
            onClick={() => {
              switchTeam(false);
              select('');
            }}
          >
            {trUI("الأفراد")}
          </button>
          <button
            aria-pressed={teams}
            onClick={() => {
              switchTeam(true);
              select('');
            }}
          >
            {trUI("الفرق")}
          </button>
        </div>
        {me.role === 'admin' && (
          <button
            className="round"
            aria-label={trUI("تعديل الأهداف والفرق")}
            title={trUI("تعديل الأهداف والفرق")}
            onClick={() => setEdit(true)}
          >
            <SlidersHorizontal size={17} />
          </button>
        )}
      </div>
      <div className="league-body" key={String(teams)}>
        <div className="champion">
          <div className="champ-lines" />
          <Cup />
          <small>
            <Crown size={14} />
            {teams ? trUI('الفريق المتصدّر') : trUI('صدارة الشهر')}
          </small>
          <strong title={title}>{title}</strong>
          {leader?.points > 0 ? (
            <div className="prize-number">
              <Count value={teams ? leader.percent : leader.points} />
              {teams ? trUI('٪ من الهدف') : trUI(' نقطة')}
            </div>
          ) : (
            <div className="prize-number">{trUI("ابدأ بمهمة واحدة")}</div>
          )}
          {self && (
            <button onClick={() => select(self.id)} className="my-pace">
              <Target size={15} />
              {progress
                ? (teams ? trUI('لفريقك') : trUI('فاضلك')) + ' ' + progress + trUI(' نقطة على الهدف')
                : trUI('الهدف اتحقّق!')}
              <ChevronLeft size={14} />
            </button>
          )}
        </div>
        <div className="race-list" ref={lanes}>
          {view.map((p, i) => {
            const m = members.find((m) => memberKey(m) === p.id);
            const finished = p.points >= p.target;
            return (
              <button
                className={'race-line ' + (own(p) ? 'mine ' : '') + (finished ? 'met' : '')}
                key={p.id}
                data-runner={(teams ? 't' : 'p') + p.id}
                onClick={() => select(p.id)}
                style={{ '--i': Math.min(i, 7) } as CSSProperties}
                aria-label={p.name + trUI('، ') + p.points + trUI(' من ') + p.target + trUI(' نقطة، ') + p.percent + trUI('٪')}
              >
                <span className={'place top' + (p.points ? p.rank : 0)}>{p.points ? p.rank : '–'}</span>
                <span className="medallion" data-paint={p.id.charCodeAt(p.id.length - 1) % 4}>
                  {teams ? <Users size={17} /> : m?<Avatar email={m.email} name={p.name} size={32}/>:p.name[0]}
                  {m && online?.includes(m.email) && <i />}
                </span>
                <span className="lane">
                  <span>
                    <b>{p.name}</b>
                    {own(p) && <em>{teams ? trUI('فريقك') : trUI('أنت')}</em>}
                    {finished && <Star size={14} />}
                    <small>{p.percent}{trUI("٪")}</small>
                  </span>
                  <i>
                    <span style={{ width: Math.min(100, p.percent) + '%' }} />
                  </i>
                </span>
                <span className="race-num">
                  <strong>
                    <Count value={p.points} />
                  </strong>
                  <small>{trUI("من")} {p.target}</small>
                </span>
              </button>
            );
          })}
          {list.length > 4 && (
            <button className="race-more" onClick={() => showAll(!all)}>
              {all ? trUI('عرض أقل') : trUI('عرض الترتيب بالكامل')}
              <ChevronDown size={15} />
            </button>
          )}
          <div className="race-key">
            <span>
              <CheckCheck size={15} />
              {trUI("المهمة +")}{rules.task}
            </span>
            <span>
              <Handshake size={15} />
              {trUI("الصفقة +")}{rules.deal}
            </span>
            <span>
              <Flag size={13} />
              {teams ? trUI('حسب نسبة الهدف') : trUI('حسب النقاط')}
            </span>
          </div>
        </div>
      </div>
      {nextRival && (
        <p className="race-gap">
          <Zap size={15} />
          {teams ? trUI('فريقك يقدر يتخطّى') : trUI('تقدر تتخطّى')} {nextRival.name}{' '}
          {gap === 0 ? trUI('مع أول إنجاز جاي.') : trUI('لو زوّدت رصيدك بأكتر من ') + gap + trUI(' نقطة.')}
        </p>
      )}
      {!props.tour && (
        <p className="race-foot">{trUI("ترتيب موحّد لكل الفريق · إجماليات الشهر بتوقيت القاهرة")}</p>
      )}
      {teams && list.length < 2 && (
        <p className="race-foot">{trUI("للمنافسة بين فريقين، يقدر المدير يوزّع الأعضاء من إعدادات الأهداف.")}</p>
      )}
      {editing && me.role === 'admin' && <Settings {...props} close={() => setEdit(false)} />}
      {picked && (
        <Dialog
          open
          onOpenChange={(v) => {
            if (!v) select('');
          }}
        >
          <DialogContent dir={flowDir()} className="race-dialog score-detail">
            <DialogTitle>
              <Medal size={20} />
              {picked.name}
            </DialogTitle>
            <DialogDescription>
              {trUI(caption)} ·{' '}
              {teams
                ? picked.count === 1
                  ? trUI('عضو واحد')
                  : picked.count === 2
                    ? trUI('عضوين')
                    : picked.count + trUI(' أعضاء')
                : picked.team}{' '}
              · {picked.points ? trUI('المركز ') + picked.rank : trUI('لسّه مفيش نقاط')}
            </DialogDescription>
            <div className="score-total">
              <Zap size={23} />
              <strong>
                <Count value={picked.points} />
              </strong>
              {trUI("من")} {picked.target} {trUI("نقطة")} <b>{picked.percent}{trUI("٪")}</b>
            </div>
            <div className="breakdown">
              <CheckCheck size={19} />
              {trUI("مهام مكتملة")}{' '}
              <b dir="ltr">
                {picked.tasks} × {rules.task} = {picked.tasks * rules.task}
              </b>
            </div>
            <div className="breakdown">
              <Handshake size={19} />
              {trUI("صفقات مكتسبة")}{' '}
              <b dir="ltr">
                {picked.deals} × {rules.deal} = {picked.deals * rules.deal}
              </b>
            </div>
            {teams &&
              board.people
                .filter((p) => teamKey(p.team) === picked.id)
                .map((p) => (
                  <div className="breakdown" key={p.id}>
                    {p.name}
                    <b>{p.points} {trUI("نقطة")}</b>
                  </div>
                ))}
            <p className="fine">
              {trUI("النقاط بتتحسب مرة واحدة للمسؤول عن كل سجل بالشهر بتوقيت القاهرة. فتح المهمة تاني أو خروج الصفقة من «مكتسبة» بيخصم نقاطها. للمهام القديمة بنستخدم آخر تعديل لو تاريخ الإنجاز مش موجود. الصفقات المستوردة من غير تاريخ إغلاق خارج الحساب.")}
            </p>
            <button className="secondary" onClick={() => select('')}>
              {trUI("رجوع للترتيب")}
            </button>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}
