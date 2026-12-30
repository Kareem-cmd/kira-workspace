import {shiftDate} from './dashboard.ts';
import {overdue} from './tasks.ts';
import {stages, type Activity, type Row} from './model.ts';

export type Pulse = 'activity'|'revenue'|'tasks';
export function activitySeries(rows:Row[],events:Activity[],today:string,days:number,measure:Pulse,currency:string) {
  const dt=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo'});
  const data=new Map<string,number>();
  function add(date:string,v:number){ if(date && Number.isFinite(v))data.set(date,(data.get(date)||0)+v) }
  if(measure==='activity'){
    for(const a of events)if(Number.isFinite(Date.parse(a.createdAt)))add(dt.format(new Date(a.createdAt)),1)
  }else if(measure==='revenue'){
    const invoices=new Set(rows.filter(r=>r.kind==='document'&&r.data.docKind==='invoice'&&r.data.status==='صادر'&&r.data.currency===currency).map(r=>r.id))
    for(const r of rows)if(r.kind==='payment'&&invoices.has(r.data.documentId))add(r.data.date,Number(r.data.amount));
  }else for(const r of rows)if(r.kind==='task'&&r.data.status==='مكتملة'&&r.data.completedOn)add(r.data.completedOn,1)
  const points=Array.from({length:days},(_,i)=>{
    const date=shiftDate(today,i+1-days);
    return {date,value:data.get(date)??0,previous:data.get(shiftDate(date,-days))??0};
  });
  return {points,total:points.reduce((s,p)=>s+p.value,0),prior:points.reduce((s,p)=>s+p.previous,0)};
}

// Count each client once, even after several wins.
export function bySource(clients:Row[],deals:Row[]){
 const won=new Set(deals.filter(r=>r.kind==='deal'&&r.data.stage==='مكتسبة').map(r=>r.clientId));
 const groups=new Map<string,Row[]>();
 for(const c of clients){
   if(c.kind!=='client'||c.data.status==='مؤرشف')continue;
   const source=(c.data.source||'').trim();
   const list=groups.get(source)??[];
   list.push(c);
   groups.set(source,list);
 }
 return Array.from(groups,([source,list])=>{
   const converted=list.filter(c=>won.has(c.id));
   return {source,list,converted,percent:Math.round(converted.length*100/list.length)};
 }).sort((a,b)=>b.list.length-a.list.length||b.converted.length-a.converted.length)
}

export function receivables(docs:Row[],balance:(r:Row)=>number,today:string,currency:string){
 const end=shiftDate(today,6),month=shiftDate(today,29);
 const buckets:Row[][]=[[],[],[],[],[]];
 for(const r of docs){
   const d=r.data;
   if(r.kind!=='document'||d.docKind!=='invoice'||d.status!=='صادر'||d.currency!==currency||!(balance(r)>0))continue;
   const i=!d.due?4:d.due<today?0:d.due<=end?1:d.due<=month?2:3;
   buckets[i].push(r);
 }
 return buckets.map(list=>({list,amount:list.reduce((s,r)=>s+Math.round(100*balance(r)),0)/100}));
}
export type Priority = {row:Row,reason:'overdue'|'urgent'|'today'|'waiting'|'stale'|'next'|'review',score:number};
export function priorities(rows:Row[],today:string,now:string): Priority[]{
  const items:Priority[]=[];
  for(const row of rows){
    const d=row.data;
    if(!(row.kind==='deal'&&!stages.slice(6).includes(d.stage)||row.kind==='task'&&d.status!=='مكتملة'||row.kind==='project'&&d.status!=='مكتمل'))continue;
    const late=row.kind==='task'?overdue(row,today,now):d.due&&d.due<today;
    const stale=row.kind==='deal'&&(!d.nextAction || !d.due || row.updatedAt.slice(0,10)<shiftDate(today,-7));
    const [reason,score]:[Priority['reason'],number]=late?['overdue',0]:d.status==='قيد المراجعة'?['review',1]:d.priority==='عاجلة'?['urgent',2]:d.due===today?['today',3]:d.status==='بانتظار العميل'?['waiting',4]:stale?['stale',5]:['next',6];
    items.push({row,reason,score})
  }
  return items.sort((a,b)=>a.score-b.score||String(a.row.data.due||'9999').localeCompare(b.row.data.due||'9999')||String(a.row.data.dueTime||'23:59').localeCompare(b.row.data.dueTime||'23:59'));
}
export function projectProgress(rows:Row[],project:Row){
 const tasks=rows.filter(r=>r.kind==='task'&&r.clientId===project.clientId&&r.data.projectId===project.id);
 const done=tasks.filter(r=>r.data.status==='مكتملة').length;
 return {done,total:tasks.length,percent:progress(done,tasks.length,project.data.status)}
}
export function progress(done:number,total:number,status:string){
 return total?Math.min(done>=total?100:99,Math.round(100*done/total)):status==='مكتمل'?100:0;
}
export function planDates(start:string,count:number,every:number){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||!Number.isFinite(Date.parse(start))||shiftDate(start,0)!==start||!Number.isInteger(count)||count<1||count>12||![1,7,14,28].includes(every))throw new Error('Invalid task schedule');
 return Array.from({length:count},(_,i)=>shiftDate(start,i*every));
}
