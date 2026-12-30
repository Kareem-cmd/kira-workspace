import {createContext,useContext,useState,useEffect,useRef,type ReactNode} from 'react';
import {Camera,Trash2,Check,Smartphone,Grip,LogOut,UserRoundPen} from 'lucide-react';
import {Dialog,DialogContent,DialogDescription,DialogTitle} from '@/components/ui/dialog';
import {lang as l,t,direction} from '@/lib/locale';
import {roles,type Member,type Row} from '@/lib/model';
import {supabase,glassApi} from '@/lib/supabase';
import {toast} from 'sonner';
import portraits from './portraits.webp';
import {GlassWelcome} from './glass-welcome';

type Profile={job:string;bio:string;photo:string;version:number};
type Directory=Record<string,Profile>;
const empty:Profile={job:'',bio:'',photo:'',version:0};
const DirectoryContext=createContext<{data:Directory,tour:boolean,remind:boolean,open:(s:string)=>void}>({data:{},tour:false,remind:false,open:()=>{}});
function missing(p?:Profile){
 return [
  !p?.photo && l('صورة شخصية','Photo'),
  !p?.job.trim() && l('المسمّى الوظيفي','Job title'),
  !p?.bio.trim() && l('نبذة عنك','Bio'),
 ].filter(Boolean);
}
export function ProfileReminder({person}:{person:Member}){
 const {data,remind,open}=useContext(DirectoryContext);
 const items=missing(data[person.email]);
 if(!remind||!items.length)return null;
 return <aside className="kg-profile-reminder" aria-label={l('استكمال الملف الشخصي','Complete your profile')}>
  <UserRoundPen size={21}/><div className="kg-profile-prompt">
   <b>{l('كمّل ملفك علشان الفريق يتعرّف عليك','Introduce yourself to the team')}</b>
   <small>{l('ناقصك ','Still missing ')}{items.join(' · ')}</small>
  </div>
  <button type="button" onClick={()=>open(person.email)}>{l('تعديل ملفي','Edit my profile')}</button>
 </aside>
}
export function Avatar({email,name,size=36,photo}:{email:string;name:string;size?:number;photo?:string}){
 const {data,tour}=useContext(DirectoryContext);
 const src=photo??data[email]?.photo;
 const idx=tour?Number(email.match(/^member(\d)@example\.test$/)?.[1]??-1):-1;
 return <span className="kg-avatar" aria-hidden="true" style={{width:size,height:size,fontSize:size*.39}}>
  {src?.startsWith('data:image/jpeg;base64,')?<img alt="" src={src}/>:idx>=0&&idx<=7?
   <span className="kg-photo" style={{backgroundImage:'url('+portraits+')',backgroundPosition:(idx%4)*100/3+'% '+Math.floor(idx/4)*100+'%'}}/>:name.slice(0,1)}
 </span>
}
export function ProfileButton({person,short=false,size=34}:{person:Member;short?:boolean;size?:number}){
 const {open,data}=useContext(DirectoryContext);
 return <button type="button" title={person.name} aria-label={l('الملف الشخصي','Profile')+' · '+person.name} className="kg-person" onClick={()=>open(person.email)}>
 <Avatar email={person.email} name={person.name} size={size}/>{!short&&<span><b>{person.name}</b><small>{data[person.email]?.job||t(roles[person.role])}</small></span>}</button>
}
async function resize(file:File){
 if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>8*1024*1024)throw Error();
 const img=await createImageBitmap(file);
 try {
   if(!img.width||!img.height||img.width*img.height>40000000)throw Error();
   const canvas=document.createElement('canvas');canvas.width=canvas.height=180;
   const ctx=canvas.getContext('2d')!,n=Math.min(img.width,img.height);
   ctx.fillStyle='#fff';ctx.fillRect(0,0,180,180);
   ctx.drawImage(img,(img.width-n)/2,(img.height-n)/2,n,n,0,0,180,180);
   for(const quality of [.88,.78,.65,.5]){
     const photo=canvas.toDataURL('image/jpeg',quality);
     if(photo.length<45000)return photo;
   }
   throw Error();
 } finally {img.close()}
}
async function profiles(p:Profile|null=null){
 if(!supabase)throw Error();
 const {data,error}=await supabase.rpc('kira_profiles',{p}).abortSignal(AbortSignal.timeout(12000));
 if(error?.code==='PGRST202')glassApi.profilesMissing=true;
 if(error)throw error;
 glassApi.profilesMissing=false;
 glassApi.positionMissing=false;
 return data as Directory;
}
export function Directory({children,userId,welcomeHidden,deferWelcome,me,members,rows,tour,online,install,logout}:{children:ReactNode;userId?:string;welcomeHidden:boolean;deferWelcome:boolean;me:Member|null;members:Member[];rows:Row[];tour:boolean;online:string[]|null;install:()=>void;logout:()=>void}){
 const [data,put]=useState<Directory>({}),[email,open]=useState(''),[offline,fail]=useState(false);
 const seq=useRef(0);
 const [loaded,ready]=useState(false);
 const member=email&&me?.email===email?me:members.find(m=>m.email===email&&m.active);
 const demoWelcome=tour&&new URLSearchParams(location.search).get('view')==='welcome';
 const initial=!!me&&(tour||loaded);
 const available=initial&&!offline;
 const canWelcome=!!me&&(demoWelcome||(!tour&&!!userId));
 const mode=offline?'offline':available?'ready':'waiting';
 const complete=me&&!missing(data[me.email]).length;
 const editSelf=()=>{if(me)open(me.email)};
 useEffect(()=>{
  put({});open('');fail(false);ready(false);
  if(!me||tour)return;
  const sync=()=>{
   if(document.hidden)return;
   const rev=++seq.current;
   profiles().then(d=>{if(seq.current===rev){put(d);ready(true);fail(false)}}).catch(()=>{if(seq.current===rev)fail(true)});
  };
  sync();
  const timer=setInterval(sync,60000);
  window.addEventListener('online',sync);
  document.addEventListener('visibilitychange',sync);
  return ()=>{seq.current++;clearInterval(timer);window.removeEventListener('online',sync);document.removeEventListener('visibilitychange',sync)};
 },[me?.email,tour]);
 async function save(profile:Profile){
  if(!me||email!==me.email)return;
  if(tour)put({...data,[email]:{...profile,version:profile.version+1}});
  else{
    const next=await profiles(profile);seq.current++;put(next);ready(true);fail(false);
  }
  open('');toast.success(l('اتحفظ الملف الشخصي','Profile saved'));
 }
 return <DirectoryContext.Provider value={{data,tour,open,remind:canWelcome&&available}}>{children}
 {canWelcome&&me&&<GlassWelcome key={userId||me.email} id={userId||'demo:'+me.email} name={me.name} demo={tour}
    hidden={welcomeHidden} defer={deferWelcome||!!member} mode={mode} complete={!!complete} edit={editSelf}/>}
 {member&&me&&<ProfileEditor key={email+initial} profile={data[email]||empty} person={member} self={email===me.email}
 online={online} rows={rows} tour={tour} offline={offline||!initial} waiting={!initial&&!offline} save={save} close={()=>open('')} install={install} logout={logout}/>}
 </DirectoryContext.Provider>
}
function ProfileEditor({profile,person,self,online,rows,tour,offline,waiting,save,close,install,logout}:{
 profile:Profile;person:Member;self:boolean;online:string[]|null;rows:Row[];tour:boolean;offline:boolean;waiting:boolean;
 save:(p:Profile)=>Promise<void>;close:()=>void;install:()=>void;logout:()=>void;
}){
 const [draft,set]=useState(profile),[busy,wait]=useState(false),[error,fail]=useState('');
 const owned=rows.filter(r=>r.kind==='task'&&r.owner===person.email);
 const file=useRef<HTMLInputElement>(null);
 const here=online?.includes(person.email);
 return <Dialog open onOpenChange={v=>{if(!v&&!busy)close()}}><DialogContent dir={direction()} className="kg-modal kg-profile">
 <DialogTitle>{self?l('ملفي الشخصي','My profile'):l('ملف العضو','Team profile')}</DialogTitle>
 <DialogDescription>{tour?l('جولة محلية · التغييرات مؤقتة','Local tour · changes are temporary'):l('مرئي لأعضاء الفريق النشطين فقط','Visible to active team members only')}</DialogDescription>
 <div className="kg-identity"><Avatar email={person.email} name={person.name} size={84} photo={draft.photo}/><div>
 <h3>{person.name}</h3><small>{t(roles[person.role])} · {online?here?l('متصل','Online'):l('غير متصل','Offline'):l('غير متاح','Unavailable')}</small><p dir="ltr">{person.email}</p></div></div>
 {self&&!offline&&<div className="kg-actions"><input hidden type="file" ref={file} accept="image/jpeg,image/png,image/webp" onChange={async e=>{
   const f=e.target.files?.[0];e.target.value='';if(!f)return;wait(true);fail('');
   try{const photo=await resize(f);set(d=>({...d,photo}))}catch{fail(l('اختار صورة JPG أو PNG أو WebP لحد 8 ميجا','Choose a JPG, PNG or WebP up to 8 MB'))}finally{wait(false)}
 }}/>
 <button disabled={busy} onClick={()=>file.current?.click()}><Camera size={16}/>{draft.photo?l('تغيير الصورة','Change photo'):l('إضافة صورة','Add photo')}</button>
 {draft.photo&&<button disabled={busy} onClick={()=>set({...draft,photo:''})}><Trash2 size={15}/>{l('إزالة','Remove')}</button>}</div>}
 <div className="kg-numbers"><div>{l('مهام ظاهرة','Visible tasks')} <b>{owned.length}</b></div><div>{l('مكتملة','Complete')} <b>{owned.filter(r=>r.data.status==='مكتملة').length}</b></div></div>
 {self&&!offline?<><label>{l('المسمى الوظيفي','Job title')}<input placeholder={l('مثلاً مصمّم جرافيك','e.g. Graphic designer')} maxLength={72} value={draft.job} onChange={e=>set({...draft,job:e.target.value})}/></label>
 <label>{l('نبذة عني','About me')}<textarea placeholder={l('بتشتغل على إيه وإزاي تقدر تساعد الفريق؟','What do you work on and how can you help the team?')} maxLength={280} rows={3} value={draft.bio} onChange={e=>set({...draft,bio:e.target.value})}/></label></>:<><b>{profile.job}</b><p>{profile.bio}</p></>}
 {(offline||error)&&<p role="alert">{error||(waiting?l('جارٍ تحميل الملف…','Loading profile…'):glassApi.profilesMissing?l('تعديل الصورة والملف الشخصي هيتاح بعد تحديث قاعدة البيانات.','Profile and photo editing require a database update.'):l('تعذّر تحميل الملف، أعد فتح الصفحة.','Profile unavailable. Reload the page.'))}</p>}
 {self&&<div className="kg-actions">
 {!offline&&<button className="kg-dark" disabled={busy} onClick={async()=>{wait(true);try{await save(draft)}catch{fail(l('تعذّر الحفظ. حدّث الصفحة وراجع التعديلات.','Could not save. Reload to check for changes.'))}finally{wait(false)}}}><Check size={16}/>{l('حفظ الملف','Save profile')}</button>}
 <button onClick={install}><Smartphone size={16}/>{l('التطبيق','Get app')}</button>
 <button onClick={logout}>{tour?<Grip size={15}/>:<LogOut size={15}/>}{tour?l('إنهاء الجولة','End tour'):l('خروج','Log out')}</button>
 </div>}
 </DialogContent></Dialog>
}
