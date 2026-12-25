import { useEffect, useState } from 'react';
import {
  Copy,
  Link2,
  Link2Off,
  ShieldCheck,
  RotateCw,
  Printer,
  FolderKanban,
  FileText,
} from 'lucide-react';
import { asset, supabase } from '@/lib/supabase';
import { docKinds, money, totals, type Row } from '@/lib/model';
import { type Act, type Share, localDate } from '@/lib/operations';
import { toast } from 'sonner';

export function Publish({
  client,
  rows,
  share,
  act,
  tour,
}: {
  client: Row;
  rows: Row[];
  share?: Share;
  act: Act;
  tour: boolean;
}) {
  const choices = rows.filter(
    (r) =>
      r.clientId === client.id &&
      (r.kind === 'project' || (r.kind === 'document' && r.data.status === 'صادر')),
  );
  const [selection, select] = useState<string[]>(
    share?.selection.filter((id) => choices.some((r) => r.id === id)) || [],
  );
  const [message, write] = useState(share?.message || ''),
    [days, choose] = useState(7),
    [url, setUrl] = useState(''),
    [busy, wait] = useState(false),
    [error, fail] = useState('');
  const [confirm, ask] = useState('');
  async function run(action: string) {
    if (busy) return;
    if (share && confirm !== action) {
      ask(action);
      return;
    }
    wait(true);
    fail('');
    try {
      const result = await act(action, { id: client.id, selection, days, text: message });
      setUrl(result.key ? location.origin + location.pathname + '#portal=' + result.key : '');
      ask('');
      toast.success(result.key ? 'تم إنشاء الرابط. انسخه قبل إغلاق الملف.' : 'تم إلغاء الوصول');
    } catch (e: any) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <section className="op-share">
      <h3>
        <ShieldCheck size={18} />
        بوابة العميل
      </h3>
      <p>
        أي شخص معاه الرابط يقدر يقرأ الاختيارات دي لحد انتهاء الصلاحية أو إلغاء الرابط. ما تشاركش بيانات
        داخلية.
      </p>
      {share && <strong>الرابط الحالي متاح حتى {localDate(share.until)}</strong>}
      {client.data.status === 'مؤرشف' ? (
        <p>العميل مؤرشف.</p>
      ) : choices.length ? (
        <>
          <div className="op-options">
            {choices.map((r) => (
              <label key={r.id}>
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={selection.includes(r.id)}
                  onChange={(e) =>
                    select(e.target.checked ? [...selection, r.id] : selection.filter((x) => x !== r.id))
                  }
                />
                <span>
                  {r.kind === 'project' ? 'مشروع' : docKinds[r.data.docKind as keyof typeof docKinds]} ·{' '}
                  {r.data.title}
                </span>
                <small>{r.data.number || r.data.status}</small>
              </label>
            ))}
          </div>
          <textarea
            className="op-message"
            aria-label="رسالة للعميل"
            placeholder="رسالة تظهر للعميل فقط…"
            maxLength={600}
            rows={3}
            value={message}
            onChange={(e) => write(e.target.value)}
          />
          <label>
            صلاحية الرابط{' '}
            <select value={days} onChange={(e) => choose(Number(e.target.value))}>
              {[1, 7, 14, 30].map((n) => (
                <option key={n} value={n}>
                  {n} يوم
                </option>
              ))}
            </select>
          </label>
        </>
      ) : (
        <p>أضف مشروعًا أو أصدر مستندًا لهذا العميل الأول.</p>
      )}
      <div className="op-actions">
        <button
          className="primary"
          disabled={tour || busy || !selection.length || client.data.status === 'مؤرشف'}
          onClick={() => void run('share')}
        >
          <Link2 size={15} />
          {confirm === 'share'
            ? 'تأكيد إبطال الرابط السابق'
            : share
              ? 'تحديث وإصدار رابط جديد'
              : 'إنشاء رابط خاص'}
        </button>
        {share && (
          <button className="secondary" disabled={busy} onClick={() => void run('revoke')}>
            <Link2Off size={15} />
            {confirm === 'revoke' ? 'تأكيد إلغاء الرابط' : 'إلغاء الرابط'}
          </button>
        )}
      </div>
      {tour && <p>إنشاء الروابط متاح للمدير في المساحة الحقيقية فقط.</p>}
      {url && (
        <div className="op-share-url">
          <input
            dir="ltr"
            readOnly
            value={url}
            aria-label="رابط بوابة العميل"
            onFocus={(e) => e.target.select()}
          />
          <button
            className="secondary"
            onClick={() =>
              void navigator.clipboard
                .writeText(url)
                .then(() => toast.success('اتنسخ الرابط'))
                .catch(() => fail('انسخ الرابط يدويًا.'))
            }
          >
            <Copy size={15} />
            نسخ
          </button>
          <a rel="noopener noreferrer" target="_blank" href={url}>
            معاينة
          </a>
        </div>
      )}
      {error && (
        <p role="alert" className="late">
          {error}
        </p>
      )}
    </section>
  );
}
type SharedItem = {
  title: string;
  type: 'project' | keyof typeof docKinds;
  status: string;
  done: number;
  total: number;
  due?: string;
  date?: string;
  number?: string;
  currency?: string;
  scope?: string;
  terms?: string;
  items?: { name: string; details: string; qty: string; price: string }[];
};
type PublicView = { name: string; message: string; until: string; items: SharedItem[] };
export default function Portal({ token }: { token: string }) {
  const [data, put] = useState<PublicView | null>(null),
    [loading, wait] = useState(true),
    [error, fail] = useState(''),
    [revision, reload] = useState(0);
  useEffect(() => {
    document.documentElement.dataset.kiraTheme = 'rose';
    let active = true;
    let counter = 0;
    async function load() {
      const n = ++counter;
      try {
        if (!supabase || !/^[a-f0-9]{64}$/.test(token)) throw Error('الرابط غير صحيح.');
        const { data, error } = await supabase
          .rpc('kira_portal', { k: token })
          .abortSignal(AbortSignal.timeout(14000));
        if (error) throw Error('تعذّر الاتصال. أعد المحاولة.');
        if (!data) throw Error('الرابط منتهي أو اتلغى. اطلب رابطًا جديدًا من كيرا.');
        if (active && n === counter) {
          put(data);
          fail('');
        }
      } catch (e: any) {
        if (active && n === counter) {
          put(null);
          fail(e.message);
        }
      } finally {
        if (active && n === counter) wait(false);
      }
    }
    void load();
    const tick = setInterval(() => {
      if (!document.hidden) void load();
    }, 45000);
    const refresh = () => {
      if (!document.hidden) void load();
    };
    document.addEventListener('visibilitychange', refresh);
    return () => {
      active = false;
      clearInterval(tick);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [token, revision]);
  return (
    <main className="op-portal" dir="rtl">
      <header>
        <img src={asset('kira-logo.webp')} alt="Kira Studio" />
        <span>بوابة العميل</span>
        <button aria-label="تحديث" onClick={() => reload((n) => n + 1)}>
          <RotateCw size={17} />
        </button>
        {data && (
          <button aria-label="طباعة" onClick={() => window.print()}>
            <Printer size={17} />
          </button>
        )}
      </header>
      {loading ? (
        <p>جارٍ فتح البوابة…</p>
      ) : error ? (
        <p role="alert">{error}</p>
      ) : (
        data && (
          <>
            <section className="op-intro">
              <small>KIRA / CLIENT ACCESS</small>
              <h1>{data.name}</h1>
              <p>{data.message}</p>
              <small>قراءة فقط · الرابط متاح حتى {localDate(data.until)} بتوقيت القاهرة</small>
            </section>
            {data.items.map((item, i) => {
              const project = item.type === 'project',
                pct = item.total
                  ? Math.round((item.done / item.total) * 100)
                  : item.status === 'مكتمل'
                    ? 100
                    : 0;
              return (
                <article key={i}>
                  <div className="op-type">
                    {project ? <FolderKanban size={18} /> : <FileText size={18} />}
                    {item.type === 'project' ? 'مشروع' : docKinds[item.type]} {item.number}
                  </div>
                  <h2>{item.title}</h2>
                  <p>
                    {item.status} {item.date && ' · ' + item.date} {item.due && ' · الموعد ' + item.due}
                  </p>
                  {project ? (
                    <>
                      <progress max="100" value={pct} />
                      <strong>
                        {pct}%{' '}
                        {item.total ? ' · ' + item.done + ' من ' + item.total + ' مهام مكتملة' : ''}
                      </strong>
                    </>
                  ) : (
                    <>
                      <p>{item.scope}</p>
                      {item.items?.map((line, j) => (
                        <div className="op-line" key={j}>
                          <span>
                            {line.name}
                            <small>{line.details}</small>
                          </span>
                          <bdi>
                            {line.qty} × {money(Number(line.price), item.currency)}
                          </bdi>
                        </div>
                      ))}
                      <div className="op-line">
                        <b>الإجمالي بعد الخصم والضريبة</b>
                        <strong>{money(totals(item).total, item.currency)}</strong>
                      </div>
                      <p>{item.terms}</p>
                    </>
                  )}
                </article>
              );
            })}
          </>
        )
      )}
    </main>
  );
}
