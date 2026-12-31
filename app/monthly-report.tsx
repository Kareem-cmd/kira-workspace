import {useEffect,useState} from 'react';
import {CalendarCheck2,ChevronLeft,ChevronRight,Download,UsersRound,Building2,Search,ArrowUpLeft,CheckCheck,RotateCw} from 'lucide-react';
import {day,type Row,type Member} from '@/lib/model';
import {lang as l,locale} from '@/lib/locale';
import {supabase} from '@/lib/supabase';
import {Avatar} from './profile';
import {useRefreshOn} from './live';
import './monthly-report.css';

type Item={id:string;title:string;client:string;owner:string;done:string;due:string};
type Group={id:string;label:string;items:Item[]};
function offset(s:string,step:number){
 const d=new Date(s+'-01T12:00Z');d.setUTCMonth(d.getUTCMonth()+step);
 return d.toISOString().slice(0,7);
}
const num=(n:number)=>n.toLocaleString(locale());
const late=(t:Item)=>!!t.due&&t.done>t.due;
const date=(s:string)=>s?new Date(s+'T12:00Z').toLocaleDateString(locale(),{timeZone:'Africa/Cairo',day:'numeric',month:'short',year:'numeric'}):'—';
function csv(name:string,records:(string|number)[][]){
 const quote=(v:string|number)=>{
   let text=String(v);
   if(/^[\s\u200b-\u200f\ufeff]*[=+@\-]/.test(text))text="'"+text;
   return '"'+text.replaceAll('"','""')+'"';
 };
 const href=URL.createObjectURL(new Blob(['\uFEFF'+records.map(r=>r.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.download=name+'.csv';a.href=href;a.click();setTimeout(()=>URL.revokeObjectURL(href),30000);
}
export function MonthlyReport({rows,members,tour,open}:{rows:Row[];members:Member[];tour:boolean;open:(r:Row)=>void}){
 const now=day().slice(0,7);
 const [month,setMonth]=useState(now),[people,view]=useState(true),[selected,select]=useState<string|null>(null),[search,find]=useState('');
 const [revision,refresh]=useState(0),[items,put]=useState<Item[]|null>(null),[failed,fail]=useState(false);
 const clients=rows.filter(r=>r.kind==='client');
 const person=(s:string)=>members.find(m=>m.email===s)?.name||l('عضو سابق','Former member');
 const client=(s:string)=>clients.find(r=>r.id===s)?.data.name||l('بدون عميل','No client');
 const retry=()=>refresh(i=>i+1);
 useRefreshOn(['workspace','roster'],retry,!tour);
 useEffect(()=>{
   let active=true;
   fail(false);
   if(tour){
     put(rows.filter(r=>r.kind==='task'&&r.data.status==='مكتملة'&&r.data.completedOn?.slice(0,7)===month)
       .map(r=>({id:r.id,client:r.clientId||'',owner:r.owner,title:r.data.title,done:r.data.completedOn,due:r.data.due||''})));
     return;
   }
   const abort=new AbortController();
   const timeout=window.setTimeout(()=>abort.abort(),14000);
   void supabase!.rpc('kira_team',{p:{op:'month',month}}).abortSignal(abort.signal).then(({data,error})=>{
     if(!active)return;
     clearTimeout(timeout);
     if(error||!Array.isArray(data?.tasks)){put(null);fail(true)}else put(data.tasks);
   });
   return ()=>{active=false;clearTimeout(timeout);abort.abort()};
 },[month,revision,tour,tour?rows:null]);
 function change(m:string){if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)||m>now||m<'2000-01'||m===month)return;put(null);setMonth(m)}
 function scope(next:boolean){view(next);find('');select(null)}
 const index=new Map<string,Group>();
 const add=(id:string,label:string)=>index.set(id,{id,label,items:[]});
 if(people)members.forEach(m=>add(m.email,m.name));else clients.forEach(c=>add(c.id,c.data.name));
 const accessible=new Set(rows.filter(r=>r.kind==='task').map(r=>r.id));
 const current=(items||[]).filter(i=>accessible.has(i.id));
 for(const task of current){
   const key=people?task.owner:task.client;
   if(!index.has(key))add(key,people?person(key):client(key));
   index.get(key)!.items.push(task);
 }
 const groups=[...index.values()].filter(g=>g.label.toLowerCase().includes(search.trim().toLowerCase())).sort((a,b)=>b.items.length-a.items.length||a.label.localeCompare(b.label,locale()));
 const chosen=selected!==null?groups.find(g=>g.id===selected):null;
 const list=(chosen?[...chosen.items]:groups.flatMap(g=>g.items)).sort((a,b)=>b.done.localeCompare(a.done));
 const ontime=list.filter(i=>i.due&&!late(i)).length;
 const delayed=list.filter(late).length;
 const title=l('الجرد الشهري','Monthly report');
 const memberName=l('المسؤول','Assignee'),clientName=l('العميل','Client');
 const timing=(r:Item)=>!r.due?l('بدون موعد','No deadline'):late(r)?l('بعد الموعد','Late'):l('في الموعد','On time');
 const download=()=>csv('Kira-'+(people?'team':'clients')+'-'+month,[
   [title,month],[people?memberName:clientName,l('المكتملة','Completed'),l('في الموعد','On time'),l('بعد الموعد','Late'),l('بدون موعد','No deadline')],
   ...(chosen?[chosen]:groups).map(g=>[g.label,g.items.length,g.items.filter(r=>r.due&&!late(r)).length,g.items.filter(late).length,g.items.filter(r=>!r.due).length]),
   [],[l('المهمة','Task'),memberName,clientName,l('تاريخ الإنجاز','Completed on'),l('موعد التسليم','Due date'),l('التسليم','Timing')],
   ...list.map(r=>[r.title,person(r.owner),client(r.client),r.done,r.due,timing(r)])
 ]);
 const max=Math.max(1,...groups.map(g=>g.items.length));
 return <section className="kr-month" aria-label={title}>
  <header><h2><CalendarCheck2 size={22}/>{title}</h2>
   <div className="kr-period">
    <button aria-label={l('الشهر السابق','Previous month')} disabled={month==='2000-01'} onClick={()=>change(offset(month,-1))}><ChevronRight size={17}/></button>
    <input type="month" aria-label={l('شهر الجرد','Report month')} value={month} min="2000-01" max={now} onChange={e=>change(e.target.value)}/>
    <button aria-label={l('الشهر التالي','Next month')} disabled={month>=now} onClick={()=>change(offset(month,1))}><ChevronLeft size={17}/></button>
   </div>
   <button className="kr-export" disabled={!items||failed||!groups.length} onClick={download}><Download size={16}/>{l('تصدير CSV','Export CSV')}</button>
  </header>
  <p>{l('حسب تاريخ الإكمال بتوقيت القاهرة. كل مهمة بتتحسب مرة في الشهر ضمن البيانات المتاحة لحسابك، مع استبعاد سلة المحذوفات.','Based on completion dates in Cairo. Each visible task counts once per month. Trashed items are excluded.')}</p>
  <div className="kr-controls">
   <div><button aria-pressed={people} onClick={()=>scope(true)}><UsersRound size={16}/>{l('الأعضاء','Members')}</button>
    <button aria-pressed={!people} onClick={()=>scope(false)}><Building2 size={16}/>{l('العملاء','Clients')}</button></div>
   <label><Search size={16}/><input type="search" value={search} aria-label={l('البحث في الجرد','Search report')} placeholder={people?l('اسم العضو','Member name'):l('اسم العميل','Client name')} onChange={e=>{find(e.target.value);select(null)}}/></label>
  </div>
  {failed?<button className="kr-error" onClick={retry}><RotateCw size={16}/>{l('تعذّر تحميل الجرد. إعادة المحاولة','Report unavailable. Retry')}</button>:!items?<p>{l('جارٍ تجهيز الجرد…','Loading report…')}</p>:<>
   <div className="kr-numbers">
    {[[l('المهام المكتملة','Tasks completed'),list.length],[l('في الموعد','On time'),ontime],[l('بعد الموعد','Late'),delayed],[l('بدون موعد','No deadline'),list.length-ontime-delayed]].map(([key,n])=><div key={key}><small>{key}</small><b>{num(+n)}</b></div>)}
   </div>
   <div className="kr-split">
    <div className="kr-groups">
     <button aria-pressed={!chosen} onClick={()=>select(null)}><CheckCheck size={20}/><strong>{l('كل النتائج','All results')}</strong><b>{num(groups.reduce((sum,g)=>sum+g.items.length,0))}</b></button>
     {groups.map(g=><button key={g.id} aria-pressed={chosen?.id===g.id} onClick={()=>select(g.id)}>
      {people?<Avatar email={g.id} name={g.label} size={32}/>:<Building2 size={18}/>}
      <span><bdi>{g.label}</bdi><i><i style={{width:(100*g.items.length/max)+'%'}}/></i></span>
      <b>{num(g.items.length)}</b>
     </button>)}
    </div>
    <div className="kr-details">
     <h3>{chosen?.label||l('تفاصيل الإنجاز','Completion details')} · {num(list.length)}</h3>
     {!list.length&&<p>{l('مفيش مهام مكتملة للاختيار ده.','No completed tasks for this selection.')}</p>}
     {list.map(r=><button key={r.id} onClick={()=>{const row=rows.find(x=>x.id===r.id);if(row)open(row)}}>
       <span><bdi>{r.title}</bdi><small>{person(r.owner)} · {client(r.client)}</small></span>
       <span><time>{date(r.done)}</time><small data-late={late(r)}>{timing(r)}{r.due?' · '+date(r.due):''}</small></span>
       <ArrowUpLeft size={15}/>
     </button>)}
    </div>
   </div>
  </>}
 </section>
}
