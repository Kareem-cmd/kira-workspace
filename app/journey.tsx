import {useState} from 'react';
import {ArrowUpRight,Clock3,FolderOpen, Search,ChevronDown, FileText, ListFilter, BadgeCheck,Contact, Layers3} from 'lucide-react';
import {type Row,type Member, day,stages} from '@/lib/model';
import {projectProgress} from '@/lib/insights';
import {overdue,cairoTime} from '@/lib/tasks';
import {lang as l,t,locale} from '@/lib/locale';
type Props={rows:Row[],members:Member[],open:(r:Row)=>void,financial:boolean};
export function Journey({rows,members,open,financial,clientId}:{clientId?:string}&Props){
 const [q,search]=useState(''),[client,select]=useState(''),[filter,change]=useState(''),[source,choose]=useState(''),[limit,more]=useState(7);
 const clients=rows.filter(r=>r.kind==='client'&&r.data.status!=='مؤرشف'&&(!clientId||r.id===clientId));
 const sources=Array.from(new Set<string>(clients.map(r=>r.data.source).filter(Boolean)));
 const records=new Map<string,Row[]>();
 for (const row of rows) {
   if(!row.clientId)continue;
   const group=records.get(row.clientId)??[];
   group.push(row);
   records.set(row.clientId,group);
 }
 const today=day(),now=cairoTime();
 const groups=clients.map(c=>{
   const data=records.get(c.id)||[];
   const projects=data.filter(r=>r.kind==='project');
   const docs=data.filter(r=>r.kind==='document');
   const deals=financial?data.filter(r=>r.kind==='deal'):[];
   const tasks=data.filter(r=>r.kind==='task'&&r.data.status!=='مكتملة');
   const notes=data.filter(r=>r.kind==='note');
   const active=projects.find(p=>p.data.status==='بانتظار العميل')||projects.find(p=>p.data.status!=='مكتمل')||projects[0];
   const pending=projects.some(p=>p.data.status==='بانتظار العميل');
   const sent=docs.filter(d=>d.data.status==='صادر');
   const buckets=[{title:l('التواصل','Contact'),items:[c,...notes],icon:Contact},
     ...(financial?[{title:l('الفرص','Deals'),items:deals,icon:Layers3},{title:l('المستندات','Documents'),items:docs,icon:FileText}]:[]),
     {title:l('التنفيذ','Production'),items:projects,icon:FolderOpen},
     {title:l('التسليم','Delivery'),items:projects.filter(p=>p.data.status==='مكتمل'),icon:BadgeCheck}];
   const due=[...tasks,...projects.filter(p=>p.data.status!=='مكتمل'),...deals.filter(d=>!stages.slice(6).includes(d.data.stage))].filter(r=>r.data.due).sort((a,b)=>a.data.due.localeCompare(b.data.due))[0];
   const late=tasks.some(r=>overdue(r,today,now))||!!due&&due.data.due<today;
   return {c,active,buckets,sent,pending,due,deals,late};
 });
 const filtered=groups.filter(({c,pending,deals,active,late})=>
  (!source||c.data.source===source)&&(!q||[c.data.name,c.data.contact,c.data.industry,c.data.email].join(' ').toLowerCase().includes(q.trim().toLowerCase()))&&(!filter||(filter==='late'?late:filter==='wait'?pending:filter==='work'?active&&active.data.status!=='مكتمل':deals.some(d=>!stages.slice(6).includes(d.data.stage)))));
 const current=filtered.find(g=>g.c.id===client)||filtered[0];
 const [stage,pick]=useState(-1);
 const bucket=current?.buckets[stage];
 const name=(r:Row)=>members.find(m=>m.email===r.owner)?.name||r.owner;
 const dueDate=(date:string)=>date?new Date(date+'T12:00Z').toLocaleDateString(locale(),{month:'short',day:'numeric'}):'—';
 return <div className={'kx-journey '+(clientId?'kx-inset':'')}>
 {!clientId&&<div className="kx-row kx-jfilters">
  <label className="kx-search"><Search size={16}/><input type="search" aria-label={l('بحث العملاء','Find clients')} value={q} onChange={e=>search(e.target.value)} placeholder={l('ابحث عن عميل…','Find a client…')}/></label>
  <label className="kx-filter"><ListFilter size={14}/><select value={source} onChange={e=>choose(e.target.value)} aria-label={l('مصدر العميل','Lead source')}><option value="">{l('كل المصادر','All sources')}</option>{sources.map(s=><option key={s} value={s}>{t(s)}</option>)}</select><ChevronDown size={14}/></label>
  <label className="kx-filter"><select aria-label={l('الشرائح','Segment')} value={filter} onChange={e=>change(e.target.value)}><option value="">{l('كل العملاء','All clients')}</option><option value="late">{l('متأخر','Overdue')}</option><option value="wait">{l('بانتظار العميل','Waiting for client')}</option><option value="work">{l('تنفيذ حالي','In production')}</option>{financial&&<option value="sales">{l('فرص مفتوحة','Open deals')}</option>}</select><ChevronDown size={14}/></label>
 </div>}
 {!current?<p className="kx-zero">{l('لا توجد نتائج','No results')}</p>:<>
 <section className="kx-box kx-map">
 <div className="kx-row"><h2>{l('رحلة العميل','Client journey')}</h2>{!clientId&&<button onClick={()=>open(current.c)}>{current.c.data.name} <ArrowUpRight size={16}/></button>}</div>
 <div className="kx-steps">{current.buckets.map(({title,items,icon:Icon},i)=>
 <button key={i} className={items.length?'present':''} aria-pressed={stage===i} onClick={()=>pick(stage===i?-1:i)}><i><Icon size={19}/></i><b>{title}</b><small>{items.length || '—'}</small></button>)}</div>
 {bucket&&<div className="kx-related">{bucket.items.map(r=><button key={r.id} className="kx-event" onClick={()=>open(r)}><span>{r.data.title||r.data.name}<small>{name(r)}</small></span><b>{t(r.data.stage||r.data.status||r.data.channel||'')}</b></button>)}{!bucket.items.length&&<p>{l('لا توجد سجلات في هذه المرحلة','No records in this stage')}</p>}</div>}
 {!bucket&&current.due&&<button className="kx-event kx-next" onClick={()=>open(current.due!)}><Clock3 size={16}/><span>{l('التالي','Next')} · {current.due.data.nextAction||current.due.data.title}</span><b>{dueDate(current.due.data.due)}</b></button>}
 </section>
 {!clientId&&<section className="kx-box kx-directory"><div className="kx-row"><h2>{l('متابعة العملاء','Client tracker')} · {filtered.length}</h2><span>{l('اختار عميل لعرض رحلته','Select a client to see their journey')}</span></div>
 {filtered.slice(0,limit).map(({c,active,due,pending,sent,deals})=>{
  const p=active?projectProgress(records.get(c.id)||[],active):null;
  return <button className="kx-clientrow" key={c.id} aria-pressed={current.c.id===c.id} onClick={()=>{select(c.id);pick(-1)}}>
   <span><b>{c.data.name}</b><small>{c.data.industry||'—'} · {t(c.data.source)||'—'}</small></span><span>{active?.data.title||deals[0]?.data.title||'—'}<small>{name(active||c)}</small></span>
   <span>{p&&<><progress max="100" value={p.percent}/><small>{p.percent}%</small></>}</span><span>{pending?l('بانتظار العميل','Awaiting client'):t(active?.data.status||c.data.status)}<small>{due?dueDate(due.data.due):l('بدون موعد','No deadline')}</small></span>
   {financial&&<span>{sent.filter(d=>d.data.docKind==='contract').length} {l('عقد صادر',sent.filter(d=>d.data.docKind==='contract').length===1?'issued contract':'issued contracts')}</span>}
  </button>
 })}{filtered.length>limit&&<button className="kx-all" onClick={()=>more(limit+12)}>{l('المزيد','Show more')}</button>}</section>}
 </>}
 </div>
}
