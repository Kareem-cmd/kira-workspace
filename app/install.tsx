import {useState} from 'react';
import {Dialog,DialogContent,DialogDescription,DialogTitle} from '@/components/ui/dialog';
import {Smartphone,MessageCircle,ArrowUpRight} from 'lucide-react';
import {lang as l,direction} from '@/lib/locale';
import {chatLink,waNumber} from '@/lib/workflow';
import {previewMode} from '@/lib/supabase';

type InstallEvent=Event & {prompt:()=>Promise<unknown>};
let installEvent:InstallEvent|null=null;
if(!document.documentElement.hasAttribute('data-offline') && location.protocol!=='file:' && window.isSecureContext && import.meta.env.PROD){
 window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e as InstallEvent});
 window.addEventListener('appinstalled',()=>{installEvent=null});
 if('serviceWorker' in navigator)window.addEventListener('load',()=>{
   navigator.serviceWorker.register(import.meta.env.BASE_URL+'kira-worker.js').catch(()=>{});
 });
}
export function Install({tour,close}:{tour:boolean;close:()=>void}){
 const standalone=window.matchMedia('(display-mode: standalone)').matches;
 return <Dialog open onOpenChange={v=>!v&&close()}><DialogContent dir={direction()} className="kg-modal">
 <DialogTitle><Smartphone size={22}/> Kira Workspace</DialogTitle>
 <DialogDescription>{l('تطبيق ويب يتطلب الاتصال بالإنترنت.','A web app that needs an internet connection.')}</DialogDescription>
 {standalone?<p>{l('التطبيق مفتوح حاليًا.','Already running as an app.')}</p>:<>
 {(tour||previewMode)&&<strong>{l('التثبيت متاح من رابط الموقع بعد نشر التحديث.','Install from the website after this update is published.')}</strong>}
 <p><b>iPhone</b><br/>{l('افتح الموقع في Safari، اضغط مشاركة ثم إضافة إلى الشاشة الرئيسية وفعّل الفتح كتطبيق ويب.','Open in Safari, tap Share, Add to Home Screen, then turn on Open as Web App.')}</p>
 <p><b>Android</b><br/>{l('افتح الموقع في Chrome ومن القائمة اختار الإضافة إلى الشاشة الرئيسية ثم تثبيت.','In Chrome, choose Add to Home screen from the menu, then Install.')}</p>
 {!tour&&!previewMode&&installEvent&&<button className="kg-dark" onClick={async()=>{const e=installEvent;installEvent=null;await e?.prompt();close()}}>{l('تثبيت','Install')}</button>}
 </>}
 </DialogContent></Dialog>
}
export function WhatsApp({phone,tour}:{phone:string;tour:boolean}){
 const [open,show]=useState(false),[to,setTo]=useState(waNumber(phone)?'+'+waNumber(phone):phone),[msg,write]=useState('');
 const url=chatLink(to,msg);
 return <><button className="kg-wa" onClick={()=>show(true)}><MessageCircle size={15}/>WhatsApp</button>
 <Dialog open={open} onOpenChange={show}><DialogContent className="kg-modal" dir={direction()}>
 <DialogTitle>WhatsApp</DialogTitle><DialogDescription>{l('راجع الرقم والنص. الإرسال بيتم بإيدك من واتساب.','Check the number and draft. You send the message in WhatsApp.')}</DialogDescription>
 <label>{l('الرقم بكود الدولة','International number')}<input type="tel" dir="ltr" autoComplete="off" value={to} onChange={e=>setTo(e.target.value)}/></label>
 <label>{l('نص الرسالة','Message')}<textarea maxLength={900} rows={4} value={msg} onChange={e=>write(e.target.value)}/></label>
 {!url?<small role="alert">{l('أدخل رقم موبايل صحيح بكود الدولة.','Enter a valid number with country code.')}</small>:
 tour||previewMode?<p>{l('المعاينة فقط · فتح واتساب معطّل للبيانات التجريبية','Preview only · WhatsApp is disabled for sample data')} <bdi>+{waNumber(to)}</bdi></p>:
 <a className="kg-dark" target="_blank" rel="noopener noreferrer" href={url}>{l('فتح واتساب','Open WhatsApp')} <bdi>+{waNumber(to)}</bdi> <ArrowUpRight size={16}/></a>}
 </DialogContent></Dialog></>
}
