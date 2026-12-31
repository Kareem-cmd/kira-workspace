import {createContext,useContext,useEffect,useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {Activity,ArrowDown,ArrowUpLeft,Check,ChevronDown,Clock3,Hash,LockKeyhole,MessageCircle,MessagesSquare,MoreHorizontal,Paperclip,Play,Plus,RefreshCw,Search,Send,UsersRound,Waypoints,Volume2,VolumeX,X} from 'lucide-react';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {direction,lang as l,locale,t} from '@/lib/locale';
import {supabase} from '@/lib/supabase';
import {type Row,type Member,type Activity as OldEvent} from '@/lib/model';
import {useRefreshOn} from './live';
import {Avatar} from './profile';
import {type Message as ChatMessage,type Draft,MessageBody,ComposerTools,upload} from './chat-media';
import {messageRoom} from './device-push';
import {cue} from './effects';
import {toast} from 'sonner';
import './team-space.css';
import './chat-media.css';

type StatusInfo={busy:boolean;task:string|null;joined:boolean};
type Entry={id:string;at:string;actor:string;kind:string;verb:string;title?:string;target?:string};
type Incoming=Record<string,{id:string;sender:string;mentioned:boolean;at:string}>;
type Snapshot={feed:Entry[];roster:Record<string,StatusInfo>};
type Counts=Record<string,number>;
type Request=(op:string,p?:Record<string,unknown>)=>Promise<any>;
type TeamProps={members:Member[];me:Member;rows:Row[];online:string[]|null;tour:boolean;open:(r:Row)=>void;activities:OldEvent[]};
type TeamState=TeamProps & Snapshot & {
 counts:Counts;request:Request;show:(room:string)=>void;expand:(actor:string)=>void;
 retry:()=>void;failed:boolean;loading:boolean;countsFailed:boolean;reloadCounts:()=>void;
};
const Team=createContext<TeamState|null>(null);
const useTeam=()=>useContext(Team)!;
const stamp=(s:string)=>new Date(s).toLocaleString(locale(),{timeZone:'Africa/Cairo',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
const clock=(s:string)=>new Date(s).toLocaleTimeString(locale(),{timeZone:'Africa/Cairo',hour:'2-digit',minute:'2-digit'});
const names:Record<string,[string,string]>={
 task:['مهمة','task'],client:['عميل','client'],deal:['فرصة','deal'],project:['مشروع','project'],document:['مستند','document'],payment:['دفعة','payment'],
 note:['تواصل','contact note'],finance:['حركة مالية','finance entry'],settings:['إعدادات المساحة','workspace settings'],profile:['ملفه الشخصي','profile'],
 meeting:['اجتماع','meeting'],service:['خدمة','service'],member:['عضو','member'],link:['رابط عميل','client link'],
};
const verbs:Record<string,[string,string]>={
 add:['أضاف','Added'],edit:['حدّث','Updated'],assign:['أسند','Assigned'],comment:['علّق على','Commented on'],start:['بدأ مؤقّت','Started timer for'],
 stop:['أوقف مؤقّت','Stopped timer for'],state:['غيّر حالة','Changed status of'],date:['عدّل موعد','Changed deadline for'],review:['طلب مراجعة','Requested review of'],
 finish:['أكمل','Completed'],won:['كسب','Won'],move:['حرّك كارت','Moved'],connect:['عدّل روابط','Changed links for'],attach:['رفع مرفقًا في','Attached a file to'],
 detach:['حذف مرفقًا من','Removed a file from'],remove:['حذف','Removed'],restore:['استعاد','Restored'],share:['أنشأ','Created'],cancel:['ألغى','Cancelled'],
};
function describe(e:Entry){
 if(e.kind==='sample')return e.title;
 return l(...(verbs[e.verb]||verbs.edit))+' '+l(...(names[e.kind]||['سجل','record']));
}
const api:Request=async(op,p={})=>{
 if(!supabase)throw Error();
 const {data,error}=await supabase.rpc('kira_team',{p:{...p,op}}).retry(false).abortSignal(AbortSignal.timeout(12000));
 if(error||!data)throw Error(error?.message||'missing');
 return data;
};
function examples({activities,members,rows,me}:TeamProps):Snapshot{
 const feed=activities.map(x=>({id:x.id,at:x.createdAt,actor:members.find(m=>m.email===x.actor||m.name===x.actor)?.email||x.actor,kind:'sample',verb:'edit',title:x.message,target:x.clientId}));
 const roster:Snapshot['roster']={};
 for(const m of members){
  const task=rows.find(r=>r.kind==='task'&&(m.email===me.email?r.started:m.email===members[2]?.email&&r.owner===m.email&&r.data.status!=='مكتملة'));
  roster[m.email]={joined:true,busy:!!task,task:task?.id||null};
 }
 return {feed:feed.sort((a,b)=>b.at.localeCompare(a.at)),roster};
}

export function TeamSpace({children,...props}:TeamProps & {children:ReactNode}){
 const {tour,me,members}=props;
 const [snapshot,put]=useState<Snapshot>({feed:[],roster:{}}),[counts,setCounts]=useState<Counts>({});
 const [loading,wait]=useState(!tour),[failed,fail]=useState(false),[countsFailed,countFail]=useState(false);
 const [room,pick]=useState<string|null>(null),[actor,filter]=useState<string|null>(null);
 const drafts=useRef(new Map<string,Draft>());
 const previous=useRef<Incoming|null>(null);
 const [muted,mute]=useState(()=>{try{return localStorage.getItem('kira-chat-muted')==='yes'}catch{return false}});
 const currentRoom=useRef(room);
 currentRoom.current=room;
 const demo=useRef(new Map<string,ChatMessage[]>());
 const seq=useRef(0),serial=useRef(0);
 const request:Request=tour?async(op,p={})=>{
   const key=String(p.room||'');
   if(op==='send'){
     const list=demo.current.get(key)||[];
     if(!list.some(x=>x.id===p.nonce)){
      const parent=list.find(v=>v.id===p.reply);
      list.push({sender:me.email,id:String(p.nonce),at:new Date().toISOString(),body:String(p.body),files:drafts.current.get(key)?.files,
        mentions:p.mentions as string[],reply:parent?{id:parent.id,sender:parent.sender,body:parent.body,file:parent.files?.[0]?.name}:undefined});
     }
     demo.current.set(key,list);
   }
   if(op==='react')demo.current.set(key,(demo.current.get(key)||[]).map(m=>m.id===p.id?{...m,reactions:p.mark?{[me.email]:String(p.mark)}:{}}:m));
   return {messages:[...(demo.current.get(key)||[])],unread:{},feed:examples(props).feed.filter(f=>!p.actor||f.actor===p.actor)};
 }:api;
 async function sync(){
   if(tour)return;
   const n=++seq.current;
   try{
     const value:Snapshot=await request('summary');
     if(n===seq.current){put(value);fail(false)}
   }catch{if(n===seq.current){put({feed:[],roster:{}});fail(true)}}
   finally{if(n===seq.current)wait(false)}
 }
 async function reloadCounts(){
   if(tour)return;
   const n=++serial.current;
   try{
     const {unread,latest={}}:{unread:Counts;latest?:Incoming}=await request('counts');
     if(n!==serial.current)return;
     setCounts(unread);countFail(false);
     const baseline=previous.current;
     previous.current=latest;
     if(!baseline||document.hidden)return;
     const arrivals=Object.entries(latest).filter(([key,v])=>v.sender!==me.email&&(!baseline[key]||BigInt(v.id)>BigInt(baseline[key].id)));
     if(!arrivals.length)return;
     if(!muted)cue('spark');
     for(const [key,v] of arrivals){
       if(key===currentRoom.current)continue;
       const sender=members.find(m=>m.email===v.sender)?.name||l('عضو','Member');
       toast(v.mentioned?l('إشارة من ','Mention from ')+sender:l('رسالة جديدة من ','New message from ')+sender,{
        id:'kira-chat-'+key,closeButton:true,description:key?l('رسالة خاصة','Direct message'):l('شات الفريق','Team chat'),
        action:{label:l('فتح','Open'),onClick:()=>show(key)},duration:6500
       });
     }
   }catch{if(n===serial.current)countFail(true)}
 }
 useEffect(()=>{void sync();void reloadCounts();return ()=>{seq.current++;serial.current++}},[me.email,tour]);
 useRefreshOn(['workspace','roster','thread','profiles','files'],sync);
 useRefreshOn(['chat','receipt','roster'],reloadCounts);
 const current=tour?examples(props):snapshot;
 useEffect(()=>{
   if(room&&!members.some(m=>m.active&&m.email===room))pick(null);
 },[members,room]);
 useEffect(()=>{if(room!==null)toast.dismiss('kira-chat-'+room)},[room]);
 useEffect(()=>{
   if(tour||!('serviceWorker' in navigator))return;
   let active=true;
   const route=async(query:string)=>{
     const params=new URLSearchParams(query);
     const message=params.get('chatMessage'),task=params.get('task');
     if(task&&/^[a-f0-9-]{36}$/.test(task)){
       const row=props.rows.find(r=>r.kind==='task'&&r.id===task);
       if(row){pick(null);filter(null);props.open(row)}
       else toast(l('مهمة جديدة. حدّث البيانات لفتحها.','Refresh to open the new task.'),{action:{label:l('فتح','Open'),onClick:()=>location.assign('?task='+task)}});
       return;
     }
     if(!message||!/^\d{1,20}$/.test(message))return;
     try{
       const key=await messageRoom(message);
       if(!active)return;
       if(key===null)throw Error();
       const url=new URL(location.href);url.searchParams.delete('chatMessage');
       history.replaceState(history.state,'',url.href);show(key);
     }catch{if(active)toast.error(l('تعذّر فتح المحادثة','Chat unavailable'))}
   };
   const listen=(e:MessageEvent)=>{if(e.data?.type==='kira-notification'&&typeof e.data.query==='string')void route(e.data.query)};
   navigator.serviceWorker.addEventListener('message',listen);
   if(new URLSearchParams(location.search).has('chatMessage'))void route(location.search);
   return ()=>{active=false;navigator.serviceWorker.removeEventListener('message',listen)};
 },[me.email,tour,props.rows]);
 function show(key:string){filter(null);pick(key)}
 function expand(email:string){pick(null);filter(email)}
 return <Team.Provider value={{...props,...current,counts,request,show,expand,failed,loading,countsFailed,reloadCounts,retry:()=>{void sync();void reloadCounts()}}}>
  {children}
  {actor!==null&&<ActivityDialog initial={actor} close={()=>filter(null)}/>}
  {room!==null&&<ChatDialog muted={muted} toggleSound={()=>{try{localStorage.setItem('kira-chat-muted',muted?'no':'yes')}catch{}mute(!muted);if(muted)cue('spark')}} room={room} choose={pick} drafts={drafts.current} close={()=>pick(null)}/>}
 </Team.Provider>
}

function statusOf(ctx:TeamState,m:Member){
 const info=ctx.roster[m.email],online=ctx.online?.includes(m.email);
 const busy=online&&info?.busy;
 const task=info?.busy&&ctx.online?ctx.rows.find(x=>x.kind==='task'&&x.id===info?.task):undefined;
 const state=!m.active?'paused':!ctx.online?'unknown':!online?'offline':busy?'busy':'online';
 const label=state==='paused'?t('موقوف'):state==='unknown'?l('الحالة غير متاحة','Status unavailable'):state==='offline'?l('غير متصل','Offline'):
    state==='busy'?l('مشغول','Busy'):l('متصل','Online');
 const timer=task?(online?'':l('مؤقّت شغّال · ','Timer running · '))+task.data.title:'';
 return {state,label,task,summary:timer?label+' · '+timer:label};
}
export function TeamStatus({person}:{person:Member}){
 const ctx=useContext(Team);
 if(!ctx)return null;
 const {state,summary}=statusOf(ctx,person);
 return <span className="kt-state" data-state={state} title={summary}><i/><span>{summary}</span></span>;
}
function Badge({n}:{n:number}){
 return n>0?<span className="kt-badge">{n>99?'99+':n.toLocaleString(locale())}</span>:null;
}
export function MessageMember({person}:{person:Member}){
 const ctx=useTeam();
 if(!person.active||person.email===ctx.me.email)return null;
 return <button type="button" className="kt-circle" title={l('مراسلة ','Message ')+person.name} aria-label={l('مراسلة ','Message ')+person.name} onClick={()=>ctx.show(person.email)}><MessageCircle size={17}/><Badge n={ctx.counts[person.email]}/></button>;
}
export function ChatButton(){
 const ctx=useTeam();
 const unread=Object.values(ctx.counts).reduce((a,b)=>a+b,0);
 const label=l('المحادثات','Chat')+(unread?' · '+unread:'');
 const target=ctx.counts['']?'':ctx.members.find(m=>m.active&&ctx.counts[m.email])?.email||'';
 return <button type="button" className="round kt-chat" title={label} aria-label={label} onClick={()=>ctx.show(target)}><MessagesSquare size={19}/><Badge n={unread}/>{ctx.countsFailed&&<i/>}</button>;
}
function Retry({run}:{run:()=>void}){
 return <button type="button" className="kt-retry" onClick={run}><RefreshCw size={15}/>{l('تعذّر التحديث، حاول تاني','Could not refresh. Retry')}</button>;
}
function Timeline({list,close,small=false}:{list:Entry[];close?:()=>void;small?:boolean}){
 const ctx=useTeam();
 if(ctx.failed)return <Retry run={ctx.retry}/>;
 if(ctx.loading)return <p className="kt-empty">{l('جارٍ تحميل النشاط…','Loading activity…')}</p>;
 if(!list.length)return <div className="kt-empty"><Activity size={22}/>{l('مفيش نشاط متاح لسه','No activity to show yet')}</div>;
 return <div className="kt-timeline">{list.map(e=>{
  const member=ctx.members.find(m=>m.email===e.actor),name=member?.name||e.actor;
  const r=ctx.rows.find(row=>row.id===e.target);
  const Icon=({start:Play,stop:Clock3,comment:MessageCircle,move:Waypoints,connect:Waypoints,add:Plus,finish:Check,won:Check,attach:Paperclip} as Record<string,typeof Play>)[e.verb]||Activity;
  return <button type="button" key={e.id} className="kt-entry" disabled={!r} onClick={()=>{if(r){close?.();ctx.open(r)}}}>
   <span className="kt-icon"><Avatar email={e.actor} name={name} size={36}/><i data-action={e.verb}><Icon size={11}/></i></span>
   <span className="kt-info"><strong><bdi>{name}</bdi></strong> <span>{describe(e)}</span>
    {e.kind!=='sample'&&e.title&&<bdi className="kt-item">{e.title}</bdi>}
   </span>
   <time dateTime={e.at} title={stamp(e.at)}>{small&&new Date(e.at).toDateString()===new Date().toDateString()?clock(e.at):stamp(e.at)}</time>
  </button>
 })}</div>;
}
function ActivityDialog({initial,close}:{initial:string;close:()=>void}){
 const ctx=useTeam();
 const [actor,pick]=useState(initial),[items,put]=useState<Entry[]|null>(null),[failed,fail]=useState(false),[attempt,retry]=useState(0);
 useEffect(()=>{
  let active=true;
  if(!actor)return;
  ctx.request('feed',{actor}).then(v=>{if(active){put(v.feed);fail(false)}}).catch(()=>{if(active)fail(true)});
  return ()=>{active=false};
 },[actor,ctx.tour?null:ctx.feed,attempt]);
 return <Dialog open onOpenChange={v=>!v&&close()}><DialogContent showCloseButton={false} dir={direction()} className="kt-modal kt-activity">
  <div className="kt-title"><Activity/><DialogTitle>Activity</DialogTitle><button onClick={close} aria-label={l('إغلاق','Close')}><X/></button></div>
  <div className="kt-select"><DialogDescription>{l('آخر ٨٠ إجراء متاح لحسابك','Latest 80 actions available to you')}</DialogDescription>
   <select aria-label={l('تصفية حسب العضو','Filter by member')} value={actor} onChange={e=>{put(null);fail(false);pick(e.target.value)}}>
    <option value="">{l('كل الفريق','All members')}</option>
    {ctx.members.map(m=><option value={m.email} key={m.email}>{m.name}</option>)}
   </select>
  </div>
  <div className="kt-scroll">{actor&&failed?<Retry run={()=>retry(x=>x+1)}/>:actor&&!items?<p className="kt-empty">{l('جارٍ التحميل…','Loading…')}</p>:<Timeline list={actor?items||[]:ctx.feed} close={close}/>}</div>
 </DialogContent></Dialog>;
}
function ordered(ctx:TeamState){
 const rank=(m:Member)=>['busy','online','offline','unknown','paused'].indexOf(statusOf(ctx,m).state);
 return ctx.members.filter(m=>m.active).sort((a,b)=>rank(a)-rank(b));
}
export function TeamPanels({owner}:{owner:string}){
 const ctx=useTeam(),team=ordered(ctx);
 const list=ctx.feed.filter(e=>!owner||e.actor===owner);
 return <div className="kt-grid">
  <section className="kt-card" aria-label="Activity">
   <div className="kt-title"><Activity size={20}/><h2>Activity</h2>
    <button type="button" onClick={()=>ctx.expand(owner)}>{l('سجل النشاط','View activity')}<ArrowUpLeft size={15}/></button>
   </div>
   <Timeline list={list.slice(0,4)} small/>
  </section>
  <section className="kt-card" aria-label={l('الفريق الآن','Team now')}>
   <div className="kt-title"><UsersRound size={20}/><h2>{l('الفريق الآن','Team now')}</h2>
    {ctx.online&&<small>{team.filter(m=>ctx.online!.includes(m.email)).length} / {team.length} {l('متصل','online')}</small>}
    <button type="button" onClick={()=>ctx.show('')}><MessagesSquare size={16}/>{l('شات الفريق','Team chat')}</button>
   </div>
   <div className="kt-people">{team.map(m=>{
    const s=statusOf(ctx,m),self=m.email===ctx.me.email;
    return <div className="kt-person" key={m.email}>
     <Avatar email={m.email} name={m.name} size={36}/>
     <div className="kt-info"><bdi>{m.name}</bdi>{self&&<small className="kt-me">{l('أنا','Me')}</small>}
     {s.task?<button className="kt-task" onClick={()=>ctx.open(s.task!)}><TeamStatus person={m}/></button>:<TeamStatus person={m}/>}</div>
     <MessageMember person={m}/>
    </div>
   })}</div>
  </section>
 </div>;
}

type Drafts=Map<string,Draft>;
function ChatDialog({room,choose,close,drafts,muted,toggleSound}:{muted:boolean;toggleSound:()=>void;room:string;choose:(r:string)=>void;close:()=>void;drafts:Drafts}){
 const ctx=useTeam(),[search,find]=useState(''),[picker,toggle]=useState(false);
 const recipient=ctx.members.find(m=>m.active&&m.email===room);
 const team=ordered(ctx).filter(m=>m.email!==ctx.me.email&&m.name.toLowerCase().includes(search.trim().toLowerCase()));
 function select(r:string){choose(r);toggle(false);find('')}
 useEffect(()=>{
   const mq=window.matchMedia('(max-width:680px)');
   const reset=()=>toggle(false);
   mq.addEventListener('change',reset);
   return ()=>mq.removeEventListener('change',reset);
 },[]);
 const group=l('شات الفريق','Team chat');
 const title=recipient?.name||group;
 return <Dialog open onOpenChange={v=>!v&&close()}>
  <DialogContent dir={direction()} showCloseButton={false} onOpenAutoFocus={e=>e.preventDefault()} className="kt-modal kt-messages" data-picker={picker}>
   <div className="kt-title"><MessagesSquare size={22}/><DialogTitle>{l('المحادثات','Chat')}</DialogTitle>
    <button className="km-sound" type="button" data-silent aria-pressed={!muted} title={muted?l('تشغيل الإشعارات الصوتية','Unmute messages'):l('كتم إشعارات الشات','Mute messages')} aria-label={l('صوت رسائل الشات','Message sound')} onClick={toggleSound}>{muted?<VolumeX size={17}/>:<Volume2 size={17}/>}</button>
    <button className="kt-close" onClick={close} aria-label={l('إغلاق','Close')}><X size={20}/></button>
   </div>
   <DialogDescription className="sr-only">{l('اختار الفريق أو عضو لبدء محادثة','Choose the team or a member to start chatting')}</DialogDescription>
   <div className="kt-chat-grid">
   <aside className="kt-rooms">
    <label><Search size={16}/><input value={search} onChange={e=>find(e.target.value)} placeholder={l('ابحث عن عضو','Find a teammate')} aria-label={l('ابحث عن عضو','Find a teammate')}/></label>
    {ctx.countsFailed&&<Retry run={ctx.reloadCounts}/>}
    <button type="button" aria-pressed={!room} onClick={()=>select('')}><span className="kt-group"><Hash size={18}/></span><b>{group}</b><Badge n={ctx.counts['']}/></button>
    <h3>{l('رسائل خاصة','Direct messages')}</h3>
    {team.map(m=><button type="button" key={m.email} aria-pressed={room===m.email} onClick={()=>select(m.email)}>
     <Avatar email={m.email} name={m.name} size={35}/><span className="kt-info"><bdi>{m.name}</bdi><TeamStatus person={m}/></span><Badge n={ctx.counts[m.email]}/>
    </button>)}
    {!team.length&&<p className="kt-empty">{l('مفيش أعضاء هنا','No members found')}</p>}
   </aside>
   <section className="kt-thread">
    <button className="kt-recipient" type="button" onClick={()=>{if(window.matchMedia('(max-width:680px)').matches)toggle(!picker);else document.querySelector<HTMLInputElement>('.kt-rooms input')?.focus()}} aria-expanded={picker}>
     {recipient?<Avatar email={recipient.email} name={title} size={38}/>:<span className="kt-group"><Hash size={19}/></span>}
     <span className="kt-info"><bdi>{title}</bdi>{recipient?<TeamStatus person={recipient}/>:<small><UsersRound size={13}/>{l('كل أعضاء الفريق','All team members')}</small>}</span>
     <span className="kt-switch">{l('المحادثات','Chats')}<ChevronDown size={16}/></span>
    </button>
    {ctx.tour&&<p className="kt-note">{l('تجربة محلية، الرسائل مش هتتبعت للفريق.','Demo only. Messages stay on this page.')}</p>}
    {room&&(!recipient||ctx.roster[room]?.joined===false)?<p className="kt-empty">{l('العضو لسه مفعّلش حسابه.','This account is not active yet.')}</p>:
      <Messages key={room} room={room} drafts={drafts} reading={!picker}/>}
   </section>
   </div>
  </DialogContent>
 </Dialog>;
}

function Messages({room,drafts,reading}:{room:string;drafts:Drafts;reading:boolean}){
 const ctx=useTeam(),[draft,write]=useState<Draft>(()=>drafts.get(room)||{body:'',nonce:crypto.randomUUID()}),[recording,record]=useState(false),[messages,put]=useState<ChatMessage[]|null>(null);
 const [failed,fail]=useState(false),[sendFailed,report]=useState(false),[working,wait]=useState(false);
 const [more,setMore]=useState(false),[paging,page]=useState(false),[bottom,atBottom]=useState(true);
 const feed=useRef<HTMLDivElement>(null),input=useRef<HTMLTextAreaElement>(null);
 const alive=useRef(true),seq=useRef(0),receipt=useRef(''),pins=useRef(true),preserve=useRef<number|null>(null);
 function scrollEnd(){
   const el=feed.current;
   if(el)el.scrollTop=el.scrollHeight;
   pins.current=true;atBottom(true);
 }
 function read(last?:ChatMessage){
   if(!last||!reading||document.hidden||!pins.current||receipt.current===last.id||ctx.tour||last.sender===ctx.me.email&&!ctx.counts[room])return;
   receipt.current=last.id;
   ctx.request('read',{room,id:last.id}).then(()=>ctx.reloadCounts()).catch(()=>{receipt.current=''});
 }
 async function load(){
   const n=++seq.current;
   try{
    const {messages:batch}:{messages:ChatMessage[]}=await ctx.request('history',{room});
    if(!alive.current||seq.current!==n)return;
    fail(false);
    if(!messages)setMore(batch.length===50);
    const freshStart=batch[0]?.id;
    const disconnected=!!messages?.length&&batch.length===50&&!messages.some(m=>m.id===freshStart);
    if(disconnected)setMore(true);
    put(previous=>{
     if(!previous||disconnected)return batch;
     const index=previous.findIndex(m=>m.id===freshStart);
     return index>=0?[...previous.slice(0,index),...batch]:batch;
    });
    if(batch.length)read(batch.at(-1));
   }catch{if(alive.current&&n===seq.current)fail(true)}
 }
 useEffect(()=>{
   alive.current=true;void load();
   return ()=>{alive.current=false;seq.current++};
 },[room]);
 useRefreshOn(['chat','reaction'],load);
 useEffect(()=>{if(bottom&&reading)read(messages?.at(-1))},[bottom,reading,messages,ctx.counts[room]]);
 useLayoutEffect(()=>{
   const el=feed.current;
   if(!el)return;
   if(preserve.current!==null){el.scrollTop=el.scrollHeight-preserve.current;preserve.current=null}
   else if(pins.current)scrollEnd();
 },[messages]);
 // Keep the latest message visible as private previews finish downloading.
 useLayoutEffect(()=>{
   const el=feed.current;
   if(!el||!messages?.length)return;
   const obs=new ResizeObserver(()=>{if(pins.current)el.scrollTop=el.scrollHeight});
   for(const node of el.querySelectorAll('.kt-bubble:has(.km-file)'))obs.observe(node);
   return ()=>obs.disconnect();
 },[messages]);
 async function earlier(){
   if(paging||!messages?.length)return;
   page(true);
   try{
    const {messages:batch}:{messages:ChatMessage[]}=await ctx.request('history',{room,before:messages[0].id});
    if(!alive.current)return;
    setMore(batch.length===50);fail(false);
    const el=feed.current;
    if(el)preserve.current=el.scrollHeight-el.scrollTop;
    put(old=>old?.[0]?.id===messages[0].id?[...batch,...old]:old);
   }catch{fail(true)}finally{page(false)}
 }
 function change(patch:Partial<Draft>){
   const next={...(drafts.get(room)||draft),...patch,nonce:crypto.randomUUID()};
   drafts.set(room,next);write(next);report(false);
 }
 const canSend=!recording&&!working&&(!!draft.body.trim()||!!draft.files?.length);
 async function send(){
   if(!canSend)return;
   if(!navigator.onLine&&!ctx.tour){report(true);return}
   wait(true);report(false);
   try{
    const files=await upload(draft.files||[],ctx.tour);
    await ctx.request('send',{room,body:draft.body,nonce:draft.nonce,reply:draft.reply?.id,mentions:draft.mentions||[],files});
    if(drafts.get(room)===draft)drafts.delete(room);
    if(!alive.current)return;
    write({body:'',nonce:crypto.randomUUID()});pins.current=true;await load();
   }catch{if(alive.current)report(true)}
   finally{if(alive.current){wait(false);requestAnimationFrame(()=>input.current?.focus())}}
 }
 async function react(id:string,mark:string){
   try{
    await ctx.request('react',{room,id,mark});
    put(old=>old?.map(m=>{
      if(m.id!==id)return m;
      const reactions={...m.reactions};
      if(mark)reactions[ctx.me.email]=mark;else delete reactions[ctx.me.email];
      return {...m,reactions};
    })||null);
   }catch{toast.error(l('تعذّر تسجيل التفاعل','Could not save reaction'))}
 }
 const day=(at:string)=>new Date(at).toLocaleDateString(locale(),{timeZone:'Africa/Cairo',day:'numeric',month:'long',year:'numeric'});
 return <>
  <div className="kt-chat-body">
   <div className="kt-lines" ref={feed} role="log" aria-live="polite" onScroll={e=>{
     const el=e.currentTarget;const end=el.scrollHeight-el.clientHeight-el.scrollTop<42;
     pins.current=end;atBottom(end);
   }}>
    {more&&<button className="kt-more" disabled={paging} onClick={earlier}><MoreHorizontal size={16}/>{l('رسائل أقدم','Earlier messages')}</button>}
    {failed?<Retry run={load}/>:!messages?<p className="kt-empty">{l('جارٍ التحميل…','Loading…')}</p>:!messages.length?
     <div className="kt-empty">{room?<LockKeyhole/>:<MessageCircle/>}<b>{room?l('محادثة خاصة بينكم','Private conversation'):l('ابدأ أول نقاش مع الفريق','Start a team conversation')}</b>
      {room?l('الرسائل هتظهر ليكم أنتم الاتنين بس.','Only the two of you can read these messages.'):l('كل أعضاء كيرا يقدروا يشاركوا هنا.','Everyone in Kira can join in.')}</div>:null}
    {messages?.map((m,i)=>{
      const self=ctx.me.email===m.sender,prev=messages[i-1];
      const author=ctx.members.find(x=>x.email===m.sender)?.name||l('عضو سابق','Former member');
      const divider=!prev||day(m.at)!==day(prev.at);
      const first=divider||prev?.sender!==m.sender;
      return <div key={m.id}>
       {divider&&<div className="kt-day">{day(m.at)}</div>}
       <div className="kt-line" data-self={self} data-first={first}>
        {!self&&<span>{first&&<Avatar email={m.sender} name={author} size={30}/>}</span>}
        <div className="kt-bubble">{!self&&!room&&first&&<bdi>{author}</bdi>}<MessageBody m={m} members={ctx.members} me={ctx.me.email} react={mark=>react(m.id,mark)} reply={()=>{
          if(working||recording)return;
          change({reply:{id:m.id,sender:m.sender,body:m.body.slice(0,180),file:m.files?.[0]?.name}});input.current?.focus()
        }}><time dateTime={m.at}>{clock(m.at)}</time></MessageBody></div>
       </div>
      </div>
    })}
   </div>
   {!bottom&&<button className="kt-latest" aria-label={l('أحدث الرسائل','Latest messages')} onClick={scrollEnd}><ArrowDown size={17}/></button>}
  </div>
  <form className="kt-compose" onSubmit={e=>{e.preventDefault();void send()}}>
   {sendFailed&&<div role="alert">{l('الإرسال لم يتأكد. جرّب إرسال نفس الرسالة تاني.','Delivery not confirmed. Retry the same message.')}</div>}
   <ComposerTools draft={draft} change={change} room={room} me={ctx.me.email} members={ctx.members.filter(m=>ctx.roster[m.email]?.joined!==false)}
    tour={ctx.tour} working={working} setRecording={record} input={input}/>
   <textarea rows={1} hidden={recording} value={draft.body} dir="auto" maxLength={3000} ref={input} readOnly={working||recording} onChange={e=>change({body:e.target.value})}
    aria-label={l('نص الرسالة','Message text')} placeholder={room?l('اكتب رسالة خاصة…','Write a private message…'):l('اكتب رسالة للفريق…','Message the team…')}
    onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();void send()}}}/>
   <button hidden={recording} disabled={!canSend} type="submit" aria-label={l('إرسال','Send')}><Send size={19}/></button>
  </form>
 </>;
}
