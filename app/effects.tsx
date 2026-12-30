import { t as trUI, direction as flowDir, locale as uiLocale } from '@/lib/locale';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  Volume2,
  VolumeX,
  PartyPopper,
  Trophy,
  Sparkles,
  X,
  Zap,
  SlidersHorizontal,
} from 'lucide-react';
import { asset } from '@/lib/supabase';
import type { Result } from '@/lib/race';
import { reached } from '@/lib/race';
import { money } from '@/lib/model';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';

type Cue = 'touch' | 'pop' | 'spark' | 'win';
function read(key: string, otherwise: string) {
  try {
    return localStorage.getItem('kira-' + key) ?? otherwise;
  } catch {
    return otherwise;
  }
}
function keep(key: string, value: string) {
  try {
    localStorage.setItem('kira-' + key, value);
  } catch {}
}
let level = Math.min(100, Math.max(0, Number(read('volume', '36')) || 0));
let still = read('calm', '0') === '1';
const quiet = () => still || matchMedia('(prefers-reduced-motion: reduce)').matches;
const clips = new Map<Cue, HTMLAudioElement>();
let last = 0;
export function cue(type: Cue) {
  if (!level || document.hidden || !window.Audio) return;
  const now = performance.now();
  if (type === 'touch' && now - last < 115) return;
  last = now;
  try {
    let clip = clips.get(type);
    if (!clip) {
      clip = new Audio(asset('fx/' + type + '.mp3'));
      clips.set(type, clip);
    }
    clip.volume = (level / 100) * { touch: 0.42, pop: 0.45, spark: 0.7, win: 0.74 }[type];
    clip.currentTime = 0;
    void clip.play().catch(() => {});
  } catch {}
}
export function Controls({ children }: { children: React.ReactNode }) {
  const previousVolume = useRef(level || 36);
  const [open, set] = useState(false),
    [v, setVol] = useState(level),
    [tipsOn, setTips] = useState(() => read('show-tips', '0') === '1'),
    [calm, reduce] = useState(still);
  useEffect(() => {
    document.documentElement.dataset.kiraCalm = calm ? 'yes' : 'no';
    still = calm;
    keep('calm', calm ? '1' : '0');
  }, [calm]);
  useEffect(() => {
    function tap(e: MouseEvent) {
      const b =
        e.target instanceof Element ? e.target.closest('button,[role=tab],[role=option],a') : null;
      if (!b || b.matches(':disabled,[aria-disabled=true],[data-silent]')) return;
      const nav =
        b.closest('nav') ||
        b.matches('[role=tab],.segment button,.rail-team,.score,.go-focus,.command,.pace-link');
      cue(nav ? 'pop' : 'touch');
    }
    document.addEventListener('click', tap, true);
    return () => document.removeEventListener('click', tap, true);
  }, []);
  function volume(n: number) {
    if (level) previousVolume.current = level;
    level = n;
    setVol(n);
    keep('volume', String(n));
    clips.forEach((a) => a.pause());
  }
  return (
    <>
      <button
        className="round fx-open"
        data-silent
        aria-label={trUI("تفضيلات العرض والصوت")}
        title={trUI("تفضيلات العرض والصوت")}
        onClick={() => set(true)}
      >
        <SlidersHorizontal size={18} />
      </button>
      <Dialog open={open} onOpenChange={set}>
        <DialogContent dir={flowDir()} className="race-dialog fx-dialog">
          <DialogTitle>{trUI("تفضيلات العرض والصوت")}</DialogTitle>
          <DialogDescription>{trUI("اختياراتك محفوظة على الجهاز ده.")}</DialogDescription>
          {children}
          <div className="fx-volume">
            <button
              data-silent
              className="secondary"
              onClick={() => {
                volume(v ? 0 : previousVolume.current);
                if (level) cue('pop');
              }}
            >
              {v ? <Volume2 size={17} /> : <VolumeX size={17} />}
              {v ? trUI('كتم الصوت') : trUI('تشغيل الصوت')}
            </button>
            <b>{v}%</b>
          </div>
          <input
            dir="ltr"
            type="range"
            min={0}
            max={100}
            step={1}
            aria-label={trUI("مستوى الصوت")}
            value={v}
            onChange={(e) => volume(+e.target.value)}
            onPointerUp={() => cue('pop')}
            onKeyUp={() => cue('pop')}
          />
          <button data-silent disabled={!v} className="text-button" onClick={() => cue('win')}>
            <PartyPopper size={16} />
            {trUI("جرّب صوت الإنجاز")}
          </button>
          <label className="fx-calm">
            <input type="checkbox" checked={calm} onChange={(e) => reduce(e.target.checked)} />
            {trUI("تقليل الحركة والاحتفالات")}
          </label>
          <label className="fx-calm">
            <input
              type="checkbox"
              checked={tipsOn}
              onChange={(e) => {
                setTips(e.target.checked);
                keep('show-tips', e.target.checked ? '1' : '0');
              }}
            />
            {trUI("رسائل التحفيز عند فتح الأقسام")}
          </label>
          <button className="primary" onClick={() => set(false)}>
            {trUI("تم")}
          </button>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function Count({
  value,
  currency,
  arabic = false,
}: {
  value: number;
  currency?: string;
  arabic?: boolean;
}) {
  const current = useRef(0),
    [n, set] = useState(() => (quiet() ? value : 0));
  useEffect(() => {
    const from = current.current;
    if (quiet() || value === from || !Number.isFinite(value)) {
      current.current = value;
      set(value);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const step = (time: number) => {
      const p = Math.min(1, Math.max(0, (time - start) / 610));
      const next = p === 1 ? value : Math.trunc(from + (value - from) * (1 - (1 - p) ** 3));
      current.current = next;
      set(next);
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  const format = (n: number) =>
    currency ? money(n, currency) : arabic ? new Intl.NumberFormat(uiLocale()).format(n) : String(n);
  return (
    <span className="rolling">
      <span aria-hidden="true">{format(n)}</span>
      <span className="sr-only">{format(value)}</span>
    </span>
  );
}

export function Pace({ me, open }: { me?: Result; open: () => void }) {
  if (!me) return null;
  const done = me.percent >= 100;
  const label = flowDir()==='ltr' ? 'Team rank · '+me.points+' of '+me.target+' pts' : 'ترتيب الفريق · ' + me.points + ' من ' + me.target + ' نقطة';
  return (
    <button
      className={'pace-link' + (done ? ' complete' : '')}
      title={trUI(label)}
      aria-label={trUI(label)}
      onClick={open}
    >
      <svg aria-hidden="true" viewBox="0 0 40 40">
        <circle cx="20" cy="20" r="17" />
        <circle
          cx="20"
          cy="20"
          r="17"
          pathLength="100"
          strokeDasharray="100"
          strokeDashoffset={100 - Math.min(me.percent, 100)}
        />
      </svg>
      <Trophy size={15} aria-hidden="true" />
      <span>
        <b>
          <Count value={me.points} />
        </b>{' '}
        / {me.target}
      </span>
    </button>
  );
}
const tips = [
  'ابدأ بالمتابعة الأقرب، وكل خطوة بتقرّبك من هدفك.',
  'كل عميل جديد بداية علاقة. سجّل أول ميعاد للتواصل.',
  'حدّد الخطوة الجاية لكل فرصة مفتوحة.',
  'قسّم التسليم الكبير لمتابعات صغيرة.',
  'راجع العروض المفتوحة وحدّد مين محتاج رد.',
  'شجّع زميلك اللي قرب يوصل لهدفه.',
  'راجع مسؤوليات الفريق قبل ما تبدأوا الشهر.',
  'راجع مواعيد التحصيل عشان تفضل الصورة واضحة.',
  'خلّص أقرب متابعة وشوف تقدّمك في الترتيب.',
  'راجع مواعيد الأسبوع وحدّد أولوياتك.',
  'راجع ما سيظهر للعميل قبل مشاركة الرابط.',
];
type Board = { people: Result[]; teams: Result[] };
type Reward = { title: string; note: string; win: boolean; id: number };
export function Moments({
  board,
  identity,
  period,
  config,
  page,
  enabled,
}: {
  board: Board;
  identity: string;
  period: string;
  config: string;
  page: number;
  enabled: boolean;
}) {
  const prev = useRef<{ board: Board; key: string } | null>(null);
  const [reward, set] = useState<Reward | null>(null);
  const key = period + identity + config;
  const me = board.people.find((p) => p.id === identity);
  const [hint, show] = useState('');
  const seen = useRef(new Set<number>());
  const [welcome] = useState(() => Math.floor(Math.random() * 3));
  useEffect(() => {
    if (!enabled || !me || seen.current.has(page) || read('show-tips', '0') !== '1' || quiet()) return;
    const note =
      page === 0
        ? me.percent >= 100
          ? 'وصلت لهدف الشهر! شوف ترتيب فريقك.'
          : [
              'فاضلك ' + (me.target - me.points) + ' نقطة على هدف الشهر.',
              (me.points ? 'رصيدك ' + me.points + ' نقطة. ' : '') +
                'كل متابعة بتخلّصها بتقرّبك من هدفك.',
              'فريق ' + me.team + ' مستني خطوتك الجاية. فاضلك ' + (me.target - me.points) + ' نقطة.',
            ][welcome]
        : tips[page];
    const t = setTimeout(() => {
      seen.current.add(page);
      show(note || '');
    }, 360);
    return () => {
      clearTimeout(t);
      show('');
    };
  }, [page, enabled, identity, me?.points, me?.target, me?.team]);
  useEffect(() => {
    if (!hint) return;
    const t = setTimeout(() => show(''), 3700);
    return () => clearTimeout(t);
  }, [hint]);
  useEffect(() => {
    if (!enabled) {
      prev.current = null;
      set(null);
      return;
    }
    const prior = prev.current;
    prev.current = { board, key };
    if (!prior || prior.key !== key || !me) return;
    const people = reached(board.people, prior.board.people);
    const teams = reached(board.teams, prior.board.teams);
    const old = prior.board.people.find((p) => p.id === identity);
    const gain = old ? me.points - old.points : 0;
    const win = !!(people.length || teams.length);
    if (!win && gain <= 0) {
      if (gain < 0) set(null);
      return;
    }
    const names = [
      ...people.map((p) => (p.id === identity ? (flowDir()==='ltr'?'You':'أنت') : p.name)),
      ...teams.map((t) => (flowDir()==='ltr'?'Team ':'فريق ') + t.name),
    ];
    const self = people.some((p) => p.id === identity);
    const title = win
      ? self
        ? 'وصلت لهدف الشهر!'
        : 'احتفال بتحقيق الهدف!'
      : me.deals > (old?.deals || 0)
        ? 'صفقة كسبتها!'
        : 'عاش، خطوة أقرب!';
    const score = '+' + gain + (flowDir()==='ltr'?' pts · ':' نقطة · ') + me.points + trUI(' من ') + me.target;
    const note = win ? (self && names.length === 1 ? score : names.join(' · ')) : score;
    if (!document.hidden) {
      set({ title, note, win, id: performance.now() });
      show('');
      cue(win ? 'win' : 'spark');
    }
  }, [board, enabled, key]);
  useEffect(() => {
    if (!reward) return;
    const t = setTimeout(() => set(null), reward.win ? 4350 : 2850);
    return () => clearTimeout(t);
  }, [reward]);
  if (!enabled) return null;
  if (!reward)
    return hint ? (
      <div className="motivate" role="status">
        <Sparkles size={15} />
        {trUI(hint)}
      </div>
    ) : null;
  return (
    <div className={'reward-layer ' + (reward.win ? 'grand' : '')} key={reward.id} role="status">
      {reward.win && (
        <div className="award-rain" aria-hidden>
          {Array.from({ length: 48 }, (_, i) => (
            <i
              key={i}
              style={
                {
                  '--x': ((i * 79) % 100) + '%',
                  '--delay': (i % 12) * 74 + 'ms',
                  '--drift': ((i * 157) % 230) - 115 + 'px',
                  '--spin': i * 27 + 'deg',
                } as CSSProperties
              }
            />
          ))}
        </div>
      )}
      <div className="reward-card">
        <div className="reward-icon">{reward.win ? <Trophy size={28} /> : <Zap size={21} />}</div>
        <div>
          <b>{trUI(reward.title)}</b>
          <small>{reward.note}</small>
        </div>
        <button aria-label={trUI("إخفاء الاحتفال")} onClick={() => set(null)}>
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
