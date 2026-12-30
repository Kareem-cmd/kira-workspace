import {useMemo,useLayoutEffect,useRef,useState,type PointerEvent as PE,type KeyboardEvent as KE} from 'react';
import {createPortal} from 'react-dom';
import {Plus,Minus,Scan,Grip,CheckCheck,LockKeyhole,CalendarDays,Pencil,Unlink2,Undo2,Redo2,Move,Maximize2,Minimize2,ArrowRight,ArrowLeft,X,MousePointer2} from 'lucide-react';
import {lang as l,direction,locale} from '@/lib/locale';
import type {Row} from '@/lib/model';
import {laneOf,flowLanes,predecessors} from '@/lib/workflow';
import {Avatar} from './profile';
import {toast} from 'sonner';

export type Point={x:number;y:number};
export type Change=(row:Row,patch:{flowPoint?:Point;flowAfter?:string[];flowLane?:string})=>Promise<void>;
type Props={steps:Row[];change:Change;open:(r:Row)=>void;canEdit:(r:Row)=>boolean;canMove:(r:Row)=>boolean;canAdd:boolean;
 create:(point:Point,from?:Row)=>void;name:(s:string)=>string;who:(r:Row)=>string;state:(r:Row)=>string;owner:string;columns:string[]};
type Edge={from:string;to:string};
type History={id:string;before:Point|string[];after:Point|string[]};
type Drag={pointer:number;screen:Point;origin:Point;start:Point;kind:'pan'|'node'|'wire';id:string;version?:number;moved:boolean};
const W=236,H=112,GX=424,GY=136;
const snap=(n:number)=>Math.min(100000,Math.max(0,Math.round(n/4)*4));
const limit=(z:number)=>Math.max(.001,Math.min(1.7,z));
const overlaps=(a:Point,b:Point)=>Math.abs(a.x-b.x)<W*.85&&Math.abs(a.y-b.y)<H*.85;
const dateFormat=new Map<string,Intl.DateTimeFormat>();
function shortDate(value:string){
 if(!value)return '';
 const date=new Date(value+'T12:00:00'),lang=locale();
 if(!dateFormat.has(lang))dateFormat.set(lang,new Intl.DateTimeFormat(lang,{day:'numeric',month:'short'}));
 return Number.isFinite(date.getTime())?dateFormat.get(lang)!.format(date):'';
}
const edgeLabel=(a:Row,b:Row,name:Props['name'])=>name(a.data.title)+' → '+name(b.data.title);
function path(a:Point,b:Point){
 const gap=b.x-a.x,dy=b.y-a.y,d=Math.max(38,Math.min(140,Math.abs(gap)*.5));
 if(gap>=42)return 'M'+a.x+','+a.y+' C'+(a.x+d)+','+a.y+' '+(b.x-d)+','+b.y+' '+b.x+','+b.y;
 const mid=Math.abs(dy)>H+16?a.y+dy/2:Math.min(a.y,b.y)-H*.5-17;
 return 'M'+a.x+','+a.y+' C'+(a.x+55)+','+a.y+' '+(a.x+55)+','+mid+' '+a.x+','+mid+' H'+b.x+' C'+(b.x-55)+','+mid+' '+(b.x-55)+','+b.y+' '+b.x+','+b.y;
}
export function FlowCanvas({steps,change,open,canEdit,canMove,canAdd,create,name,who,state,owner,columns}:Props){
 const rtl=direction()==='rtl',area=useRef<HTMLDivElement>(null),layer=useRef<HTMLDivElement>(null),drag=useRef<Drag|null>(null);
 const [view,setView]=useState({x:50,y:42,z:1}),[wide,expand]=useState(false);
 const [ghost,place]=useState<{id:string;p:Point}|null>(null),[wire,link]=useState(''),[cursor,pointTo]=useState<Point|null>(null);
 const [hover,aim]=useState(''),[edge,choose]=useState<Edge|null>(null),[active,activate]=useState('');
 const [saving,wait]=useState(false),[past,undo]=useState<History[]>([]),[future,redo]=useState<History[]>([]);
 const [offer,offerAt]=useState<Point|null>(null);
 const [panning,pan]=useState(false),[error,fail]=useState('');
 // Keep sorting and placement out of pointermove. Only the moving point changes.
 const {byId,base,collision,edges}=useMemo(()=>{
   const byId=new Map(steps.map(r=>[r.id,r])),pos=new Map<string,Point>(),edges:Edge[]=[];
   for(const r of steps){
     const p=r.data.flowPoint;
     if(Number.isFinite(p?.x)&&Number.isFinite(p?.y))pos.set(r.id,{x:snap(p.x),y:snap(p.y)});
     predecessors(r).forEach(from=>{if(byId.has(from))edges.push({from,to:r.id})});
   }
   function collision(x:number,y:number,automatic=false){
      for(const p of pos.values())if(automatic?overlaps(p,{x,y}):Math.abs(p.x-x)<W+12&&Math.abs(p.y-y)<H+12)return true;
      return false;
   }
   const sizes=flowLanes.map(lane=>steps.filter(r=>laneOf(r)===lane).length);
   const slots=sizes.map(n=>(Math.max(...sizes)-n)*.5);
   for(const r of [...steps].sort((a,b)=>a.id.localeCompare(b.id,'en',{numeric:true}))){
     const col=flowLanes.indexOf(laneOf(r)),x=2048+col*GX;
     if(pos.has(r.id)){slots[col]++;continue}
     while(collision(x,2048+slots[col]*GY,true))slots[col]++;
     pos.set(r.id,{x,y:2048+slots[col]++*GY});
   }
   return {byId,base:pos,collision,edges};
 },[steps]);
 const pos=ghost?new Map(base).set(ghost.id,ghost.p):base;
 const source=byId.get(wire),selected=byId.get(active);
 const from=edge&&byId.get(edge.from),to=edge&&byId.get(edge.to);
 const available=!!from&&!!to&&predecessors(to).includes(from.id);
 const end=(id:string,out=false)=>{const p=pos.get(id)!;return {x:p.x+(out?W:0),y:p.y+H/2}};
 function center(z?:number,initial=false){
  const el=area.current;if(!el)return;
  const all=Array.from(pos.values());
  const minX=all.length?Math.min(...all.map(p=>p.x)):2048,minY=all.length?Math.min(...all.map(p=>p.y)):2048;
  const width=Math.max(minX,...all.map(p=>p.x))+W-minX,height=Math.max(minY,...all.map(p=>p.y))+H-minY;
  const scale=z??limit(Math.min(1,(el.clientWidth-68)/width,(el.clientHeight-62)/height));
  if(initial&&(el.clientWidth<620||scale<.46)&&all.length>1){
    const firstY=Math.min(...all.filter(p=>p.x===minX).map(p=>p.y));
    const z=limit(Math.min(.94,(el.clientWidth-52)/W));
    setView({x:(el.clientWidth<620?26:Math.max(34,(el.clientWidth-width*z)/2))-minX*z,y:32-firstY*z,z});return;
  }
  setView({x:(el.clientWidth-width*scale)/2-minX*scale,y:(el.clientHeight-height*scale)/2-minY*scale,z:scale});
 }
 const latestCenter=useRef(center);
 useLayoutEffect(()=>{latestCenter.current=center});
 useLayoutEffect(()=>{latestCenter.current(undefined,true);const el=area.current!;let w=el.clientWidth;const observer=new ResizeObserver(()=>{
   if(w!==el.clientWidth){w=el.clientWidth;latestCenter.current(undefined,true)}
 });observer.observe(el);return ()=>observer.disconnect()},[wide]);
 function transformFor(v:typeof view){return 'translate3d('+(rtl?-v.x:v.x)+'px,'+v.y+'px,0) scale('+v.z+')'}
 function gridFor(v:typeof view){
   const step=Math.max(12,24*v.z);
   return (rtl?-v.x:v.x)%step+'px '+v.y%step+'px';
 }
 // Only translate the board during a pan. Commit its viewport once on release.
 function paintPan(v:typeof view){
   if(layer.current)layer.current.style.transform=transformFor(v);
   if(area.current)area.current.style.backgroundPosition=gridFor(v);
 }
 function cancel(){if(drag.current?.kind==='pan')paintPan(view);offerAt(null);drag.current=null;pan(false);place(null);link('');pointTo(null);aim('');fail('')}
 function clear(){cancel();choose(null);activate('')}
 useLayoutEffect(()=>{
  function escape(e:KeyboardEvent){if(e.key!=='Escape'||document.querySelector('[role=dialog]'))return;
   if(wire||active||edge||drag.current)clear();else expand(false)}
  window.addEventListener('keydown',escape);
  return ()=>window.removeEventListener('keydown',escape);
 },[wide,wire,active,edge,view]);
 useLayoutEffect(()=>{
   if(!wide)return;
   document.body.classList.add('kc-expanded');
   const main=document.querySelector<HTMLElement>('.studio');
   if(main)main.inert=true;
   area.current?.closest('section')?.querySelector<HTMLButtonElement>('.kc-top button:last-child')?.focus({preventScroll:true});
   return ()=>{
     document.body.classList.remove('kc-expanded');
     if(main)main.inert=false;
   };
 },[wide]);
 function relative(x:number,y:number){const r=area.current!.getBoundingClientRect();return {x:rtl?r.right-x:x-r.left,y:y-r.top}}
 function logical(p:Point){return {x:(p.x-view.x)/view.z,y:(p.y-view.y)/view.z}}
 function zoom(z:number,p?:Point){
  if(drag.current)return;
  const el=area.current!,mid=p||{x:el.clientWidth/2,y:el.clientHeight/2};
  setView(v=>({x:mid.x-(mid.x-v.x)*limit(z)/v.z,y:mid.y-(mid.y-v.y)*limit(z)/v.z,z:limit(z)}));
 }
 useLayoutEffect(()=>{
   const el=area.current!;
   function wheel(e:WheelEvent){if(!e.ctrlKey&&!e.metaKey)return;e.preventDefault();zoom(view.z*Math.exp(-e.deltaY*.002),relative(e.clientX,e.clientY))}
   el.addEventListener('wheel',wheel,{passive:false});return ()=>el.removeEventListener('wheel',wheel);
 },[view.z,rtl,wide]);
 function add(p?:Point){
  const el=area.current!,mid=p||logical({x:el.clientWidth/2,y:el.clientHeight/2});
  let x=snap(mid.x-W/2),y=snap(mid.y-H/2);
  if(source&&!p){const origin=pos.get(source.id)!;x=snap(origin.x+GX);y=snap(origin.y)}
  let tries=0;while(collision(x,y)&&tries++<steps.length+3)y=snap(y+GY);
  setView(v=>({...v,x:el.clientWidth/2-(x+W/2)*v.z,y:el.clientHeight/2-(y+H/2)*v.z}));
  create({x,y},source);clear();
 }
 function report(message:string){fail(message);toast.error(message)}
 async function commit(r:Row,before:Point|string[],after:Point|string[],mode=0){
  if(saving)return;
  wait(true);fail('');
  try{
    await change(r,Array.isArray(after)?{flowAfter:after}:{flowPoint:after});
    const h={id:r.id,before,after};
    if(mode===-1){undo(q=>q.slice(0,-1));redo(q=>[...q,{id:r.id,before:after,after:before}])}
    else {undo(q=>[...q.slice(-39),h]);redo(q=>mode===1?q.slice(0,-1):[])}
    choose(null);
  }catch(e:any){report(e.message)}finally{wait(false);place(null)}
 }
 function timeTravel(mode:number){
  const entry=(mode===-1?past:future).at(-1);if(!entry)return;
  const r=byId.get(entry.id),expected=mode===-1?entry.after:entry.before;
  if(!r||JSON.stringify(Array.isArray(expected)?predecessors(r):pos.get(entry.id))!==JSON.stringify(expected)){
   undo([]);redo([]);report(l('المهمة اتعدّلت. راجع اللوحة من جديد.','The task changed. Check the board again.'));return}
  void commit(r,expected,mode===-1?entry.before:entry.after,mode);
 }
 function connect(a:string,b:string){
   const target=byId.get(b);cancel();choose(null);
   if(!target||!byId.has(a))return;
   if(!canEdit(target))return report(l('تعديل روابط المهمة دي متاح للمسؤول عنها أو المدير.','Only the assignee or a manager can change this task.'));
   if(a===b)return report(l('اختار مهمة تانية.','Choose another task.'));
   const refs=predecessors(target);
   if(refs.includes(a)){choose({from:a,to:b});return}
   void commit(target,refs,[...refs,a]);
 }
 function start(e:PE,kind:Drag['kind'],r?:Row){
  if(e.button!==0||(saving&&kind!=='pan')||drag.current)return;
  if(kind==='node'&&wire&&r){connect(wire,r.id);return}
  e.preventDefault();e.stopPropagation();fail('');choose(null);
  const p=relative(e.clientX,e.clientY);
  if(kind==='wire'&&r){offerAt(null);link(r.id);pointTo(null);activate('')}
  if(kind==='node'&&r){activate(r.id);if(!canMove(r))return}
  if(kind==='pan'){if(!wire&&!saving)clear();pan(true)}
  drag.current={kind,screen:{x:e.clientX,y:e.clientY},id:r?.id||'',start:p,origin:r?pos.get(r.id)!:view,pointer:e.pointerId,version:r?.version,moved:false};
  area.current!.setPointerCapture(e.pointerId);
 }
 function move(e:PE){
  const op=drag.current;
  if(!op||op.pointer!==e.pointerId)return;
  const dx=(rtl?-1:1)*(e.clientX-op.screen.x),dy=e.clientY-op.screen.y;
  if(!op.moved&&Math.hypot(dx,dy)<4)return;
  op.moved=true;
  if(op.kind==='pan')paintPan({x:op.origin.x+dx,y:op.origin.y+dy,z:view.z});
  if(op.kind==='node')place({id:op.id,p:{x:snap(op.origin.x+dx/view.z),y:snap(op.origin.y+dy/view.z)}});
  if(op.kind==='wire'){
    pointTo(logical({x:op.start.x+dx,y:op.start.y+dy}));aim(document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>('[data-node]')?.dataset.node||'');
  }
 }
 function finish(e:PE){
  const op=drag.current;if(!op||op.pointer!==e.pointerId)return;
  drag.current=null;pan(false);
  if(op.kind==='pan'){
   if(!op.moved)clear();
   else{
    const end={x:op.origin.x+(rtl?-1:1)*(e.clientX-op.screen.x),y:op.origin.y+e.clientY-op.screen.y,z:view.z};
    paintPan(end);setView(end);
   }
  }
  if(area.current!.hasPointerCapture(op.pointer))area.current!.releasePointerCapture(op.pointer);
  if(op.kind==='node'&&ghost){
   const row=byId.get(op.id);if(!row||row.version!==op.version){cancel();report(l('المهمة اتغيرت أثناء السحب.','Task changed while dragging.'));return}
   if([...pos].some(([id,p])=>id!==op.id&&overlaps(p,ghost.p))){
     place(null);report(l('فيه كارت هنا. حرّك المهمة لمكان فاضي.','This space is taken. Move the task to an empty spot.'));return;
   }
   if(ghost.p.x===op.origin.x&&ghost.p.y===op.origin.y)place(null);
   else void commit(row,op.origin,ghost.p);
  }
  if(op.kind==='wire'&&op.moved){
   const target=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>('[data-node]')?.dataset.node;
   if(target)connect(op.id,target);
   else if(canAdd&&document.elementFromPoint(e.clientX,e.clientY)===area.current){
     const p=logical(relative(e.clientX,e.clientY));
     pointTo(p);offerAt(p);aim('');
   }else cancel();
  }
 }
 function keys(e:KE,r:Row){
   if(saving||!canMove(r)||!e.key.startsWith('Arrow'))return;
   e.preventDefault();const amount=e.shiftKey?64:16,p=pos.get(r.id)!;
   const dx=e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0,dy=e.key==='ArrowUp'?-1:e.key==='ArrowDown'?1:0;
   const next={x:snap(p.x+amount*dx*(rtl?-1:1)),y:snap(p.y+amount*dy)};
   if([...pos].some(([id,q])=>id!==r.id&&overlaps(q,next)))return report(l('فيه كارت هنا. اختار مكان تاني.','This space is taken. Choose another spot.'));
   void commit(r,p,next);
 }
 // Card contents are independent of the pointer and viewport.
 const cards=useMemo(()=>new Map(steps.map(r=>{
    const i=flowLanes.indexOf(laneOf(r)),locked=predecessors(r).some(id=>byId.get(id)?.data.status!=='مكتملة');
    const title=name(r.data.title),date=shortDate(r.data.due);
    return [r.id,{title,i,content:<>
     <div className="kc-node-header"><Grip size={16}/><span>{columns[i]}</span>
      <button title={l('فتح المهمة','Open task')+' · '+title} onClick={()=>open(r)}><Pencil size={14}/></button></div>
     <div className="kc-data"><Avatar email={r.owner} name={who(r)} size={30}/><strong title={title+' · '+who(r)} dir="auto">{title}</strong></div>
     <footer><span>{locked?<LockKeyhole/>:r.data.status==='مكتملة'?<CheckCheck/>:null}{state(r)}</span>{date&&<span><CalendarDays/>{date}</span>}</footer>
    </>} ] as const
 })),[steps,name,columns,who,state,open,byId]);
 const tip=error||(saving?l('جارٍ الحفظ…','Saving…'):source?l('اختار المهمة التالية أو أضف خطوة جديدة','Choose the next task or add a step'):l('اسحب الكروت، ووصّل من النقطة الزرقاء. اسحب الخلفية للتنقّل.','Drag cards, connect from a blue dot or drag the background to pan.'));
 const canvas=<section className={'kc-canvas'+(wide?' kc-wide':'')} aria-label={l('بناء سير العمل','Workflow builder')}>
  <div className="kc-top">
   {canAdd&&<button className="kc-add" onClick={()=>add()} disabled={saving}><Plus/>{source?l('خطوة تالية','Add next'):l('إضافة خطوة','Add step')}</button>}
   <span>{steps.length} {l('مهام','tasks')} · {edges.length} {l('روابط','links')}</span>
   <div/>
   <button title={l('تراجع','Undo')} onClick={()=>timeTravel(-1)} disabled={!past.length||saving}><Undo2/></button>
   <button title={l('إعادة','Redo')} onClick={()=>timeTravel(1)} disabled={!future.length||saving}><Redo2/></button>
   <i/>
   <button title={l('تصغير','Zoom out')} onClick={()=>zoom(view.z/1.2)}><Minus/></button>
   <button className="kc-zoom" onClick={()=>center(1)} title={l('حجم طبيعي','Actual size')}>{view.z<.01?'<1':Math.round(view.z*100)}%</button>
   <button title={l('تكبير','Zoom in')} onClick={()=>zoom(view.z*1.2)}><Plus/></button>
   <button title={l('إظهار الكل','Fit view')} onClick={()=>center()}><Scan/></button>
   <button title={wide?l('تصغير اللوحة','Collapse'):l('تكبير اللوحة','Expand')} onClick={()=>expand(!wide)}>{wide?<Minimize2/>:<Maximize2/>}</button>
  </div>
  <div className={'kc-surface'+(panning?' panning':'')+(wire?' wiring':'')} ref={area}
    onPointerMove={move} onPointerUp={finish} onPointerCancel={cancel} onLostPointerCapture={e=>{if(drag.current?.pointer===e.pointerId)cancel()}}
    onPointerDown={e=>{if(e.target===e.currentTarget)start(e,'pan')}}
    onDoubleClick={e=>{if(canAdd&&e.target===e.currentTarget)add(logical(relative(e.clientX,e.clientY)))}}
    style={{backgroundPosition:gridFor(view),backgroundSize:Math.max(12,24*view.z)+'px '+Math.max(12,24*view.z)+'px'}}>
   {!steps.length&&<div className="kc-empty"><MousePointer2/><b>{l('ابدأ بأول مهمة','Start with one task')}</b>
   {canAdd&&<button onClick={()=>add()}><Plus/>{l('إضافة خطوة','Add step')}</button>}</div>}
   {offer&&source&&<button className="kc-offer" onClick={()=>add(offer)}
    style={{insetInlineStart:Math.max(6,Math.min((area.current?.clientWidth||280)-150,view.x+offer.x*view.z-72)),
     top:Math.max(6,Math.min((area.current?.clientHeight||350)-52,view.y+offer.y*view.z-22))}}>
    <Plus size={16}/>{l('خطوة تالية','Add next')}</button>}
   <div className="kc-layer" ref={layer} style={{transformOrigin:rtl?'100% 0':'0 0',transform:transformFor(view)}}>
   <svg width="1" height="1" className="kc-lines" aria-label={l('روابط المهام','Task links')} style={{transform:rtl?'scaleX(-1)':'none'}}>
    {edges.map(e=>{
     const a=byId.get(e.from)!,b=byId.get(e.to)!,pending=a.data.status!=='مكتملة',target=end(b.id);
     const d=path(end(a.id,true),target),focused=e.from===from?.id&&e.to===to?.id;
     return <g key={a.id+'_'+b.id} className={(pending?'waiting ':'')+(focused?'chosen ':'')+(owner&&a.owner!==owner&&b.owner!==owner?'dim':'')}>
      <path d={d} className="kc-line"/><path d={'M'+(target.x-17)+' '+(target.y-5)+'l7 5-7 5'} className="kc-arrow"/>
      <path className="kc-hit" d={d} role="button" tabIndex={0} aria-label={edgeLabel(a,b,name)} onClick={()=>{clear();choose(e)}}
       onKeyDown={k=>{if(k.key==='Enter'||k.key===' '){k.preventDefault();clear();choose(e)}}}/>
     </g>})}
    {source&&cursor&&<path className={offer?'kc-drawing pinned':'kc-drawing'} d={path(end(source.id,true),cursor)}/>}
   </svg>
   {steps.map(r=>{
    const p=base.get(r.id)!,{title,i,content}=cards.get(r.id)!;
    const offset=ghost?.id===r.id?'translate3d('+((ghost.p.x-p.x)*(rtl?-1:1))+'px,'+(ghost.p.y-p.y)+'px,0)':undefined;
    return <article data-node={r.id} className={'kc-node phase-'+i+(r.id===active||wire===r.id?' selected':'')+(hover===r.id?' target':'')+(ghost?.id===r.id?' moving':'')+(owner&&r.owner!==owner?' dim':'')}
     key={r.id} style={{insetInlineStart:p.x,top:p.y,width:W,height:H,transform:offset}}
     onPointerDown={e=>{if(!(e.target as Element).closest('button'))start(e,'node',r)}} onDoubleClick={e=>{if(!(e.target as Element).closest('button'))open(r)}}>
     {content}
     <button className="kc-port in" aria-label={l('مدخل','Input')+' · '+title} title={l('مدخل المهمة','Input')} onClick={()=>wire?connect(wire,r.id):activate(r.id)}/>
     <button className="kc-port out" aria-label={l('توصيل من','Connect from')+' · '+title} title={l('اسحب لتوصيل مهمة تالية','Drag to connect a successor')}
      onPointerDown={e=>start(e,'wire',r)} onClick={e=>{if(!e.detail){clear();link(r.id)}}} onKeyDown={e=>keys(e,r)}/>
    </article>
   })}
   </div>
  </div>
  <footer className="kc-help" aria-live="polite">
   {available?<><span>{name(from.data.title)} {rtl?<ArrowLeft/>:<ArrowRight/>} {name(to.data.title)}</span>
    {canEdit(to)&&<button className="kc-unlink" disabled={saving} onClick={()=>void commit(to,predecessors(to),predecessors(to).filter(id=>id!==from.id))}><Unlink2/>{l('فصل الرابط','Disconnect')}</button>}</>:
    <span>{source?<MousePointer2/>:<Move/>}{tip}</span>}
   {selected&&!source&&!available&&<button onClick={()=>open(selected)}><Pencil/>{l('التفاصيل','Details')}</button>}
   {(wire||active||edge||error)&&<button title={l('إلغاء','Cancel')} onClick={clear}><X/></button>}
  </footer>
 </section>;
 return wide?createPortal(canvas,document.body):canvas;
}
