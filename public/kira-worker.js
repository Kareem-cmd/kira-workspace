// Private workspace. No data, pages or authentication responses go into Cache Storage.
self.addEventListener('fetch',event=>{
 const r=event.request;
 if(r.mode!=='navigate'||r.method!=='GET'||!r.url.startsWith(self.registration.scope))return;
 event.respondWith(fetch(r).catch(()=>new Response(
  '<!doctype html><html lang="ar" dir="rtl"><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Kira</title><body style="font:18px system-ui;text-align:center;padding:26vh 6vw;background:#e3eafa"><h1>Kira</h1><p>اتصل بالإنترنت وحدّث الصفحة لفتح مساحة العمل.</p><p lang=en dir=ltr>Reconnect and refresh to open your workspace.</p></body></html>',
  {status:503,headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'}})));
});
