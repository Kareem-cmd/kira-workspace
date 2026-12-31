import {useState,useEffect,useRef} from 'react';
import {BellRing,Send,Smartphone,Monitor,Check,LoaderCircle} from 'lucide-react';
import {supabase} from '@/lib/supabase';
import {lang as l,locale} from '@/lib/locale';
import './device-push.css';

// Public application server key. Its private counterpart stays outside the web root.
const key='BMN1FQbgWzFOFm7eDRw3EMXVOt6abr83gdH1gMByUO00AQmIahIsfzvbdHgKbkzaupgpWhUo0Rizbk0uDUUf0Lo';
type Prefs={chat:boolean;mention:boolean;task:boolean;due:boolean};
const defaults:Prefs={chat:true,mention:true,task:true,due:true};
type Settings={id:string|null;prefs:Prefs|null};
type Device={id:string;current:boolean;updated:string};
async function config(op:string,p:Record<string,unknown>={}){
 if(!supabase)throw Error();
 const {data,error}=await supabase.rpc('kira_device',{p:{...p,op}}).abortSignal(AbortSignal.timeout(12500));
 if(error)throw Error(error.message);
 return data;
}
export async function stopSessionPush(){
 try{await config('logout')}catch{}
}
export async function messageRoom(message:string):Promise<string|null>{
 const v=await config('room',{message});
 return typeof v?.room==='string'?v.room:null;
}
const apple=/iPad|iPhone|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1;
const iosInstall=apple&&!matchMedia('(display-mode: standalone)').matches&&!(navigator as Navigator&{standalone?:boolean}).standalone;
const canPush=window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
function registration(){
 return navigator.serviceWorker.register(import.meta.env.BASE_URL+'kira-worker.js',{updateViaCache:'none'}).then(async reg=>{
   if(reg.active)return reg;
   return await Promise.race([navigator.serviceWorker.ready,new Promise<never>((_,reject)=>setTimeout(()=>reject(Error()),12000))]);
 });
}
export function DevicePush({tour}:{tour:boolean}){
 const [info,set]=useState<Settings>({id:null,prefs:null}),[busy,wait]=useState(true),[ready,update]=useState(false);
 const [notice,say]=useState(''),[devices,list]=useState<Device[]>([]),[denied,block]=useState(canPush&&Notification.permission==='denied');
 const alive=useRef(true),reg=useRef<ServiceWorkerRegistration|null>(null);
 const enabled=!!info.id;
 const descriptions=[
  ['chat',l('الرسائل','Messages'),l('شات الفريق والرسائل الخاصة','Team and direct messages')],
  ['mention',l('المنشن','Mentions'),l('لما حد يشير ليك بـ @','When a teammate tags you')],
  ['task',l('المهام الجديدة','New tasks'),l('عند إسناد مهمة ليك','When a task is assigned to you')],
  ['due',l('مواعيد التسليم','Deadlines'),l('قبل الموعد بساعة، أو ٩ صباحًا بتوقيت القاهرة لو مفيش وقت محدد','One hour before, or 9 AM Cairo time for date-only deadlines')]
 ] as const;
 async function inspect(){
  const r=await registration();reg.current=r;
  const sub=await r.pushManager.getSubscription();
  const [status,all]=await Promise.all([sub?config('status',{endpoint:sub.endpoint}):null,config('list')]);
  if(!alive.current)return;
  list(all||[]);set(status||{id:null,prefs:null});update(true);block(Notification.permission==='denied');
 }
 async function run(action:()=>Promise<void>){
   wait(true);say('');
   try{await action()}catch(e:any){
     block(canPush&&Notification.permission==='denied');
     say(e?.message?.includes('KIRA_DEVICE_LIMIT')?l('افصل جهاز قديم من القائمة الأول.','Disconnect an old device first.'):
       e?.message?.includes('KIRA_WAIT')?l('استنى ٣٠ ثانية بين الاختبارات.','Wait 30 seconds between tests.'):
       l('تعذّر إتمام العملية. راجع إذن الإشعارات والاتصال وحاول تاني.','Check notification permissions and your connection, then retry.'));
   }finally{if(alive.current)wait(false)}
 }
 useEffect(()=>{
   alive.current=true;
   if(!tour&&canPush&&!iosInstall)void run(inspect);
   return ()=>{alive.current=false};
 },[]);
 async function save(prefs:Prefs){
   const r=reg.current!;
   if(Notification.permission!=='granted'){
     const permission=await Notification.requestPermission();
     block(permission==='denied');
     if(permission!=='granted'){say(l('الإشعارات محتاجة إذن من المتصفح.','Allow notifications to continue.'));return}
   }
   let sub=await r.pushManager.getSubscription();
   if(sub&&!enabled){await sub.unsubscribe();sub=null}
   sub??=await r.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
   const keys=sub.toJSON().keys!;
   const next=await config('save',{prefs,endpoint:sub.endpoint,auth:keys.auth,key:keys.p256dh,lang:l('ar','en')});
   set(next);await inspect();say(l('تم حفظ إعدادات الجهاز.','Device preferences saved.'));
 }
 async function off(id:string){
   await config('off',{id});
   if(id===info.id){
     set({id:null,prefs:null});
     await (await reg.current?.pushManager.getSubscription())?.unsubscribe().catch(()=>{});
     const displayed=await reg.current?.getNotifications();
     displayed?.forEach(n=>n.close());
   }
   await inspect();
 }
 async function test(){
   const {ticket}=await config('test',{id:info.id});
   say(l('جارٍ إرسال إشعار لهذا الجهاز…','Sending to this device…'));
   for(let i=0;i<8;i++){
     await new Promise(resolve=>setTimeout(resolve,2400));
     if(!alive.current)return;
     const res=await config('result',{id:ticket});
     if(!res){await inspect();say(l('الاشتراك انتهى. فعّل الإشعارات تاني.','Subscription expired. Enable again.'));return}
     if(!res.waiting){
       say(res.code>=200&&res.code<300?l('خدمة الإشعارات قبلت الطلب. لو مظهرش، راجع إعدادات الجهاز ووضع التركيز.','Accepted for delivery. Check system permissions and Focus if it did not appear.'):l('التسليم فشل. جرّب تعطيل الإشعارات وتفعيلها تاني.','Delivery failed. Disable and re-enable notifications.'));
       return;
     }
   }
   say(l('الإشعار لسه في انتظار التسليم.','Delivery is still pending.'));
 }
 const reason=tour?l('الإشعارات متاحة بعد الدخول بحسابك.','Sign in to set up notifications.'):
   iosInstall?l('على iPhone أو iPad افتح الموقع في Safari، اختار مشاركة ← إضافة إلى الشاشة الرئيسية، وافتح كيرا من الأيقونة وارجع هنا.','In Safari choose Share → Add to Home Screen. Open Kira from its icon and return here.'):
   !canPush?l('المتصفح ده مش بيدعم إشعارات الويب. جرّب متصفح حديث.','Open Kira in a browser that supports Web Push.'):'';
 return <div className="kp-settings">
   <header><BellRing size={20}/><strong>{l('إشعارات الجهاز','Device notifications')}</strong>{!reason&&busy&&<LoaderCircle className="animate-spin" size={16}/>}</header>
   <p>{reason||l('استقبل تنبيه حتى لو صفحة كيرا مقفولة. نصوص الرسائل وتفاصيل العملاء مش بتظهر على شاشة القفل.','Get alerts with Kira closed. Messages and client details stay off your lock screen.')}</p>
   {!reason&&<>
    {denied&&<p>{l('اسمح بالإشعارات من إعدادات الموقع أو الجهاز، وبعدها افتح القائمة تاني.','Allow notifications in your browser and system settings, then reopen this panel.')}</p>}
    {!ready&&!busy&&<button onClick={()=>void run(inspect)}>{l('حاول تاني','Retry')}</button>}
    {ready&&(!enabled?<button className="kp-on" disabled={busy||denied} onClick={()=>void run(()=>save(defaults))}><BellRing size={17}/>{l('تفعيل على الجهاز ده','Enable on this device')}</button>:<>
      <div className="kp-methods">{descriptions.map(([id,name,desc])=><button type="button" role="switch" aria-checked={!!info.prefs?.[id]} key={id} disabled={busy||denied} onClick={()=>void run(()=>save({...defaults,...info.prefs,[id]:!info.prefs?.[id]}))}>
        <span><b>{name}</b><small>{desc}</small></span><i><Check size={12}/></i>
      </button>)}</div>
      <button className="kp-on" disabled={busy||denied} onClick={()=>void run(test)}><Send size={15}/>{l('اختبار الإشعار','Send test notification')}</button>
      <button disabled={busy} onClick={()=>void run(()=>off(info.id!))}>{l('إيقاف على الجهاز ده','Turn off on this device')}</button>
    </>)}
    <p role="status">{notice}</p>
    {devices.some(d=>d.id!==info.id)&&<details><summary>{l('الأجهزة الأخرى','Other devices')}</summary>
      {devices.filter(d=>d.id!==info.id).map(d=><div key={d.id}><Monitor size={16}/><small>{new Date(d.updated).toLocaleString(locale())}</small><button disabled={busy} onClick={()=>void run(()=>off(d.id))}>{l('فصل','Disconnect')}</button></div>)}
    </details>}
    <small><Smartphone size={15}/> {l('فعّل الإشعارات مرة على كل جهاز شخصي. تسجيل الخروج بيفصل الجهاز.','Enable on each personal device. Signing out disconnects it.')}</small>
   </>}
 </div>
}
