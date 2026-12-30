import {watchChanges} from './live';
import {readTheme} from '@/lib/theme';
import { t as trUI } from '@/lib/locale';
import {previewClient,shareable,type PublicView} from '@/lib/portal-view';
import {progress} from '@/lib/insights';
import {Language} from './language';
import {lang as l,t,direction,locale,useLanguage} from '@/lib/locale';
import {Eye,ArrowUpRight,Search, ChevronDown, CalendarDays,LockKeyhole} from 'lucide-react';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog';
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
  const choices = shareable(rows,client);
  const [preview,showPreview]=useState(false);
  const [selection, select] = useState<string[]>(
    share?.selection.filter((id) => choices.some((r) => r.id === id)) || (tour?choices.filter(r=>r.kind==='project').map(r=>r.id):[]),
  );
  const [message, write] = useState(share?.message || ''),
    [days, choose] = useState(7),
    [url, setUrl] = useState(''),
    [busy, wait] = useState(false),
    [error, fail] = useState('');
  const [confirm, ask] = useState('');
  async function run(action: string) {
    if (busy || tour) return;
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
      toast.success(trUI(result.key ? 'تم إنشاء الرابط. انسخه قبل إغلاق الملف.' : 'تم إلغاء الوصول'));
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
        {trUI("بوابة العميل")}
      </h3>
      <p>
        {trUI("أي شخص معاه الرابط يقدر يقرأ الاختيارات دي لحد انتهاء الصلاحية أو إلغاء الرابط. ما تشاركش بيانات داخلية.")}
      </p>
      {share && <strong>{trUI("الرابط الحالي متاح حتى")} {localDate(share.until)}</strong>}
      {client.data.status === 'مؤرشف' ? (
        <p>{trUI("العميل مؤرشف.")}</p>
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
                  {r.kind === 'project' ? trUI('مشروع') : trUI(docKinds[r.data.docKind as keyof typeof docKinds])} ·{' '}
                  {r.data.title}
                </span>
                <small>{r.data.number || trUI(r.data.status)}</small>
              </label>
            ))}
          </div>
          <textarea
            className="op-message"
            aria-label={trUI("رسالة للعميل")}
            placeholder={trUI("رسالة تظهر للعميل فقط…")}
            maxLength={600}
            rows={3}
            value={message}
            onChange={(e) => write(e.target.value)}
          />
          <label>
            {trUI("صلاحية الرابط")}{' '}
            <select value={days} onChange={(e) => choose(Number(e.target.value))}>
              {[1, 7, 14, 30].map((n) => (
                <option key={n} value={n}>
                  {n} {l("يوم",n===1?"day":"days")}
                </option>
              ))}
            </select>
          </label>
        </>
      ) : (
        <p>{trUI("أضف مشروعًا أو أصدر مستندًا لهذا العميل الأول.")}</p>
      )}
      <div className="op-actions">
        <button className="secondary kx-see" disabled={!selection.some(id=>choices.some(r=>r.id===id))} onClick={()=>showPreview(true)}><Eye size={16}/>{l('معاينة كعميل','Preview as client')}</button>
        <Dialog open={preview} onOpenChange={showPreview}><DialogContent dir={direction()} className="kx-preview">
          <DialogTitle className="sr-only">{l('معاينة كعميل','Preview as client')}</DialogTitle>
          <DialogDescription>{l('معاينة خاصة · لم يتم إرسال شيء','Private preview · Nothing has been sent')}</DialogDescription>
          <ClientPage data={previewClient(rows,client,selection,message,new Date(Date.now()+days*86400000).toISOString())} draft/>
        </DialogContent></Dialog>
        <button
          className="primary"
          disabled={tour || busy || !selection.length || client.data.status === 'مؤرشف'}
          onClick={() => void run('share')}
        >
          <Link2 size={15} />
          {confirm === 'share'
            ? trUI('تأكيد إبطال الرابط السابق')
            : share
              ? trUI('تحديث وإصدار رابط جديد')
              : trUI('إنشاء رابط خاص')}
        </button>
        {share && (
          <button className="secondary" disabled={busy} onClick={() => void run('revoke')}>
            <Link2Off size={15} />
            {confirm === 'revoke' ? trUI('تأكيد إلغاء الرابط') : trUI('إلغاء الرابط')}
          </button>
        )}
      </div>
      {tour && <p>{trUI("إنشاء الروابط متاح للمدير في المساحة الحقيقية فقط.")}</p>}
      {url && (
        <div className="op-share-url">
          <input
            dir="ltr"
            readOnly
            value={url}
            aria-label={trUI("رابط بوابة العميل")}
            onFocus={(e) => e.target.select()}
          />
          <button
            className="secondary"
            onClick={() =>
              void navigator.clipboard
                .writeText(url)
                .then(() => toast.success(trUI('اتنسخ الرابط')))
                .catch(() => fail(trUI('انسخ الرابط يدويًا.')))
            }
          >
            <Copy size={15} />
            {trUI("نسخ")}
          </button>
          <a rel="noopener noreferrer" target="_blank" href={url}>
            {trUI("معاينة")}
          </a>
        </div>
      )}
      {error && (
        <p role="alert" className="late">
          {trUI(error)}
        </p>
      )}
    </section>
  );
}
export default function Portal({ token }: { token: string }) {
  const sample = import.meta.env.VITE_KIRA_PREVIEW==='1' && token==='preview';
  const [data, put] = useState<PublicView | null>(null),
    [loading, wait] = useState(true),
    [error, fail] = useState(''),
    [revision, reload] = useState(0);
  const signal=data?.signal;
  const until=data?.until;
  useEffect(()=>{
    if(sample||!signal||!/^[a-f0-9-]{36}$/.test(signal))return;
    return watchChanges('kira:portal:'+signal,()=>reload(n=>n+1));
  },[signal,token,sample]);
  useEffect(()=>{
    if(sample||!until)return;
    const deadline=Date.parse(until);
    let timeout:number;
    function expire(){
      const remaining=deadline-Date.now();
      if(remaining>0)timeout=window.setTimeout(expire,Math.min(remaining,2147483647));
      else {put(null);fail(trUI('الرابط منتهي أو اتلغى. اطلب رابطًا جديدًا من كيرا.'))}
    }
    expire();
    return ()=>clearTimeout(timeout);
  },[until,sample]);
  useEffect(() => {
    document.documentElement.dataset.kiraTheme = readTheme()==='glass-night'?'glass-night':'glass';
    let active = true;
    const abort = new AbortController();
    const deadline=window.setTimeout(()=>abort.abort(),14000);
    let counter = 0;
    async function load() {
      const n = ++counter;
      try {
        if (sample) {
          const { createTour }=await import('@/lib/tour');
          const { rows }=await createTour().readWorkspace();
          const client=rows.find(r=>r.kind==='client')!;
          const selection=shareable(rows,client).map(r=>r.id);
          if(active && n===counter) put(previewClient(rows,client,selection,'',new Date(Date.now()+7*86400000).toISOString()));
          return;
        }
        if (!supabase || !/^[a-f0-9]{64}$/.test(token)) throw Error(trUI('الرابط غير صحيح.'));
        const { data, error } = await supabase
          .rpc('kira_portal', { k: token })
          .abortSignal(abort.signal);
        if (error) throw Error(trUI('تعذّر الاتصال. أعد المحاولة.'));
        if (!data) throw Error(trUI('الرابط منتهي أو اتلغى. اطلب رابطًا جديدًا من كيرا.'));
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
    return () => {
      active=false;
      clearTimeout(deadline);
      abort.abort();
    };
  }, [token, revision]);
  useEffect(()=>{
    if(signal||sample||!error||error!==trUI('تعذّر الاتصال. أعد المحاولة.')||!/^[a-f0-9]{64}$/.test(token))return;
    const retry=()=>{if(navigator.onLine&&!document.hidden)reload(n=>n+1)};
    const tick=setInterval(retry,20000);
    window.addEventListener('online',retry);
    return ()=>{clearInterval(tick);window.removeEventListener('online',retry)};
  },[token,signal,sample,error]);
  useLanguage();
  return <main className="kx-public" dir={direction()}>
    <header><img src={asset('kira-logo.webp')} alt="Kira Studio"/><strong>{l('بوابة العميل','Client portal')}</strong><Language/>
    <button aria-label={l('تحديث','Refresh')} onClick={()=>reload(n=>n+1)}><RotateCw size={16}/></button>
    {data&&<button aria-label={l('طباعة','Print')} onClick={()=>window.print()}><Printer size={16}/></button>}</header>
    {sample&&<p className="kx-sample-flag">{l('معاينة للعميل ببيانات تجريبية','Client preview with sample data')}</p>}
    {loading?<p>{l('جارٍ فتح البوابة…','Opening portal…')}</p>:error?<p role="alert">{t(error)}</p>:data&&<ClientPage data={data} draft={sample}/>}
  </main>
}

function ClientPage({data,draft=false}:{data:PublicView,draft?:boolean}){
 const projects=data.items.filter(r=>r.type==='project'), docs=data.items.filter(r=>r.type!=='project');
 const done=projects.reduce((n,p)=>n+(p.done||0),0),total=projects.reduce((n,p)=>n+(p.total||0),0);
 const next=projects.filter(p=>p.status!=='مكتمل'&&p.due).map(p=>p.due!).sort()[0];
 const [tab,setTab]=useState('projects');
 const projectsOpen=!!projects.length&&(!docs.length||tab==='projects');
 const date=(s:string)=>new Date(s+'T12:00Z').toLocaleDateString(locale(),{month:'long',day:'numeric',year:'numeric',timeZone:'Africa/Cairo'});
 return <section className="kx-customer">
  <div className="kx-welcome"><small>KIRA / {l('مساحة العميل','CLIENT SPACE')}</small><h1>{data.name}</h1>{data.message&&<p>{data.message}</p>}
    <small><LockKeyhole size={13}/>{l('قراءة فقط','Read only')} · {draft?l('انتهاء متوقع','Estimated expiry'):l('متاح حتى','Valid until')} {localDate(data.until)} · {l('القاهرة','Cairo')}</small>
  </div>
  {projects.length>0&&<div className="kx-pstats"><div><small>{l('المشاريع','Projects')}</small><b>{projects.length}</b></div><div><small>{l('مهام مكتملة','Tasks complete')}</small><b dir="ltr">{done} / {total}</b></div><div><small>{l('أقرب تسليم','Next delivery')}</small><b>{next?date(next):'—'}</b></div></div>}
  {(projects.length>0&&docs.length>0)&&<nav className="kx-pnav">
    <button aria-pressed={projectsOpen} onClick={()=>setTab('projects')}>{l('تقدّم المشاريع','Project progress')} · {projects.length}</button>
    <button aria-pressed={!projectsOpen} onClick={()=>setTab('docs')}>{l('المستندات','Documents')} · {docs.length}</button>
  </nav>}
  {!data.items.length&&<p>{l('لا توجد عناصر مشتركة الآن.','Nothing is shared right now.')}</p>}
  {projectsOpen?projects.map((p,i)=>{
    const pct=progress(p.done||0,p.total||0,p.status);
    return <article key={i} className="kx-delivery">
     <div className="kx-row"><h2><FolderKanban size={19}/>{p.title}</h2><span className="kx-flag">{t(p.status)}</span></div>
     <p><CalendarDays size={15}/>{p.due?l('موعد التسليم','Delivery')+' · '+date(p.due):l('لم يُحدّد موعد التسليم','Delivery date pending')}</p>
     <div className="kx-track"><progress max="100" value={pct} aria-label={p.title}/><strong>{pct}%</strong></div>
     <small>{p.total? p.done+l(' من ',' of ')+p.total+l(' مهام مكتملة',' tasks complete'):l('لا توجد مهام مسجلة','No tasks recorded')}</small>
     {p.status==='بانتظار العميل'&&<div className="kx-tip">{l('في انتظار ملاحظاتك للمتابعة.','Your feedback is needed to continue.')}</div>}
    </article>}) :docs.map((item,i)=><details key={i} className="kx-delivery"><summary><FileText size={17}/><span>{item.type!=='project'&&t(docKinds[item.type])} · {item.number}<b>{item.title}</b></span><ChevronDown size={17}/></summary>
    <p>{item.date&&date(item.date)} {item.due&&l(' · الاستحقاق ',' · Due ')+date(item.due)}</p>
    <p>{item.scope}</p>{item.items?.map((line,j)=><div key={j} className="kx-line"><span>{line.name}<small>{line.details}</small></span><bdi>{line.qty} × {money(+line.price,item.currency)}</bdi></div>)}
    <div className="kx-line"><b>{l('الإجمالي بعد الخصم والضريبة','Total after discount and tax')}</b><strong>{money(totals({...item,items:item.items||[]}).total,item.currency)}</strong></div><p>{item.terms}</p>
   </details>)}
 </section>
}

export function PortalHub({clients,rows,shares,act,tour}:{clients:Row[],rows:Row[],shares:Share[],act:Act,tour:boolean}){
 const [q,search]=useState(''),[active,select]=useState(''),[filter,set]=useState('all');
 const visible=clients.filter(c=>c.data.status!=='مؤرشف').map(c=>({c,items:shareable(rows,c),share:shares.find(s=>s.client===c.id&&Date.parse(s.until)>Date.now())})).filter(({c,share,items})=>c.data.name.toLowerCase().includes(q.trim().toLowerCase())&&(filter==='all'||(filter==='live'?share:items.length&&!share))).sort((a,b)=>Number(!!b.share)-Number(!!a.share)||Number(!!b.items.length)-Number(!!a.items.length));
 const current=visible.find(x=>x.c.id===active)||visible[0];
 return <div className="kx-hub">
  <section className="kx-box"><div className="kx-row kx-jfilters"><label className="kx-search"><Search size={16}/><input type="search" value={q} onChange={e=>search(e.target.value)} placeholder={l('ابحث عن عميل','Find a client')} aria-label={l('بحث العملاء','Search clients')}/></label><label className="kx-filter"><select aria-label={l('حالة المشاركة','Sharing status')} value={filter} onChange={e=>set(e.target.value)}><option value="all">{l('الكل','All')}</option><option value="live">{l('رابط نشط','Shared')}</option><option value="new">{l('جاهز للمشاركة','Ready')}</option></select><ChevronDown size={15}/></label></div>
  <div className="kx-people">{visible.map(({c,items,share})=><button key={c.id} aria-pressed={current.c.id===c.id} onClick={()=>select(c.id)}>
  <i className="kx-symbol">{c.data.name.slice(0,2)}</i><span>{c.data.name}<small>{items.length} {l('عناصر متاحة',items.length===1?'available item':'available items')}</small></span>{share?<span className="kx-flag">{l('نشط','Live')}</span>:<ArrowUpRight size={15}/>}</button>)}</div>
  {!visible.length&&<p>{l('لا توجد نتائج','No matches')}</p>}</section>
  {current&&<section className="kx-box kx-sharing"><div className="kx-row"><h2>{current.c.data.name}</h2><LockKeyhole size={17}/></div>
   <Publish key={current.c.id} client={current.c} rows={rows} act={act} tour={tour} share={current.share}/></section>}
 </div>
}
