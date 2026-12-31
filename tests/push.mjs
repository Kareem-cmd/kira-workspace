import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

// A push can arrive with no open windows. This harness never contacts a device.
const handlers={};
const scope='https://example.test/kira-workspace/';
let windowURL=null,alert=null,handled=null,clients=[];
const self={
  addEventListener:(name,handler)=>handlers[name]=handler,
  registration:{scope,showNotification:async(title,options)=>{alert={title,...options}}},
  clients:{matchAll:async()=>clients,openWindow:async url=>{windowURL=url}}
};
vm.runInNewContext(readFileSync(new URL('../public/kira-worker.js',import.meta.url),'utf8'),{self,URL});
const waitUntil=p=>{handled=p};
const id='11111111-1111-4111-8111-111111111111';
for(const kind of ['chat','mention','task','due','test']){
  handlers.push({data:{json:()=>({id,kind,lang:'ar',message:'123',task:id,body:'HIDDEN'})},waitUntil});
  await handled;
  assert.equal(alert.title,'Kira Workspace');
  assert(!JSON.stringify(alert).includes('HIDDEN'));
  handlers.notificationclick({notification:{...alert,close(){}},waitUntil});
  await handled;
  assert.equal(windowURL,scope+(['task','due'].includes(kind)?'?task='+id:kind==='test'?'':'?chatMessage=123'));
}
let query=null;
clients=[{url:scope,focus:async()=>{},postMessage:m=>{query=m.query}}];
handlers.notificationclick({notification:{data:{url:scope+'?chatMessage=123'},close(){}},waitUntil});
await handled;
assert.equal(query,'?chatMessage=123');
handlers.notificationclick({notification:{data:{url:'https://other.example.test/'},close(){}},waitUntil});
await handled;
assert.equal(windowURL,scope);
console.log('PASS: push with closed workspace, chat and task routes, safe previews and existing window focus.');
