import {type Row,type docKinds} from './model.ts';
import {projectProgress} from './insights.ts';
export type SharedItem = {
  title:string; type:'project'|keyof typeof docKinds;status:string;done?:number;total?:number;
  due?:string;date?:string;number?:string;currency?:string;scope?:string;terms?:string;
  discount?:number;taxRate?:number;
  items?:{name:string;details:string;qty:string|number;price:string|number}[]
};
export type PublicView={signal?:string;name:string;message:string;until:string;items:SharedItem[]};
export function shareable(rows:Row[],client:Row){
 if(client.kind!=='client'||client.data.status==='مؤرشف')return [];
 return rows.filter(r=>r.clientId===client.id&&(r.kind==='project'||r.kind==='document'&&r.data.status==='صادر'))
    .sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
}
// Mirror the existing server allowlist. Never pass full CRM records to the client view.
export function previewClient(rows:Row[],client:Row,selection:string[],message:string,until:string):PublicView{
 const items=shareable(rows,client).filter(r=>selection.includes(r.id)).map((r):SharedItem=>{
   const {title,due,status,docKind,date,number,currency,items,taxRate,discount,terms,scope}=r.data;
   if(r.kind==='project'){
     const {done,total}=projectProgress(rows,r);
     return {title,due,status,type:'project',done,total};
   }
   return {title,due,status,type:docKind,number,currency,date,taxRate,discount,terms,scope,
     items:(items||[]).map(({name,details,qty,price}:any)=>({name,details,qty,price}))}
 });
 return {name:client.data.name,message,until,items};
}
