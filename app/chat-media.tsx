import {useEffect,useRef,useState,type ReactNode} from 'react';
import {FileDown,Mic,Paperclip,Square,Trash2,X,AtSign,Reply,SmilePlus,Download,LoaderCircle} from 'lucide-react';
import {lang as l} from '@/lib/locale';
import {supabase} from '@/lib/supabase';
import {type Member} from '@/lib/model';
import {toast} from 'sonner';

export type Media={path:string;name:string;size:number;type:string;voice?:boolean;blob?:File;uploaded?:boolean};
export type Quote={id:string;sender:string;body:string;file?:string};
export type Message=Quote & {at:string;reply?:Quote;files?:Media[];mentions?:string[];reactions?:Record<string,string>};
export type Draft={body:string;nonce:string;mentions?:string[];files?:Media[];reply?:Quote};
type Update=(patch:Partial<Draft>)=>void;
const types:Record<string,string>={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif',pdf:'application/pdf',zip:'application/zip',csv:'text/csv',txt:'text/plain',mp3:'audio/mpeg',m4a:'audio/mp4',ogg:'audio/ogg',webm:'audio/webm',wav:'audio/wav',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation'};
const bucket=()=>supabase!.storage.from('kira-chat');
const size=(n:number)=>n<1048576?Math.ceil(n/1024)+' KB':(n/1048576).toFixed(1)+' MB';
function prepare(blob:File,voice=false):Media{
 const name=blob.name.replace(/[\\/\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'_').trim();
 const ext=name.split('.').pop()?.toLowerCase()||'';
 if(!name.includes('.')||name.length>180||!Object.hasOwn(types,ext)||!blob.size||blob.size>10485760)
  throw Error(l('راجع النوع وحجم الملف (١٠ ميجا كحد أقصى) وطول الاسم.','Check file type, name and 10 MB size limit.'));
 return {name,blob,size:blob.size,voice,type:types[ext],path:crypto.randomUUID()+'.'+(ext==='jpeg'?'jpg':ext)};
}
export async function upload(files:Media[],tour:boolean){
 if(!tour)for(const f of files){
   if(!f.blob||f.uploaded)continue;
   const file=new Blob([f.blob],{type:f.type});
   const {error}=await bucket().upload(f.path,file,{contentType:f.type,upsert:false,cacheControl:'0'});
   if(error){
    // A lost acknowledgement can leave the immutable object already uploaded.
    if(!/duplicate|already exists/i.test(error.message))throw error;
    const check=await bucket().download(f.path);
    if(check.data?.size!==f.size)throw error;
   }
   f.uploaded=true;
 }
 return files.map(({path,name,voice})=>({path,name,voice}));
}
export function discard(files:Media[],tour:boolean){
 const paths=files.filter(f=>f.uploaded).map(f=>f.path);
 if(paths.length&&!tour)void bucket().remove(paths).catch(()=>{});
}
async function getFile(f:Media){
 const blob=f.blob||(await bucket().download(f.path)).data;
 if(!blob)throw Error();
 return blob;
}
function Attachment({file:f,draft=false}:{file:Media;draft?:boolean}){
 const [url,set]=useState(''),[busy,wait]=useState(false),[failed,fail]=useState(false),[attempt,retry]=useState(0);
 const photo=f.type.startsWith('image/'),audio=f.type.startsWith('audio/');
 const ref=useRef<HTMLDivElement>(null);
 useEffect(()=>{
   if(!photo&&!audio)return;
   let active=true,link='',started=false;
   const load=async()=>{
    if(started)return;
    started=true;fail(false);
    try{const blob=await getFile(f);if(active){link=URL.createObjectURL(blob);set(link)}}catch{if(active)fail(true)}
   };
   const el=ref.current;
   const obs=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){void load();obs.disconnect()}},{rootMargin:'150px'});
   if(el)obs.observe(el);
   return ()=>{active=false;obs.disconnect();if(link)URL.revokeObjectURL(link)};
 },[f.path,attempt]);
 async function download(){
   wait(true);
   try{
    const href=url||URL.createObjectURL(await getFile(f));
    const a=document.createElement('a');a.href=href;a.download=f.name;a.click();
    if(!url)setTimeout(()=>URL.revokeObjectURL(href),30000);
   }catch{toast.error(l('تعذّر تنزيل المرفق','Download failed'))}finally{wait(false)}
 }
 const label=l('تنزيل ','Download ')+f.name;
 return <div className="km-file" ref={ref} data-audio={audio}>
  {(photo||audio)&&(!url?(failed?<button type="button" onClick={()=>retry(x=>x+1)}>{l('إعادة التحميل','Retry')}</button>:<LoaderCircle size={16}/>):photo?
   <button className="km-img" type="button" title={label} onClick={download}><img src={url} alt={f.name}/></button>:
   <audio controls preload="metadata" src={url} aria-label={f.voice?l('رسالة صوتية','Voice note'):f.name}/>)}
  <button className="km-download" type="button" title={label} aria-label={label} onClick={download} disabled={busy||draft}>
    {f.voice?<Mic size={15}/>:<FileDown size={15}/>}<bdi>{f.voice?l('رسالة صوتية','Voice note'):f.name}</bdi><small>{size(f.size)}</small>{!draft&&<Download size={14}/>}
  </button>
 </div>
}
function useVoice(add:(file:Media)=>void){
 const [active,mode]=useState<'off'|'waiting'|'recording'>('off'),[seconds,tick]=useState(0);
 const rec=useRef<MediaRecorder|null>(null),generation=useRef(0),timer=useRef<number|undefined>(undefined);
 function stop(cancel:boolean){
   if(cancel)generation.current++;
   clearInterval(timer.current);
   const r=rec.current;rec.current=null;
   if(r&&r.state!=='inactive')r.stop();
   r?.stream.getTracks().forEach(t=>t.stop());
   if(cancel)mode('off');
 }
 useEffect(()=>()=>stop(true),[]);
 async function start(){
   if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){toast.error(l('المتصفح مش بيدعم التسجيل. ارفع ملف صوتي.','Recording unavailable. Attach an audio file.'));return}
   const n=++generation.current;
   let stream:MediaStream|undefined;
   mode('waiting');
   try{
    const mime=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus','audio/webm'].find(s=>MediaRecorder.isTypeSupported(s));
    if(!mime)throw Error();
    stream=await navigator.mediaDevices.getUserMedia({audio:true});
    if(n!==generation.current){stream.getTracks().forEach(t=>t.stop());return}
    const r=rec.current=new MediaRecorder(stream,{mimeType:mime,audioBitsPerSecond:64000});
    const parts:Blob[]=[];
    r.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};
    r.onerror=()=>{if(n===generation.current){stop(true);toast.error(l('التسجيل اتوقف','Recording stopped'))}};
    r.onstop=()=>{
      r.stream.getTracks().forEach(t=>t.stop());
      if(n!==generation.current)return;
      clearInterval(timer.current);mode('off');rec.current=null;
      const type=mime.split(';')[0],ext=type==='audio/mp4'?'m4a':type.slice(6);
      try{add(prepare(new File(parts,'Voice-'+Date.now()+'.'+ext,{type}),true))}catch{toast.error(l('التسجيل فاضي أو كبير جدًا. جرّب تاني.','Recording empty or too large. Try again.'))}
    };
    r.start(500);mode('recording');tick(0);
    const begin=Date.now();
    timer.current=window.setInterval(()=>{const value=Math.floor((Date.now()-begin)/1000);tick(value);if(value>=180)stop(false)},250);
   }catch{
    stream?.getTracks().forEach(t=>t.stop());
    if(n===generation.current){stop(true);toast.error(l('تعذّر التسجيل. راجع إذن الميكروفون وجرب تاني.','Check microphone access and retry.'))}
   }
 }
 return {active,start,stop,seconds};
}
const marks=['👍','❤️','😂','👏','🔥','✅','😮','🙏'];
const who=(members:Member[],email:string)=>members.find(m=>m.email===email)?.name||l('عضو سابق','Former member');
function QuoteBox({q,members}:{q:Quote;members:Member[]}){
 return <div className="km-quote"><Reply size={14}/><strong>{who(members,q.sender)}</strong><bdi>{q.body||q.file||l('مرفق','Attachment')}</bdi></div>
}
export function MessageBody({m,members,me,reply,react,children}:{m:Message;members:Member[];me:string;reply:()=>void;react:(emoji:string)=>void;children:ReactNode}){
 const [open,show]=useState(false);
 const reactions=Object.entries(m.reactions||{});
 function pick(mark:string){show(false);react(m.reactions?.[me]===mark?'':mark)}
 return <>
  {m.reply&&<QuoteBox q={m.reply} members={members}/>}
  {!!m.mentions?.length&&<div className="km-tags">{m.mentions.map(email=><span key={email} data-me={email===me}>@{who(members,email)}</span>)}</div>}
  {m.body&&<p dir="auto">{m.body}</p>}
  {m.files?.map(f=><Attachment key={f.path} file={f}/>)}
  <div className="km-footer">
   <button type="button" aria-label={l('رد','Reply')} title={l('رد','Reply')} onClick={reply}><Reply size={14}/></button>
   <button type="button" aria-label={l('تفاعل','React')} title={l('تفاعل','React')} aria-expanded={open} onClick={()=>show(!open)}><SmilePlus size={15}/></button>
   {marks.filter(code=>reactions.some(([,v])=>v===code)).map(code=>{
    const people=reactions.filter(([,v])=>v===code).map(([id])=>who(members,id));
    return <button type="button" key={code} title={people.join('، ')} className="km-count" aria-pressed={m.reactions?.[me]===code} onClick={()=>pick(code)}>{code} {people.length}</button>
   })}{children}
  </div>
  {open&&<div className="km-marks">{marks.map(code=><button key={code} type="button" onClick={()=>pick(code)} aria-pressed={m.reactions?.[me]===code}>{code}</button>)}</div>}
 </>
}

export function ComposerTools({draft,change,room,me,members,tour,working,setRecording,input}:{draft:Draft;change:Update;room:string;me:string;members:Member[];tour:boolean;working:boolean;setRecording:(v:boolean)=>void;input:React.RefObject<HTMLTextAreaElement|null>}){
 const file=useRef<HTMLInputElement>(null),[picker,toggle]=useState(false);
 const tags=draft.mentions||[],files=draft.files||[];
 const voice=useVoice(f=>change({files:[...files,f]}));
 const active=voice.active!=='off';
 useEffect(()=>setRecording(active),[active]);
 const options=members.filter(m=>m.active&&m.email!==me&&(!room||m.email===room)&&!tags.includes(m.email));
 const typed=draft.body.match(/(?:^|\s)@([^\s@]*)$/);
 const matching=options.filter(m=>!typed||m.name.toLowerCase().includes(typed[1].toLowerCase()));
 function mention(email:string){
  change({mentions:[...tags,email],body:typed?draft.body.slice(0,-typed[1].length-1):draft.body});
  toggle(false);input.current?.focus()
 }
 function add(items:FileList|null){
   if(!items?.length)return;
   if(files.length+items.length>4){toast.error(l('أضف ٤ مرفقات بحد أقصى','Up to four attachments'));return}
   try{change({files:[...files,...Array.from(items).map(x=>prepare(x))]})}
   catch(e:any){toast.error(e.message)}
 }
 return <>
  {(draft.reply||files.length>0||tags.length>0)&&<div className="km-preview">
    {draft.reply&&<div><QuoteBox q={draft.reply} members={members}/><button type="button" disabled={working} onClick={()=>change({reply:undefined})} aria-label={l('إلغاء الرد','Cancel reply')}><X size={15}/></button></div>}
    {!!tags.length&&<div className="km-tags">{tags.map(email=><button type="button" key={email} disabled={working} onClick={()=>change({mentions:tags.filter(a=>a!==email)})}>@{who(members,email)} <X size={12}/></button>)}</div>}
    {files.map(f=><div key={f.path}><Attachment file={f} draft/><button type="button" disabled={working||active} aria-label={l('إزالة المرفق','Remove attachment')} onClick={()=>{discard([f],tour);change({files:files.filter(a=>a.path!==f.path)})}}><Trash2 size={16}/></button></div>)}
  </div>}
  {!active&&(typed||picker)&&!!matching.length&&<div className="km-pick">{matching.map(m=><button key={m.email} type="button" disabled={working} onClick={()=>mention(m.email)}>@{m.name}</button>)}</div>}
  {active?<div className="km-rec">
   <span><i/>{voice.active==='waiting'?l('سماح الميكروفون…','Allow microphone…'):Math.floor(voice.seconds/60)+':'+String(voice.seconds%60).padStart(2,'0')+' / 3:00'}</span>
   {voice.active==='recording'&&<button type="button" onClick={()=>voice.stop(false)}><Square size={15}/>{l('إنهاء التسجيل','Stop recording')}</button>}
   <button type="button" onClick={()=>voice.stop(true)} aria-label={l('إلغاء التسجيل','Cancel recording')}><Trash2 size={15}/></button>
  </div>:<div className="km-tools">
   <input hidden type="file" multiple ref={file} accept={Object.keys(types).map(e=>'.'+e).join(',')} onChange={e=>{add(e.target.files);e.target.value=''}}/>
   <button type="button" aria-label={l('إرفاق ملف','Attach file')} title={l('حتى ٤ ملفات، ١٠ ميجا لكل ملف','4 files, 10 MB each')} disabled={working||files.length>=4} onClick={()=>file.current?.click()}><Paperclip size={18}/></button>
   <button type="button" aria-label={l('تسجيل صوتي','Record voice note')} disabled={working||files.length>=4} onClick={voice.start}><Mic size={18}/></button>
   {!!options.length&&<button type="button" aria-label={l('منشن','Mention')} aria-expanded={!!typed||picker} disabled={working} onClick={()=>toggle(!picker)}><AtSign size={18}/></button>}
  </div>}
 </>
}
