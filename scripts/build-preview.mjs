import {build} from 'vite';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,extname} from 'node:path';
const root=process.cwd();
process.env.VITE_KIRA_PREVIEW='1';
process.env.VITE_BASE_PATH='./';
const out=resolve(root,'../Kira-Preview');
mkdirSync(out,{recursive:true});
const data=(bytes,ext)=>'data:'+({'.mp3':'audio/mpeg','.png':'image/png','.webp':'image/webp','.ttf':'font/ttf'}[ext]||'application/octet-stream')+';base64,'+Buffer.from(bytes).toString('base64');
const {output}=await build({base:'./',publicDir:false,define:{'import.meta.env.VITE_SUPABASE_URL':JSON.stringify(''),'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY':JSON.stringify('')},plugins:[{name:'kira-preview-privacy',enforce:'pre',load(id){
 id=id.replaceAll('\\\\','/');
 if(id.endsWith('/public-config.json'))return JSON.stringify({url:'',publishableKey:''});
 if(id.endsWith('/lib/supabase.ts')){
  const assets=Object.fromEntries(['kira-icon.webp','kira-logo.webp',...['pop','spark','touch','win'].map(n=>'fx/'+n+'.mp3')].filter(n=>{try{return readFileSync('public/'+n).length>0}catch{return false}}).map(n=>[n,data(readFileSync('public/'+n),extname(n))]));
  return readFileSync(id,'utf8').replace("import config from '../public-config.json';","const config = {url:'',publishableKey:''};").replace('import.meta.env.BASE_URL + name','('+JSON.stringify(assets)+' as Record<string,string>)[name]||""')
 }
}}],build:{write:false,assetsInlineLimit:6000000,cssCodeSplit:false,rolldownOptions:{output:{codeSplitting:false}},modulePreload:false}});
const js=output.filter(f=>f.type==='chunk');
if(js.length!==1)throw Error('Preview must have exactly one bundle');
const css=output.find(f=>f.fileName.endsWith('.css')).source;
if(js[0].code.includes(JSON.parse(readFileSync('public-config.json','utf8')).publishableKey)||js[0].code.includes('gitrkvuwavgxmmpivglp'))throw Error('Production config detected');
const doc='<!doctype html><html lang="ar" data-offline dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; style-src &#39;unsafe-inline&#39;; script-src &#39;unsafe-inline&#39;; img-src data: blob:; font-src data:; media-src data:; connect-src &#39;none&#39;; form-action &#39;none&#39;"><link rel="icon" href="data:,"><title>Kira Workspace · Preview</title><style>'+css+'</style></head><body><div id="root"></div><script type="module">'+js[0].code.replace(/<\/script/gi,'<\\/script')+'</script></body></html>';
writeFileSync(resolve(out,'Kira.html'),doc);
writeFileSync(resolve(out,'Studio.html'),doc.replace('<html lang="ar"','<html data-builder lang="ar"'));
writeFileSync(resolve(out,'Client.html'),doc.replace('<html lang="ar"','<html data-client-example lang="ar"'));
console.log('Wrote offline preview, bytes:',Buffer.byteLength(doc));
