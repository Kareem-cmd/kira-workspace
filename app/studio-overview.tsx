import {useId, useState, useMemo} from 'react';
import { ArrowUpRight, ArrowDownRight, ChevronDown, Layers3, Users, FolderOpen, ListChecks, Copy, Sparkles, CalendarPlus, MessagesSquare, CircleCheck, CalendarClock } from 'lucide-react';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {type Row,type Activity,type Member, day, stages} from '@/lib/model';
import {cairoTime} from '@/lib/tasks';
import {activitySeries, priorities, type Priority,type Pulse} from '@/lib/insights';
import {lang as l, t, locale, direction} from '@/lib/locale';
import {shiftDate} from '@/lib/dashboard';
import {Count} from './effects';
import {toast} from 'sonner';
type Open=(r:Row)=>void;
export type Start=(kind:'task'|'note',client:string,seed:Record<string,string>)=>void;
type Props={rows:Row[],activity:Activity[],me:Member,owner:string,scope:Row[],members:Member[],name:(id:string)=>string, open:Open,drill:(s:string,rows:Row[])=>void,start:Start, metrics:boolean,visuals:boolean};
const number=(n:number)=>n.toLocaleString('en-US',{maximumFractionDigits:2});
const cairoDay=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo'});
const stamps=new Map<string,Intl.DateTimeFormat>();
function stamp(date:string){
 const lang=locale();
 if(!stamps.has(lang))stamps.set(lang,new Intl.DateTimeFormat(lang,{day:'numeric',month:'short',timeZone:'Africa/Cairo',numberingSystem:'latn'}));
 return stamps.get(lang)!.format(new Date(date+'T12:00:00Z'));
}
function Micro({n,all,index}:{n:number,all:number,index:number}) {
 const ratio=all?n/all:0;
 if(index===0||index===3)return <svg viewBox="0 0 66 40" width="66" height="40" aria-hidden="true">
  {Array.from({length:21},(_,i)=>{
    const angle=i*Math.PI/20;
    return <line key={i} x1={33-30*Math.cos(angle)} y1={35-30*Math.sin(angle)} x2={33-19*Math.cos(angle)} y2={35-19*Math.sin(angle)} stroke="currentColor" strokeWidth="3" opacity={i<Math.round(21*ratio)?1:.2}/>
  })}<path d={'M33 35l'+(-15*Math.cos(ratio*Math.PI))+' '+(-15*Math.sin(ratio*Math.PI))} stroke="currentColor" strokeWidth="2"/><circle cx={33} cy={35} r={3} fill="currentColor"/></svg>;
 return <svg aria-hidden="true" viewBox="0 0 66 44">{Array.from({length:13},(_,i)=><rect key={i} x={1+i*5} width="3.8" rx="1.4" y={index===1?33-i*2.45:4} height={index===1?8+i*2.45:36} opacity={i<Math.round(ratio*13)?1:.18} fill="currentColor"/>)}</svg>
}
export function Brief({rows,scope,me,owner,members,activity,open,name,drill,start,metrics,visuals}:Props){
 const list=(kind:string)=>rows.filter(r=>r.kind===kind&&(!owner||r.owner===owner));
 const clients=list('client').filter(r=>r.data.status!=='مؤرشف'),deals=list('deal'),projects=list('project');
 const active=projects.filter(r=>r.data.status!=='مكتمل'),opened=deals.filter(r=>!stages.slice(6).includes(r.data.stage));
 const complete=scope.filter(r=>r.data.status==='مكتملة');
 const cards=[
  {title:l('العملاء','Clients'),list:clients,n:clients.filter(r=>r.data.status==='نشط').length,detail:l('نشط','active'),icon:Users},
  ...(me.role==='delivery'?[]:[{title:l('الفرص المفتوحة','Open deals'),list:opened,n:opened.filter(r=>r.data.stage==='تفاوض').length,detail:l('قيد التفاوض','negotiating'),icon:Layers3}]),
  {title:l('المشاريع الجارية','Active projects'),list:active,n:active.filter(r=>r.data.status==='بانتظار العميل').length,detail:l('بانتظار العميل','waiting for client'),icon:FolderOpen},
  {title:l('مهام مكتملة','Tasks completed'),list:complete,n:complete.length,detail:l('من '+scope.length+' مهام','of '+scope.length+' tasks'),icon:ListChecks}
 ];
 const pool=[...scope,...active,...(me.role==='delivery'?[]:opened)];
 return <div className="kx-brief">
 {metrics&&<section className="kx-stats" aria-label={l('مؤشرات العمل','Key metrics')}>{cards.map(({title,list,n,detail,icon:Icon},i)=><button key={title} onClick={()=>drill(title,list)} className={'kx-stat shade-'+i}>
  <span className="kx-stat-head"><Icon size={17}/>{title}<ArrowUpRight className="kx-arrow" size={16}/></span>
  <strong dir="ltr"><Count value={list.length}/></strong><span className="kx-sub">{i===cards.length-1?null:<b>{n}</b>} {detail}</span>
  <Micro index={i} n={n} all={i===cards.length-1?scope.length:list.length}/>
 </button>)}</section>}
 {visuals&&<section className="kx-main">
   <Performance key={owner || 'all'} rows={rows} scope={scope} owner={owner} me={me} events={activity} open={open} drill={drill}/>
   <Priorities commercial={me.role!=='delivery'} pool={pool} members={members} rows={rows} open={open} name={name} start={start}/>
 </section>}
 </div>
}
function curve(vals:number[],maximum:number){
 const pts=vals.map((v,i)=>[i*600/(vals.length-1),146-133*v/maximum]);
 return pts.reduce((s,[x,y],i)=>{if(!i)return 'M'+x+' '+y;const [px,py]=pts[i-1],m=(px+x)/2;return s+' C'+m+' '+py+','+m+' '+y+','+x+' '+y},'');
}
function Performance({rows,events,me,scope,owner,open,drill}: {rows:Row[],events:Activity[],me:Member,scope:Row[],owner:string,open:Open,drill:Props['drill']}){
 const [mode,set]=useState<Pulse>('activity'),[days,period]=useState(7), [hover,focus]=useState<number|null>(null);
 const [currency,choose]=useState('EGP'),[details,show]=useState(false);
 const id=useId().replace(/:/g,''), today=day();
 const payments=useMemo(()=>rows.filter(r=>r.kind==='payment'&&(!owner||r.owner===owner)),[rows,owner]);
 const {points,total,prior}=useMemo(()=>{
   const input=mode==='tasks'?scope:mode==='activity'?[]:[...payments,...rows.filter(r=>r.kind==='document')];
   return activitySeries(input,events,today,days,mode,currency);
 },[rows,payments,scope,events,today,days,mode,currency]);
 const max=Math.max(4,Math.ceil(Math.max(...points.flatMap(p=>[p.value,p.previous]))/4)*4);
 const current=curve(points.map(p=>p.value),max),prev=curve(points.map(p=>p.previous),max);
 const i=hover===null?points.length-1:Math.min(hover,points.length-1),target=points[i],x=100*i/(points.length-1),y=(146-133*target.value/max)/154*100;
 const metric=mode==='activity'?l('حركة','events'):mode==='revenue'?currency:l('مهمة','tasks');
 const comparison=prior?Math.round(100*(total-prior)/prior):null;
 const history=useMemo(()=>details?events.filter(e=>Number.isFinite(Date.parse(e.createdAt))&&cairoDay.format(new Date(e.createdAt))===target.date):[],[details,events,target.date]);
 const showDay=(date=target.date)=>{
   if(mode==='activity'){show(true);return}
   if(mode==='tasks'){drill(stamp(date),scope.filter(r=>r.data.status==='مكتملة'&&r.data.completedOn===date));return}
   const ids=new Set(rows.filter(d=>d.kind==='document'&&d.data.status==='صادر'&&d.data.docKind==='invoice'&&d.data.currency===currency).map(d=>d.id));
   drill(stamp(date),payments.filter(r=>r.data.date===date&&ids.has(r.data.documentId)));
 };
 return <article className="kx-chart kx-box">
 <div className="kx-row">
  <label className="kx-filter kx-measure"><select aria-label={l('المؤشر','Metric')} value={mode} onChange={e=>{set(e.target.value as Pulse);focus(null)}}><option value="activity">{owner?l('نشاط المسؤول','Owner activity'):l('نشاط الفريق','Team activity')}</option><option value="tasks">{l('المهام المنجزة','Tasks completed')}</option>{(me.role==='admin'||me.role==='finance')&&<option value="revenue">{l('تحصيل الفواتير','Invoice payments')}</option>}</select><ChevronDown size={14}/></label>
  {mode==='revenue'&&<select className="kx-currency" aria-label={l('العملة','Currency')} value={currency} onChange={e=>choose(e.target.value)}>{['EGP','SAR','USD','AED'].map(c=><option key={c}>{c}</option>)}</select>}
  <label className="kx-filter"><CalendarClock size={14}/><select aria-label={l('فترة التحليل','Date range')} value={days} onChange={e=>{period(+e.target.value);focus(null)}}>{[7,14,30].map(n=><option key={n} value={n}>{l('آخر '+n+' يوم','Last '+n+' days')}</option>)}</select><ChevronDown size={14}/></label>
 </div>
 <div className="kx-sum"><strong dir="ltr">{number(total)}</strong><span>{metric}</span>
 {comparison!==null&&<small dir="ltr" className={comparison>=0?'kx-positive':'kx-negative'}>{comparison>=0?<ArrowUpRight size={14}/>:<ArrowDownRight size={14}/>}{Math.abs(comparison)}%</small>}
 <span className="kx-legend">{l('الفترة السابقة','Previous period')} <b>{number(prior)}</b></span></div>
 <div className="kx-plot" dir="ltr">
 <div className="kx-axis">{[4,3,2,1,0].map(n=><span key={n}>{Intl.NumberFormat('en',{notation:'compact'}).format(n*max/4)}</span>)}</div>
 <div className="kx-curves" onMouseLeave={()=>{if(!details)focus(null)}}>
 <svg viewBox="0 0 600 154" preserveAspectRatio="none" aria-hidden="true">
 <defs><linearGradient id={id} x1="0%" x2="0%" y1="0%" y2="100%"><stop offset="0%" stopColor="currentColor" stopOpacity=".29"/><stop offset="100%" stopColor="currentColor" stopOpacity=".01"/></linearGradient></defs>
 {[13,46.25,79.5,112.75,146].map(v=><line key={v} x1="0" x2="600" y1={v} y2={v} stroke="var(--line)" strokeDasharray="4 4"/>)}
 <path d={current+' L600 146 L0 146Z'} fill={'url(#'+id+')'}/>
 <path d={prev} stroke="var(--past)" strokeDasharray="5 5" fill="none" strokeWidth={1.9} vectorEffect="non-scaling-stroke"/>
 <path d={current} pathLength="1" className="kx-trace" key={mode+days} fill="none" stroke="currentColor" strokeWidth={3} vectorEffect="non-scaling-stroke"/>
 </svg>
 <i className="kx-guide" style={{left:x+'%',top:y+'%'}}/>
 {hover!==null&&<div className={'kx-tooltip '+(x>70?'kx-end':x<30?'kx-start':'')} style={{left:x+'%',top:y+'%'}}><b>{stamp(target.date)}</b><span>{number(target.value)} {metric}</span><small>{l('السابق','Prior')} · {number(target.previous)}</small></div>}
 {points.map((p,j)=><button type="button" key={p.date} aria-label={stamp(p.date)+' · '+p.value+' '+metric} onFocus={()=>focus(j)} onMouseEnter={()=>focus(j)} onClick={()=>{focus(j);showDay(p.date)}} style={{left:Math.max(0,(j-.5)*100/(days-1))+'%',width:(j===0||j===days-1?50:100)/(days-1)+'%'}} />)}
 <div className="kx-ticks">{points.filter((_,j)=>j%(days===7?1:days===14?2:5)===0||j===points.length-1).map(p=><span key={p.date}>{days===7?new Date(p.date+'T12:00Z').toLocaleString(locale(),{weekday:'short'}):p.date.slice(8)}</span>)}</div>
 </div></div>
 <footer className="kx-summary"><span>{mode==='activity'?l('حسب آخر 500 حركة متاحة','Latest 500 visible events'):mode==='tasks'?l('حسب تاريخ الإنجاز المسجّل','Based on recorded completion dates'):l('الدفعات المسجلة فقط','Recorded payments only')}</span><button onClick={()=>showDay()}>{l('تفاصيل اليوم','Day details')}<ArrowUpRight size={14}/></button></footer>
 <Dialog open={details} onOpenChange={show}><DialogContent dir={direction()} className="race-dialog kx-modal"><DialogTitle>{l('سجل النشاط','Activity history')}</DialogTitle><DialogDescription>{stamp(target.date)} · {history.length}</DialogDescription>{!history.length&&<p>{l('لا يوجد نشاط مسجل','No activity recorded')}</p>}{history.map(a=>{const client=rows.find(r=>r.id===a.clientId);return <button className="kx-event" key={a.id} disabled={!client} onClick={()=>{show(false);if(client)open(client)}}><span>{t(a.message)}<small>{client?.data.name}</small></span><time>{new Date(a.createdAt).toLocaleTimeString(locale(),{timeZone:'Africa/Cairo',hour:'2-digit',minute:'2-digit'})}</time></button>})}</DialogContent></Dialog>
 </article>
}
function Priorities({pool,rows,open,name,start,members,commercial}:{commercial:boolean,pool:Row[],rows:Row[],open:Open,name:Props['name'],start:Start,members:Member[]}){
 const today=day(),[selected,pick]=useState(''),[type,set]=useState(''),[all,more]=useState(false);
 const items=priorities(pool,today,cairoTime()).filter(p=>!type||p.row.kind===type);
 const label={overdue:l('متأخر','Overdue'),waiting:l('بانتظار العميل','Awaiting client'),urgent:l('عاجل','Urgent'),review:l('للمراجعة','Review'),stale:l('متابعة','Follow up'),today:l('اليوم','Today'),next:l('قادم','Upcoming')};
 const picked=items.find(item=>item.row.id===selected);
 const lines=(n:number)=><div className="kx-actions">{items.slice(0,n).map(({row,reason})=>
 <button key={row.id} onClick={()=>{pick(row.id);more(false)}}>
  <i className={'kx-symbol kx-'+row.kind}>{row.kind==='task'?<ListChecks size={18}/>:row.kind==='project'?<FolderOpen size={17}/>:<Layers3 size={16}/>}</i>
  <span><b>{row.data.title}</b><small><bdi>{row.clientId?name(row.clientId):members.find(m=>m.email===row.owner)?.name}</bdi>{row.data.due&&<> · <bdi>{stamp(row.data.due)}</bdi></>}</small></span>
  <small className={'kx-flag '+reason}>{label[reason]}</small></button>)}</div>;
 return <article className="kx-box kx-focus">
 <div className="kx-row"><h2><Sparkles size={18}/>{l('أولوياتك','Up next')}</h2><label className="kx-filter"><select aria-label={l('فلتر الأولويات','Priority filter')} value={type} onChange={e=>set(e.target.value)}><option value="">{l('الكل','All')}</option><option value="task">{l('المهام','Tasks')}</option>{commercial&&<option value="deal">{l('المبيعات','Sales')}</option>}<option value="project">{l('المشاريع','Projects')}</option></select><ChevronDown size={14}/></label></div>
 {lines(4)}
 {!items.length&&<div className="kx-zero"><CircleCheck/>{l('لا توجد أولويات معلّقة','You’re all caught up')}</div>}
 <button className="kx-all" onClick={()=>more(true)}>{l('كل المتابعات','All follow-ups')} · {items.length} <ArrowUpRight size={16}/></button>
 <Dialog open={all} onOpenChange={more}><DialogContent dir={direction()} className="race-dialog kx-modal"><DialogTitle>{l('المتابعات','Follow-ups')}</DialogTitle><DialogDescription>{l('حسب التأخير والحالة والموعد','Sorted by urgency, status and due date')}</DialogDescription>{lines(items.length)}</DialogContent></Dialog>
 {picked&&<Followup key={selected} item={picked} rows={rows} open={open} close={()=>pick('')} start={start} reason={label[picked.reason]} />}
 </article>
}
function Followup({item,rows,open,start,close,reason}:{item:Priority,rows:Row[],open:Open,start:Start,close:()=>void,reason:string}){
 const {row:r}=item;
 const client=rows.find(c=>c.id===r.clientId&&c.kind==='client');
 const last=rows.filter(n=>n.kind==='note'&&n.clientId===r.clientId&&r.clientId).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))[0];
 const next=r.data.nextAction||({review:l('راجع العمل وسجّل قرارك','Review the work and record your decision'),waiting:l('اطلب ملاحظات العميل','Ask for client feedback'),overdue:l('راجع سبب التأخير وحدّد موعدًا جديدًا','Check the delay and agree a new date'),stale:l('حدّد الخطوة التالية وموعد المتابعة','Plan a next step and a follow-up date')} as Record<string,string>)[item.reason]||l('راجع التسليم مع المسؤول','Check delivery with the owner');
 const [draft,write]=useState(l('أهلًا '+(client?.data.contact||client?.data.name||'')+'، بنتابع معاك بخصوص '+r.data.title+'، '+(item.reason==='waiting'?'ممكن تشاركنا ملاحظاتك علشان نكمل؟':'ممكن تحدد لنا ميعاد مناسب لمناقشة الخطوة الجاية؟'),'Hi '+(client?.data.contact||client?.data.name||'')+', checking in about '+r.data.title+'. '+(item.reason==='waiting'?'Could you share your feedback so we can move forward?':'When would be a good time to discuss the next step?')));
 return <Dialog open onOpenChange={v=>{if(!v)close()}}><DialogContent className="race-dialog kx-modal" dir={direction()}>
  <DialogTitle>{r.data.title}</DialogTitle><DialogDescription>{client?.data.name} · {reason} {r.data.due&&' · '+stamp(r.data.due)}</DialogDescription>
  <p className="kx-tip"><Sparkles size={16}/>{next}</p>
  {last&&<div className="kx-log"><small>{l('آخر تواصل','Last contact')} · {stamp(last.updatedAt.slice(0,10))}</small><b>{last.data.title}</b><p>{last.data.body}</p></div>}
  {client&&<><label>{l('مسودة للعميل · راجعها قبل النسخ','Client draft · review before copying')}<textarea value={draft} onChange={e=>write(e.target.value)} rows={4}/></label>
   <div className="kx-buttons"><button disabled={!draft.trim()} onClick={async()=>{try{await navigator.clipboard.writeText(draft);toast.success(l('تم نسخ المسودة','Draft copied'))}catch{toast.error(l('انسخ النص يدويًا','Select and copy the text'))}}}><Copy size={15}/>{l('نسخ','Copy')}</button><button onClick={()=>{close();start('note',client.id,{title:r.data.title,body:draft})}}><MessagesSquare size={15}/>{l('تسجيل تواصل','Log interaction')}</button></div></>}
  <div className="kx-buttons"><button onClick={()=>{close();start('task',r.clientId,{title:next+' · '+r.data.title,due:shiftDate(day(),1),projectId:r.kind==='project'?r.id:r.data.projectId||''})}}><CalendarPlus size={16}/>{l('متابعة غدًا','Follow up tomorrow')}</button><button className="primary" onClick={()=>{close();open(r)}}>{l('فتح التفاصيل','Open details')} <ArrowUpRight size={15}/></button></div>
 </DialogContent></Dialog>
}
