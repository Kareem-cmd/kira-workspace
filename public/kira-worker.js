// Private workspace. No data, pages or authentication responses go into Cache Storage.
self.addEventListener('fetch',event=>{
 const r=event.request;
 if(r.mode!=='navigate'||r.method!=='GET'||!r.url.startsWith(self.registration.scope))return;
 event.respondWith(fetch(r).catch(()=>new Response(
  '<!doctype html><html lang="ar" dir="rtl"><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Kira</title><body style="font:18px system-ui;text-align:center;padding:26vh 6vw;background:#e3eafa"><h1>Kira</h1><p>اتصل بالإنترنت وحدّث الصفحة لفتح مساحة العمل.</p><p lang=en dir=ltr>Reconnect and refresh to open your workspace.</p></body></html>',
  {status:503,headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'}})));
});

// Only opaque routing IDs are carried. The workspace rechecks access on open.
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
const labels={
 chat:['رسالة جديدة','New message'],
 mention:['حد عمل لك منشن','You were mentioned'],
 task:['اتسندت لك مهمة جديدة','New task assigned to you'],
 due:['موعد تسليم مهمتك قرب','Your task is due soon'],
 test:['إشعارات كيرا شغالة على الجهاز ده','Notifications are working on this device']
};
self.addEventListener('push',event=>{
 let data={};
 try{data=event.data.json()||{}}catch{}
 const en=data.lang==='en';
 const kind=Object.hasOwn(labels,data.kind)?data.kind:'chat';
 const url=new URL(self.registration.scope);
 if((kind==='task'||kind==='due')&&/^[a-f0-9-]{36}$/.test(data.task))url.searchParams.set('task',data.task);
 if((kind==='chat'||kind==='mention')&&/^[0-9]{1,20}$/.test(data.message))url.searchParams.set('chatMessage',data.message);
 const shown=self.registration.showNotification('Kira Workspace',{
   body:labels[kind][en?1:0],dir:en?'ltr':'rtl',lang:en?'en':'ar',
   tag:'kira-'+(data.id||kind),icon:new URL('kira-192.png',url).href,
   data:{url:url.href}
 });
 event.waitUntil(shown.then(async()=>{
   if(kind!=='test'||!data.receipt)return;
   try{
     const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
     const closed=!windows.some(w=>w.url.startsWith(self.registration.scope));
     const opts={credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000)};
     await fetch('https://gitrkvuwavgxmmpivglp.supabase.co/rest/v1/rpc/kira_push_receipt',{...opts,method:'POST',
       headers:{apikey:'sb_publishable__zRZi1QUqWfjFIf3-MIQTw_mceGJAHH','Content-Type':'application/json'},
       body:JSON.stringify({ticket:data.id,proof:data.receipt,closed})});
   }catch{} // Notification display must not depend on the callback.
 }));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  const scope=new URL(self.registration.scope);
  const target=new URL(event.notification.data?.url||scope.href,scope);
  if(target.origin!==scope.origin||target.pathname!==scope.pathname)return;
  const list=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  for(const w of list){
    const u=new URL(w.url);
    if(u.pathname!==scope.pathname||u.searchParams.has('preview'))continue;
    if(!target.search)return w.focus();
    try{
      await w.focus();
      w.postMessage({type:'kira-notification',query:target.search});
      return;
    }catch{}
  }
  await self.clients.openWindow(target.href);
 })());
});
