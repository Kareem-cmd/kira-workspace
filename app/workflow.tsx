import {FlowCanvas,type Change} from './flow-canvas';
import {Waypoints,Columns3,FolderPlus} from 'lucide-react';
import {toast} from 'sonner';
import {useState,useRef,useLayoutEffect} from 'react';
import {CalendarDays,Plus,Share,Ellipsis,CheckCheck,ChevronDown,LockKeyhole,ArrowUpRight,X} from 'lucide-react';
import {lang as l,t,direction,locale} from '@/lib/locale';
import {type Row,type Member,type Kind,day} from '@/lib/model';
import {blockedBy,inProject,laneOf,predecessors,flowLanes,type Lane} from '@/lib/workflow';
import {Avatar} from './profile';
import {Dialog,DialogTitle,DialogDescription,DialogContent} from '@/components/ui/dialog';

const finished=(task:Row)=>task.data.status==='مكتملة';
const dates=new Map<string,Intl.DateTimeFormat>();
function pretty(s:string){
 if(!s)return '—';
 const key=locale();
 if(!dates.has(key))dates.set(key,new Intl.DateTimeFormat(key,{month:'short',day:'numeric'}));
 const date=new Date(s+'T12:00:00');
 return Number.isNaN(date.getTime())?'—':dates.get(key)!.format(date);
}
const examples:Record<string,string>={
 'مدار':'Madar','هوية العلامة':'Brand identity','حملة الإطلاق':'Launch campaign','تجربة المتجر':'Store experience',
 'تصوير المنتجات':'Product shoot','تصميم العبوة':'Packaging design','دليل الهوية':'Brand guidelines',
 'استلام بريف العميل':'Receive the client brief','تحديد أهداف الهوية':'Set brand objectives','تحليل المنافسين':'Competitor analysis',
 'تجهيز المود بورد':'Build a moodboard','تصميم الشعار':'Design the logo','اختيار الخطوط':'Select typography',
 'مراجعة لوحة الألوان':'Review the color palette','إعداد دليل الهوية':'Prepare guidelines','تطبيق الهوية على العبوات':'Apply brand to packaging',
 'مراجعة العرض النهائي':'Review presentation','اعتماد التصميم مع العميل':'Get client approval','تسليم ملفات الطباعة':'Deliver print files',
 'سلمى عادل':'Salma Adel','عمر محمود':'Omar Mahmoud','ليلى سامح':'Laila Sameh','آدم نور':'Adam Nour','هنا أمين':'Hana Amin',
 'يوسف عادل':'Youssef Adel','نديم حلمي':'Nadim Helmy','منة حسن':'Menna Hassan'
};

function Connections({steps,focus}:{steps:Row[];focus:string}){
 const ref=useRef<HTMLCanvasElement>(null);
 useLayoutEffect(()=>{
  const canvas=ref.current!,parent=canvas.parentElement!;
  const draw=()=>{
    const box=parent.getBoundingClientRect(),w=box.width,h=box.height;
    if(!w||!h||!canvas.offsetWidth)return;
    const ratio=Math.min(devicePixelRatio,2,8000/h);
    canvas.width=w*ratio;canvas.height=h*ratio;
    const c=canvas.getContext('2d');if(!c)return;
    c.scale(ratio,ratio);
    const rtl=direction()==='rtl',side=rtl?-1:1;
    const positions=new Map(Array.from(parent.querySelectorAll<HTMLElement>('[data-step]')).map(e=>[e.dataset.step,e.getBoundingClientRect()]));
    const point=(x:number,y:number)=>{
     c.beginPath();c.arc(x,y,5,0,2*Math.PI);c.fillStyle='rgba(159,178,204,.28)';c.fill();
     c.beginPath();c.arc(x,y,2,0,2*Math.PI);c.fillStyle=c.strokeStyle;c.fill();
    };
    const records=new Map(steps.map(r=>[r.id,r]));
    steps.forEach(to=>predecessors(to).forEach(id=>{
      const from=records.get(id),a=positions.get(id),b=positions.get(to.id);
      if(!from||!a||!b)return;
      const x=(rtl?a.left:a.right)-box.left,y=a.top+a.height/2-box.top;
      const u=(rtl?b.right:b.left)-box.left,v=b.top+b.height/2-box.top;
      const d=(u-x)*.65;
      c.globalAlpha=focus&&focus!==from.owner&&focus!==to.owner?0.22:1;
      c.strokeStyle=finished(from)?'#789ad4':'#dc6e7b';
      c.setLineDash(finished(from)?[]:[4,4]);c.lineWidth=1.35;
      c.beginPath();c.moveTo(x,y);
      if(laneOf(from)===laneOf(to)){
        const start=x-side*a.width;
        c.beginPath();c.moveTo(start,y);c.bezierCurveTo(start-side*27,y,start-side*27,v,start,v);c.stroke();point(start,y);point(start,v);return;
      }else if((u-x)*side<0){
        const start=x-side*a.width,finish=u+side*b.width;
        const top=2;
        c.beginPath();c.moveTo(start,y);c.bezierCurveTo(start-side*24,y,start-side*8,top,start-side*28,top);
        c.lineTo(finish+side*28,top);c.bezierCurveTo(finish+side*8,top,finish+side*24,v,finish,v);c.stroke();point(start,y);point(finish,v);return;
      }else if(Math.abs(u-x)>100){
        const end=parent.querySelector('.kg-stack')!.getBoundingClientRect().bottom-box.top+9;
        c.bezierCurveTo(x+side*24,y,x+side*8,end,x+side*29,end);
        c.lineTo(u-side*29,end);c.bezierCurveTo(u-side*8,end,u-side*24,v,u,v);
      }else c.bezierCurveTo(x+d,y,u-d,v,u,v);
      c.stroke();point(x,y);point(u,v);
    }));
  };
  const observer=new ResizeObserver(draw);observer.observe(parent);
  parent.querySelectorAll('[data-step]').forEach(el=>observer.observe(el));
  return ()=>observer.disconnect();
 },[steps,focus]);
 return <canvas ref={ref} aria-hidden="true"/>;
}
type Props={building:boolean;setBuilding:(v:boolean)=>void;change:Change;canAdd:boolean;canMove:(r:Row)=>boolean;rows:Row[];members:Member[];projectId:string;select:(s:string)=>void;editable:(r:Row)=>boolean;
 edit:(r:Row)=>void;add:(k:Kind,cid?:string,data?:any)=>void;go:(n:number)=>void;canCreate:boolean;tour:boolean};
export function WorkflowBoard({building,setBuilding,change,canMove,canAdd,rows,members,projectId,select,editable,edit,add,go,canCreate,tour}:Props){
 const projects=rows.filter(r=>r.kind==='project');
 const project=projects.find(r=>r.id===projectId)||projects[0];
 const [drag,moving]=useState(''),[over,overLane]=useState('');
 const [owner,pick]=useState(''),[share,show]=useState(false),[detail,inspect]=useState(''),[filter,status]=useState(-1);
 const name=(s:string)=>tour?l(s,examples[s]||s):s;
 const who=(r:Row)=>name(members.find(m=>m.email===r.owner)?.name||r.owner||'—');
 async function drop(lane:Lane){
  const row=steps.find(r=>r.id===drag);moving('');overLane('');
  if(!row||!editable(row)||lane===laneOf(row))return;
  try{await change(row,{flowLane:lane})}catch(e:any){toast.error(e.message)}
 }
 const title=l('سير العمل','Project workflows');
 if(!project)return <div className="kg-page"><h1>{title}</h1><div className="panel padded">
 <p>{l('تظهر هنا المهام المرتبطة بمشروع من مشروعاتك.','Your project tasks will appear here.')}</p>
 <button className="primary" onClick={()=>canCreate?add('project'):go(8)}>{canCreate?t('مشروع جديد'):t('المهام')}</button></div></div>
 const steps=inProject(rows,project),people=members.filter(m=>m.active);
 const chosen=steps.find(r=>r.id===detail);
 const tasks=steps.filter(r=>!owner||r.owner===owner);
 const done=tasks.filter(finished).length;
 const counts=[done,tasks.length-done], labels=[t('مكتملة'),l('مفتوحة','Open')];
 const completed=new Set(steps.filter(finished).map(r=>r.id));
 const waiting=(r:Row)=>predecessors(r).some(id=>!completed.has(id));
 const state=(r:Row)=>waiting(r)?l('في الانتظار','Waiting'):t(r.data.status);
 const table=tasks.filter(r=>filter<0||finished(r)===(filter===0)).sort((a,b)=>Number(finished(a))-Number(finished(b))||(a.data.due||'9999').localeCompare(b.data.due||'9999'));
 const tiles:[string,Lane][]=[
 [l('مهمة جديدة','New task'),'brief'],[l('اجتماع مع العميل','Client meeting'),'brief'],[l('تطوير الفكرة','Concept design'),'design'],[l('تعديل التصميم','Design revision'),'design'],[l('اعتماد العميل','Client approval'),'delivery'],[l('تسليم الملفات','File handoff'),'delivery']];
 const columns=[l('الاستلام والتخطيط','Brief & planning'),l('التصميم والتنفيذ','Production'),l('المراجعة والتسليم','Review & delivery'),l('مهام جديدة','New tasks')];
 function create(lane:Lane,text=''){add('task',project.clientId,{projectId:project.id,flowLane:lane,flowAfter:[],title:text})}
 function open(r:Row){if(canMove(r))edit(r);else inspect(r.id)}
 const summary=share?[name(project.data.title),...table.map(r=>[name(r.data.title),state(r),r.data.due||'—',who(r)].join('  ·  '))].join('\n'):'';
 const boardTitle=(r:Row)=>name(r.data.title)+' · '+name(rows.find(c=>c.kind==='client'&&c.id===r.clientId)?.data.name||'—');
 const calendar=<button title={t('التقويم')} onClick={()=>go(9)}><CalendarDays/></button>;
 const addButton=<button title={t('مهمة جديدة')} onClick={()=>create('brief')}><Plus/></button>;
 const exportButton=<button title={l('تصدير ملخص المهام','Export task summary')} onClick={()=>show(true)}><Share/></button>;
 return <div className="kg-page">
  <div className="kc-heading"><h1>{title}</h1>
    <div className="kc-modes"><button aria-pressed={!building} onClick={()=>setBuilding(false)}><Columns3/>{l('المراحل','Stages')}</button>
     <button aria-pressed={building} onClick={()=>setBuilding(true)}><Waypoints/>{l('بناء حر','Free canvas')}</button></div>
    {canCreate&&<button className="kc-new" onClick={()=>add('project',project.clientId)} title={l('بناء سير عمل لمشروع جديد','Start with an empty project')}><FolderPlus/>{l('سير عمل جديد','New workflow')}</button>}
  </div>
  <section className="kg-board" aria-label={title}>
   <header className="kg-project">
    <label><span dir="auto">{boardTitle(project)}</span><ChevronDown size={16}/><select aria-label={t('المشروعات')} value={project.id} onChange={e=>{select(e.target.value);pick('');status(-1)}}>{projects.map(p=><option key={p.id} value={p.id}>{boardTitle(p)}</option>)}</select></label>
    <div className="kg-people">
      {people.map(m=>{
       const open=steps.filter(r=>!finished(r)&&r.owner===m.email),late=open.some(r=>r.data.due&&r.data.due<day());
       const caption=name(m.name)+' · '+open.length+' '+l('مهام مفتوحة','open tasks');
       return <button key={m.email} title={caption} aria-label={caption} aria-pressed={owner===m.email} onClick={()=>{pick(owner===m.email?'':m.email);status(-1)}}>
        <Avatar email={m.email} name={m.name} size={48}/><span className={open.length?late?'kg-red':'kg-blue':''}>{open.length||<Plus size={11}/>}</span>
       </button>})}
    </div>
    <div className="kg-tools">{canAdd&&addButton}{exportButton}{calendar}</div>
   </header>
   {building?<FlowCanvas key={project.id} steps={steps} canAdd={canAdd} change={change} name={name} who={who} state={state} owner={owner} columns={columns}
     canEdit={editable} canMove={canMove} open={open} create={(flowPoint,from)=>add('task',project.clientId,{projectId:project.id,flowPoint,flowLane:from?flowLanes[Math.min(2,flowLanes.indexOf(laneOf(from))+1)]:'brief',flowAfter:from?[from.id]:[]})}/>:
   <div className={'kg-lanes'+(!canAdd?' kc-read':'')}>
    <Connections steps={steps} focus={owner}/>
    {flowLanes.map((lane,i)=>{
     const list=steps.filter(s=>laneOf(s)===lane).sort((a,b)=>Number(finished(b))-Number(finished(a))||(a.data.due||'').localeCompare(b.data.due||''));
     return <section className={'kg-column'+(over===lane?' kc-over':'')} key={lane} aria-label={columns[i]}
      onDragOver={e=>{if(drag){e.preventDefault();overLane(lane)}}} onDrop={e=>{if(drag){e.preventDefault();void drop(lane)}}}>
     <div className={'kg-stack'+(list.length<=2?' kg-large':'')}>
      {list.map(r=>{
       const reason=blockedBy(r,steps).map(id=>name(steps.find(x=>x.id===id)?.data.title||'—')).join(' · ');
       const title=[name(r.data.title),who(r),state(r),pretty(r.data.due),reason].filter(Boolean).join(' · ');
       return <button key={r.id} data-step={r.id} draggable={editable(r)} onDragStart={e=>{e.dataTransfer.setData('text/plain',r.id);moving(r.id)}} onDragEnd={()=>{moving('');overLane('')}} className={'kg-step'+(owner&&owner!==r.owner?' kg-faded':'')} title={title} aria-label={title} onClick={()=>open(r)}>
        <Avatar email={r.owner} name={who(r)} size={list.length<=2?54:42}/>
        <span className="kg-caption" dir="auto">{name(r.data.title)}</span>
        <span className="kg-tail">{finished(r)?<><CheckCheck/><span><CalendarDays/></span></>:reason?<LockKeyhole/>:<Ellipsis/>}</span>
        <small>{who(r)} · {state(r)} · {pretty(r.data.due)}{reason&&<span>{l('بعد','After')} {reason}</span>}</small>
       </button>})}
      {!list.length&&canAdd&&<button className="kg-empty" onClick={()=>create(lane)}><Plus size={20}/>{t('مهمة جديدة')}</button>}
     </div>
     <button className="kg-stage" disabled={!canAdd} onClick={()=>create(lane)} title={t('مهمة جديدة')+' · '+columns[i]}>{columns[i]}<Plus size={14}/></button>
     </section>
    })}
    {canAdd&&<section className="kg-column"><div className="kg-tiles">
     {tiles.map(([text,lane],i)=><button key={text} onClick={()=>create(lane,i?text:'')}>{text}{!i&&<ArrowUpRight size={18}/>}</button>)}
    </div><div className="kg-stage">{columns[3]}</div></section>}
   </div>}
  </section>
  <div className="kg-lower">
   <section><header><h2>{l('جدول المهام','Task schedule')}</h2><div className="kg-tools">{canAdd&&addButton}{exportButton}{calendar}</div></header>
    {(owner||filter>=0)&&<button className="kg-clear" onClick={()=>{pick('');status(-1)}}>{[name(people.find(p=>p.email===owner)?.name||''),labels[filter]].filter(Boolean).join(' · ')} <X size={14}/></button>}
    <div className="kg-list">
     <div>{[l('المهمة','Task'),l('الحالة','Status'),l('التسليم','Due date'),l('المسؤول','Assignee')].map(x=><span key={x}>{x}</span>)}</div>
     {table.map(r=><button key={r.id} onClick={()=>open(r)}><span dir="auto">{name(r.data.title)}</span><span><b data-active={!finished(r)}>{state(r)}</b></span><span>{pretty(r.data.due)}</span><span>{who(r)}</span></button>)}
     {!table.length&&<p>{l('مفيش مهام بالاختيار ده.','No matching tasks.')}</p>}
    </div>
   </section>
   <section><header><h2>{l('تقدّم المشروع','Project progress')}</h2><div className="kg-tools">{exportButton}{calendar}</div></header>
    <div className="kg-arcs">{counts.map((count,i)=>
    <button key={i} aria-pressed={filter===i} onClick={()=>status(filter===i?-1:i)}>
     <span className="kg-meter"><span style={{background:'conic-gradient(from -90deg, var(--meter) '+(180*count/(tasks.length||1))+'deg, var(--line) 0)'}}/><b>{count}</b></span>
     {labels[i]} · {Math.round(100*count/(tasks.length||1))}%
    </button>)}</div>
   </section>
  </div>
  {share&&<Dialog open onOpenChange={v=>!v&&show(false)}><DialogContent className="kg-modal" dir={direction()}><DialogTitle>{l('ملخص مهام المشروع','Project task summary')}</DialogTitle>
  <DialogDescription>{l('الملف يشمل المهام الظاهرة وأسماء المسؤولين عنها. راجعه قبل مشاركته.','Includes visible tasks and assignees. Review before sharing.')}</DialogDescription>
  <textarea readOnly value={summary} rows={7}/><a className="kg-dark" download="Kira-tasks.txt" href={'data:text/plain;charset=utf-8,'+encodeURIComponent(summary)}>{l('تنزيل الملخص','Download summary')}</a></DialogContent></Dialog>}
  {chosen&&<Dialog open onOpenChange={v=>!v&&inspect('')}><DialogContent className="kg-modal" dir={direction()}><DialogTitle>{name(chosen.data.title)}</DialogTitle><DialogDescription>{who(chosen)} · {state(chosen)} · {pretty(chosen.data.due)}</DialogDescription><p>{chosen.data.notes}</p></DialogContent></Dialog>}
 </div>
}
