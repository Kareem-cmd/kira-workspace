import { t as trUI, direction as flowDir, useLanguage as useUiLanguage } from '@/lib/locale';
import { Language } from './language';
import {previewMode} from '@/lib/supabase';
import { lazy, Suspense, useState, useEffect } from 'react';
import type { Session } from '@supabase/supabase-js';
import { ArrowLeft, Mail, Eye, EyeOff, KeyRound, RefreshCw, Play, ShieldCheck } from 'lucide-react';
import {
  acceptInviteSession,
  problem,
  supabase,
  configured,
  asset,
  checkConnection,
} from '@/lib/supabase';
import { checkNewPassword } from '@/lib/password';
import studioLogo from './black/studio.png';
import { KiraWing } from './kira-wing';
import { readTheme } from '@/lib/theme';
const Tour = lazy(async () => {
  const [{createTour}, {default: TourWorkspace}] = await Promise.all([import('@/lib/tour'),import('./workspace')]);
  function TourView({exit}:{exit:()=>void}) {
    const [store] = useState(createTour);
    return <TourWorkspace store={store} exitTour={exit}/>;
  }
  return {default:TourView};
});
const Sculpture = lazy(() => import('./sculpture'));
const Workspace = lazy(() => import('./workspace'));
const titles = {
  login: 'أهلًا بعودتك',
  signup: 'حساب جديد',
  reset: 'استعادة الدخول',
  update: 'كلمة مرور جديدة',
};
const descriptions = {
  login: 'سجّل دخولك لمساحة عمل كيرا.',
  signup: 'استخدم البريد اللي أضافه مدير الفريق.',
  reset: 'هنبعت لك رابط الاستعادة على بريدك.',
  update: 'اختار عبارة طويلة وفريدة لحسابك.',
};

const pendingKey = 'kira-invite-pending';
function pendingInvite() {
  try {
    return sessionStorage.getItem(pendingKey) || '';
  } catch {
    return '';
  }
}
function rememberInvite(id: string) {
  try {
    if (id) sessionStorage.setItem(pendingKey, id);
    else sessionStorage.removeItem(pendingKey);
  } catch {}
}
export default function App() {
  useUiLanguage();
  const [invited, setInvited] = useState('');
  const [session, setSession] = useState<Session | null>(null),
    [loading, setLoading] = useState(true),
    [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [mode, setMode] = useState<'login' | 'signup' | 'reset' | 'update'>('login'),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');

  const [delayed, setDelayed] = useState(false);
  useEffect(() => {
    if (!loading) return;
    const timer = window.setTimeout(() => setDelayed(true), 8500);
    return () => clearTimeout(timer);
  }, [loading]);
  const [show, setShow] = useState(false),
    [tour, setTour] = useState(previewMode),
    [status, setStatus] = useState<'checking' | 'ok' | 'down'>('checking'),
    [attempt, retry] = useState(0);
  useEffect(() => {
    if (session || tour || !configured) return;
    const abort = new AbortController();
    setStatus('checking');
    const timer = setTimeout(() => abort.abort(), 7500);
    let active = true;
    checkConnection(abort.signal).then((ok) => {
      if (active) setStatus(ok ? 'ok' : 'down');
      clearTimeout(timer);
    });
    const again = () => retry((x) => x + 1);
    window.addEventListener('online', again);
    return () => {
      active = false;
      abort.abort();
      clearTimeout(timer);
      window.removeEventListener('online', again);
    };
  }, [!!session, attempt, tour]);
  useEffect(() => {
    if (!configured || session || tour || status !== 'down') return;
    const again = () => {
      if (!document.hidden && navigator.onLine) retry((n) => n + 1);
    };
    const timer = window.setInterval(again, 30000);
    document.addEventListener('visibilitychange', again);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', again);
    };
  }, [status, !!session, tour]);
  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      setLoading(false);
      const callback =
        event === 'INITIAL_SESSION' || event === 'SIGNED_IN'
          ? acceptInviteSession(s?.access_token)
          : null;
      if (event === 'PASSWORD_RECOVERY') {
        rememberInvite('');
        setInvited('');
        setMode('update');
      }
      if (s && callback === 'invite') {
        rememberInvite(s.user.id);
        setInvited(s.user.id);
        setMode('update');
      }
      if (s && event === 'INITIAL_SESSION' && pendingInvite() === s.user.id) {
        setInvited(s.user.id);
        setMode('update');
      }
      if (!s && callback === 'expired') {
        setError(
          trUI('الرابط انتهى أو اتستخدم قبل كده. اطلب دعوة جديدة من المدير، أو استخدم «نسيت كلمة المرور؟» لو حسابك اتفعّل.'),
        );
      }
      if (s) {
        setPassword('');
        setTour(false);
        setNotice('');
        setError('');
      }
      if (event === 'SIGNED_OUT') {
        rememberInvite('');
        setInvited('');
        setMode('login');
        setPassword('');
        setShow(false);
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const redirect = location.origin + import.meta.env.BASE_URL;
      if (mode === 'signup' || mode === 'update') await checkNewPassword(password);
      let result;
      if (mode === 'signup')
        result = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: redirect } });
      else if (mode === 'reset')
        result = await supabase.auth.resetPasswordForEmail(email, { redirectTo: redirect });
      else if (mode === 'update') {
        const current = await supabase.auth.getSession();
        if (
          !session ||
          current.data.session?.user.id !== session.user.id ||
          (invited && session.user.id !== invited)
        )
          throw Error(trUI('اتغيّر الحساب المفتوح. افتح رابط الدعوة من جديد.'));
        result = await supabase.auth.updateUser({ password });
      } else result = await supabase.auth.signInWithPassword({ email, password });
      if (result.error) throw result.error;
      setPassword('');
      setShow(false);
      if (mode === 'signup')
        setNotice(trUI('راجع بريدك لتأكيد الحساب. الوصول لمساحة كيرا متاح للأعضاء المضافين فقط.'));
      if (mode === 'reset') setNotice(trUI('لو الحساب متاح، هيوصلك رابط استعادة كلمة المرور.'));
      if (mode === 'update') {
        rememberInvite('');
        setInvited('');
        setNotice(trUI('تم تحديث كلمة المرور.'));
        setMode('login');
      }
    } catch (e: any) {
      setError(problem(e.message));
      if (/fetch|network/i.test(e.message)) setStatus('down');
    } finally {
      setBusy(false);
    }
  }

  const theme=readTheme(),black=theme==='black';
  const glass=theme.startsWith('glass');
  useEffect(()=>{
    if(!glass||tour||session&&mode!=='update')return;
    document.documentElement.dataset.kiraTheme=theme;
    return ()=>{if(document.documentElement.dataset.kiraTheme===theme)delete document.documentElement.dataset.kiraTheme};
  },[theme,glass,tour,session,mode]);
  const boot = black ? 'boot gate-black' : 'boot';
  const logo = black ? studioLogo : asset('kira-logo.webp');
  const wait = (
    <div className={boot}>
      <img src={logo} alt={trUI("كيرا")} />
      {trUI("جارٍ فتح مساحة العمل…")}
    </div>
  );
  if (loading)
    return !delayed ? (
      wait
    ) : (
      <div className={boot} role="status">
        <img src={logo} alt={trUI("كيرا")} />
        <p>{trUI("فتح الحساب أخد وقت أطول من المعتاد.")}</p>
        <p>
          {status === 'down'
            ? trUI('تعذر الوصول للخادم. هنكمل المحاولة تلقائيًا.')
            : trUI('جارٍ استعادة جلسة الدخول…')}
        </p>
        <button className="primary" onClick={() => location.reload()}>
          <RefreshCw size={16} />
          {trUI("إعادة المحاولة")}
        </button>
      </div>
    );
  if (session && mode !== 'update')
    return (
      <Suspense fallback={wait}>
        <Workspace
          key={session.user.id}
          userId={session.user.id}
          savedLayout={session.user.user_metadata?.kira_layout}
          welcomeHidden={session.user.user_metadata?.kira_glass_welcome === 'v1'}
        />
      </Suspense>
    );
  if (tour && !session)
    return (
      <Suspense fallback={wait}>
        <Tour exit={() => setTour(false)} />
      </Suspense>
    );
  if(previewMode) return <main className="kx-tour-end">
    <Language/><img src={logo} alt="Kira"/>
    <h1>{flowDir()==='rtl'?'انتهت المعاينة':'Preview ended'}</h1>
    <p>{flowDir()==='rtl'?'التغييرات التجريبية ما اتحفظتش. تقدر تبدأ جولة جديدة في أي وقت.':'Sample changes were discarded. You can start a fresh tour at any time.'}</p>
    <button className="primary" onClick={()=>setTour(true)}>{flowDir()==='rtl'?'ابدأ جولة جديدة':'Restart preview'}</button>
  </main>;
  function switchTo(next: typeof mode) {
    if (busy) return;
    setMode(next);
    setError('');
    setNotice('');
    setShow(false);
    setPassword('');
  }
  return (
    <main className={black ? 'gateway gate-black' : glass?'gateway gate-glass':'gateway'}>
      <div className="gate-bar" dir="ltr">
        <div className="wordmark">
          <img src={logo} alt="Kira" />
          <span>WORKSPACE</span>
        </div>
        <Language />
        <div dir={flowDir()} className={'health ' + status} aria-live="polite">
          <i />
          {!configured
            ? trUI('لم يتم الربط')
            : session || status === 'ok'
              ? trUI('الخادم متصل')
              : status === 'checking'
                ? trUI('جارٍ فحص الاتصال')
                : trUI('تعذّر الاتصال، هنعيد الفحص تلقائيًا')}
          {status === 'down' && (
            <button type="button" onClick={() => retry((n) => n + 1)} aria-label={trUI("إعادة فحص الاتصال")}>
              <RefreshCw size={15} />
            </button>
          )}
        </div>
      </div>
      <section className="gate-body">
        <div className="gate-form">
          <span className="folio">
            <b /> KIRA STUDIO
          </span>
          <h1>
            {invited ? trUI('أهلًا بيك في كيرا') : trUI(titles[mode])}
            <em>.</em>
          </h1>
          <p>
            {invited ? (
              <>
                {trUI("اختار كلمة مرور لحسابك")} <bdi>{session?.user.email}</bdi> {trUI("وهتدخل مساحة الفريق مباشرة.")}
              </>
            ) : (
              trUI(descriptions[mode])
            )}
          </p>
          <form onSubmit={submit}>
            {mode !== 'update' && (
              <label>
                {trUI("البريد الإلكتروني")}
                <span className="entry">
                  <Mail size={18} />
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    dir="ltr"
                    placeholder="name@studio.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </span>
              </label>
            )}
            {mode !== 'reset' && (
              <div>
                <div className="gate-between">
                  <label htmlFor="kira-pass">{trUI("كلمة المرور")}</label>
                  {mode === 'login' && (
                    <button type="button" onClick={() => switchTo('reset')}>
                      {trUI("نسيت كلمة المرور؟")}
                    </button>
                  )}
                </div>
                <span className="entry">
                  <KeyRound size={18} />
                  <input
                    id="kira-pass"
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    type={show ? 'text' : 'password'}
                    placeholder="••••••••"
                    required
                    minLength={mode === 'login' ? 1 : 12}
                    dir="ltr"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    aria-label={show ? trUI('إخفاء كلمة المرور') : trUI('عرض كلمة المرور')}
                    onClick={() => setShow((s) => !s)}
                  >
                    {show ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </span>
              </div>
            )}
            {(mode === 'signup' || mode === 'update') && (
              <small className="text-sm leading-relaxed">
                {trUI("١٢ حرفًا على الأقل. عند الحفظ نرسل أول ٥ رموز من بصمة كلمة المرور فقط إلى Pwned Passwords لفحص التسريبات.")}
              </small>
            )}
            {error && (
              <div className="gate-error" role="alert">
                {trUI(error)}
              </div>
            )}
            {notice && <p role="status">{trUI(notice)}</p>}
            <button disabled={busy || !configured} className="gate-submit">
              {busy
                ? trUI('جارٍ المتابعة…')
                : mode === 'signup'
                  ? trUI('إنشاء الحساب')
                  : mode === 'reset'
                    ? trUI('إرسال رابط الاستعادة')
                    : mode === 'update'
                      ? invited
                        ? trUI('حفظ كلمة المرور والدخول')
                        : trUI('حفظ كلمة المرور')
                      : trUI('تسجيل الدخول')}
              <ArrowLeft size={19} />
            </button>
            {mode === 'login' ? (
              <div className="gate-alt">
                {trUI("أول مرة هنا؟")}{' '}
                <button type="button" onClick={() => switchTo('signup')}>
                  {trUI("إنشاء حساب للفريق")}
                </button>
              </div>
            ) : mode === 'update' ? (
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  const result = await supabase?.auth.signOut({ scope: 'local' });
                  if (result?.error) setError(trUI('تعذر تسجيل الخروج. حاول مرة أخرى.'));
                }}
              >
                {trUI("تسجيل الخروج")}
              </button>
            ) : (
              <button type="button" onClick={() => switchTo('login')}>
                {trUI("العودة لتسجيل الدخول")}
              </button>
            )}
          </form>
          {mode === 'login' && (
            <button
              className="try"
              disabled={busy}
              onClick={() => {
                setPassword('');
                setError('');
                setTour(true);
              }}
            >
              <Play size={15} />
              {trUI("جولة تفاعلية")} <span>{trUI("بيانات تجريبية فقط")}</span>
              <ArrowLeft size={16} />
            </button>
          )}
        </div>
        <div className="poster">
          {black ? (
            <>
              <KiraWing poster />
              <div className="gate-art" aria-hidden="true" />
            </>
          ) : (
            <>
              <div className="orbit" />
              <Suspense fallback={null}>
                <Sculpture />
              </Suspense>
            </>
          )}
          <div className="poster-info">
            <span className="folio" dir="ltr">
              KIRA / CRM
            </span>
            <div>
              <h2>{trUI("من أول فكرة لحد التسليم.")}</h2>
              <p>{trUI("عملاء كيرا، مبيعاتك، وشغل الفريق في مكان واحد.")}</p>
            </div>
          </div>
        </div>
      </section>
      <div className="gate-foot">
        <span>
          <ShieldCheck size={15} />
          {trUI("بيانات الشركة متاحة للأعضاء المصرّح لهم فقط")}
        </span>
        <span dir="ltr">KIRA STUDIO © {new Date().getFullYear()}</span>
      </div>
    </main>
  );
}
