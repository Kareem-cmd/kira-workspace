import words from './en.json';
import {useSyncExternalStore} from 'react';
const table: Record<string,string> = words;
const listeners = new Set<()=>void>();
let english = false;
try {
  const query = new URLSearchParams(location.search).get('lang');
  english = (query || localStorage.getItem('kira-language-glass-v1')) === 'en';
} catch {}
function apply() {
  if (typeof document === 'undefined') return;
  document.documentElement.lang=english?'en':'ar';
  document.documentElement.dir=direction();
  document.title=english?'Kira Workspace':'Kira Workspace | مساحة كيرا';
}
export function direction(){return english?'ltr' as const:'rtl' as const}
export function locale(){return english?'en-GB':'ar-EG'}
export function lang(ar:string,en:string){return english?en:ar}
export function t(raw:string|number|undefined):string {
  if(raw==null)return '';
  if(typeof raw==='number')return String(raw);
  if(!english || typeof raw !== 'string')return raw;
  const key=raw.trim().replace(/\s+/g,' ');
  if(!Object.hasOwn(table,key)) return raw;
  return raw.replace(raw.trim(),table[key]);
}
function subscribe(listener:()=>void){listeners.add(listener);return ()=>{listeners.delete(listener)}}
export function useLanguage(){return useSyncExternalStore(subscribe,()=>english,()=>false)}
export function switchLanguage(){
  english=!english;
  try {localStorage.setItem('kira-language-glass-v1',english?'en':'ar');
    const url=new URL(location.href);
    if(url.searchParams.has('lang')){url.searchParams.set('lang',english?'en':'ar');history.replaceState(history.state,'',url)}
  }catch{}
  apply();
  listeners.forEach(f=>f());
}
apply();
