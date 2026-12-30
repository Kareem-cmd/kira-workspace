import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, CircleCheck, UserRoundPen } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { direction, lang as l } from '@/lib/locale';
import { supabase } from '@/lib/supabase';
import { toast } from 'sonner';
import './glass-welcome.css';

type Props = {
  id: string;
  name: string;
  hidden: boolean;
  defer: boolean;
  complete: boolean;
  edit: () => void;
  mode: 'ready' | 'waiting' | 'offline';
  demo: boolean;
};

function remember(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch {}
}
function preference(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}

// Acknowledgement belongs to this member and this release only. The value
// stored in Auth metadata is a UI preference and never authorizes an action.
async function syncDismissal(id: string, key: string) {
  if (!supabase) return false;
  try {
    const { data } = await supabase.auth.getSession();
    if (data.session?.user.id !== id) return false;
    const result = await supabase.auth.updateUser({data:{kira_glass_welcome:'v1'}});
    if (result.error || result.data.user?.id !== id) return false;
    remember(key, 'done');
    return true;
  } catch { return false; }
}

export function GlassWelcome({id,name,hidden,defer,complete,edit,mode,demo}:Props) {
  const key = 'kira-glass-welcome-v1:' + id;
  const [closed,close] = useState(()=>!demo&&!!preference(key));
  const rtl = direction()==='rtl';
  const Arrow = rtl ? ArrowLeft : ArrowRight;
  useEffect(()=>{
    if (hidden) remember(key,'done');
    function retry() {
      if (!hidden && !demo && preference(key)==='pending') void syncDismissal(id,key);
    }
    const timer=window.setTimeout(retry,1200);
    function otherTab(e:StorageEvent) { if(e.key===key && e.newValue) close(true); }
    window.addEventListener('online',retry);
    window.addEventListener('storage',otherTab);
    return ()=>{
      clearTimeout(timer);
      window.removeEventListener('online',retry);
      window.removeEventListener('storage',otherTab);
    };
  },[id,key,hidden,demo]);
  function dismiss(){
    close(true);
    if(!demo)remember(key,'pending');
    if(!demo) void syncDismissal(id,key).then(ok=>{
      if(!ok)toast.warning(l('تعذّرت مزامنة اختيارك مع باقي الأجهزة. هنحاول تاني عند الاتصال.','Could not sync this choice to other devices. We’ll retry when online.'));
    });
  }
  if (hidden || closed || defer) return null;
  return <Dialog open onOpenChange={v=>{if(!v)close(true)}}>
    <DialogContent dir={direction()} className="kg-modal kg-greeting" onOpenAutoFocus={e=>{e.preventDefault();document.getElementById('kg-hello-name')?.focus()}}> 
      <div className="kg-celebration" aria-hidden="true">
        <span dir="ltr">KIRA <b>GLASS</b></span>
        <i/><i/><i/><i/><i/><i/>
        <svg viewBox="0 0 420 120" fill="none" preserveAspectRatio="none">
         <path d="M-15 95 C120 157 182 26 261 65 S400 100 440 22"/>
         <path d="M-30 46 C128 5 191 163 287 88 S410 68 443 31"/>
        </svg>
      </div>
      <div className="kg-greeting-copy">
        <DialogTitle tabIndex={-1} id="kg-hello-name" className="outline-none">{l('أهلًا يا ','Welcome, ')}<bdi>{name.trim().split(/\s+/)[0]}</bdi>!</DialogTitle>
        <DialogDescription>
          {l('مبروك علينا تحديث كيرا الجديد! دلوقتي تقدر ترتّب خطوات مشروعك بالسحب وتوصّل المهام ببعض من «سير العمل».','Welcome to the new Kira Glass! Open Workflows to drag project steps into place and connect tasks.')}
        </DialogDescription>
        {mode==='ready'&&<div className="kg-welcome-tip">
          {complete?<CircleCheck size={22}/>:<UserRoundPen size={22}/>}
          <span>{complete?l('ملفك مكتمل. تقدر تحدّثه في أي وقت من صورتك.','Your profile is complete. Select your photo to edit it anytime.'):
          l('خلّي الفريق يتعرّف عليك. ضيف صورتك والمسمّى الوظيفي ونبذة صغيرة عن شغلك.','Help the team get to know you. Add a photo, your job title and a short bio.')}</span>
        </div>}
        {mode==='offline'&&<p className="kg-welcome-note">{l('افتكر تحدّث صورتك وبياناتك من الملف الشخصي لما المزامنة ترجع.','Update your photo and details from your profile once sync is available.')}</p>}
        <div className="kg-welcome-buttons">
          {mode==='ready'&&!complete&&<button className="kg-dark" onClick={()=>{close(true);edit()}}>
             {l('كمّل ملفي','Complete my profile')} <Arrow size={17}/>
          </button>}
          <button className={mode!=='ready'||complete?'kg-dark':''} onClick={()=>close(true)}>
            {l('افتح مساحة العمل','Open workspace')}
          </button>
        </div>
        <button className="kg-never" onClick={dismiss}>{l('ما تظهرش تاني','Don’t show again')}</button>
      </div>
    </DialogContent>
  </Dialog>;
}
