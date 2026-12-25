import nodemailer from 'npm:nodemailer@11.2.0';

const base='https://workspace.kira-studios.com/';
function browserHeaders(req: Request) {
 const origin=req.headers.get('origin');
 if(origin && origin!=='https://workspace.kira-studios.com' && origin!=='https://kareem-cmd.github.io') return null;
 return {
  'Access-Control-Allow-Origin': origin || 'https://workspace.kira-studios.com',
  'Vary': 'Origin',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-supabase-api-version',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store'
 };
}
const esc=(text:string)=>String(text||'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async req=>{
 const cors=browserHeaders(req);
 if(!cors) return new Response(null,{status:403});
 const reply =(status:string,code=200)=>Response.json({status},{status:code,headers:cors});
 if(req.method==='OPTIONS')return new Response(null,{headers:cors});
 if(req.method!=='POST')return reply('invalid',405);
 const auth=req.headers.get('authorization')||'';
 if(!/^Bearer [^ ]+$/i.test(auth))return reply('denied',401);
 const input=await req.json().catch(()=>null);
 if(!input||!(input.id===null||typeof input.id==='string'&&uuid.test(input.id)))return reply('invalid',400);
 let phase='user';
 try{
  const url=Deno.env.get('SUPABASE_URL')!;
  const pub=JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')||'{}').default||Deno.env.get('SUPABASE_ANON_KEY')!;
  const key=JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')||'{}').default||Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const pass=Deno.env.get('KIRA_TASK_SMTP');
  if(!url||!pub||!key||!pass)return reply('not_ready',503);
  const user=await fetch(url+'/auth/v1/user',{headers:{apikey:pub,Authorization:auth},redirect:'error',signal:AbortSignal.timeout(8500)});
  if(!user.ok)return reply('denied',403);
  const {id:actor}=await user.json();
  if(!uuid.test(actor))return reply('denied',403);
  const h=new Headers({'Content-Type':'application/json',apikey:key});
  if(!key.startsWith('sb_secret_'))h.set('Authorization','Bearer '+key);
  async function rpc(target:string|null,receipt:string|null){
   const r=await fetch(url+'/rest/v1/rpc/kira_task_dispatch',{method:'POST',headers:h,body:JSON.stringify({actor,target,receipt}),redirect:'error',signal:AbortSignal.timeout(8500)});
   if(!r.ok)throw Error('dispatch');
   return await r.json();
  }
  phase='reserve';
  const job=await rpc(input.id,null);
  if(!job.id)return reply('empty');
  if(!uuid.test(job.id)||!uuid.test(job.receipt)||!/^[-+.a-zA-Z0-9_]+@[a-zA-Z0-9.-]+[.][a-zA-Z]{2,}$/.test(job.email))return reply('invalid');
  phase='send';
  const address='info@kira-studios.com';
  const transport=nodemailer.createTransport({
   host:'smtp.hostinger.com',port:465,secure:true,auth:{user:address,pass},
   connectionTimeout:9000,greetingTimeout:9000,socketTimeout:15000,
   disableFileAccess:true,disableUrlAccess:true
  });
  const link=base+'?task='+job.id;
  const deadline=job.due?job.due+(job.time?' · '+job.time+' بتوقيت القاهرة':''):'بدون موعد محدد';
  const title=String(job.title).slice(0,250);
  const by=String(job.by||'مدير الفريق').slice(0,150);
  const sent=await transport.sendMail({
   from:{name:'Kira Studio',address},to:{name:'',address:job.email},subject:'مهمة جديدة من كيرا — '+title.replace(/[\r\n]/g,' ').slice(0,100),
   messageId:'<task-'+job.receipt+'@kira-studios.com>',
   text:'أسند إليك '+by+' مهمة جديدة.\n'+title+'\nموعد التسليم '+deadline+'\nافتح المهمة بعد تسجيل الدخول\n'+link,
   html:'<div dir="rtl" lang="ar" style="margin:auto;max-width:540px;font:16px/1.9 Arial,sans-serif;color:#241e2a;border:1px solid #ded9dd;padding:28px;border-top:4px solid #b31038"><b dir="ltr" style="color:#b31038;letter-spacing:2px">KIRA / STUDIO</b><p>أسند إليك '+esc(by)+' مهمة جديدة.</p><h2>'+esc(title)+'</h2><p>موعد التسليم <bdi>'+esc(deadline)+'</bdi></p><a style="display:inline-block;background:#b31038;color:white;padding:10px 24px;text-decoration:none" href="'+link+'">فتح المهمة في كيرا</a><p style="font-size:13px;color:#615a69">سجّل دخولك ببريدك في الفريق لمراجعة التفاصيل والمرفقات وتحديث الحالة.</p></div>'
  });
  if(!sent.accepted?.length)return reply('retry');
  phase='ack';
  const result=await rpc(job.id,job.receipt);
  return reply(result.done?'sent':'changed');
 }catch(e){
  const code=String((e as {code?:string})?.code||'');
  console.warn('Task notification',phase,/^[A-Z_]{2,22}$/.test(code)?code:'failed');
  return reply(phase==='send'?'retry':'unavailable',phase==='reserve'?403:200);
 }
});
