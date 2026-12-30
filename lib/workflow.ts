import type {Row} from './model.ts';

export const flowLanes = ['brief','design','delivery'] as const;
export type Lane = typeof flowLanes[number];
export function laneOf(r:Row):Lane {
  return flowLanes.includes(r.data.flowLane) ? r.data.flowLane : 'brief';
}
export function predecessors(r:Row):string[]{
  return Array.isArray(r.data.flowAfter)?r.data.flowAfter.filter((id:unknown)=>typeof id==='string'):[];
}
export function inProject(rows:Row[],project:Row){
  return rows.filter(r=>r.kind==='task'&&r.clientId===project.clientId&&r.data.projectId===project.id);
}
export function blockedBy(task:Row,tasks:Row[]){
  return predecessors(task).filter(id=>!tasks.some(t=>t.id===id&&t.clientId===task.clientId&&
    t.data.projectId===task.data.projectId&&t.data.status==='مكتملة'));
}
export function validParent(task:Row,other:Row){
  return other.kind==='task'&&other.id!==task.id&&task.clientId===other.clientId&&
    task.data.projectId && task.data.projectId===other.data.projectId;
}
// A project can branch, merge and revisit a phase. Only directed cycles are invalid.
export function repeats(task:Row,tasks:Row[]){
  const lookup=new Map(tasks.map(r=>[r.id,r])),seen=new Set<string>();
  const todo=predecessors(task);
  while(todo.length){
    const id=todo.pop()!;
    if(id===task.id)return true;
    if(seen.has(id))continue;
    seen.add(id);
    const parent=lookup.get(id);
    if(parent)todo.push(...predecessors(parent));
  }
  return false;
}
export function checkFlow(task:Row,tasks:Row[]){
  const parents=predecessors(task);
  if(new Set(parents).size!==parents.length||parents.length>12||parents.some(id=>!tasks.some(t=>t.id===id&&validParent(task,t))))return 'link';
  if(repeats(task,tasks))return 'cycle';
  const next=tasks.filter(t=>predecessors(t).includes(task.id));
  if(next.some(t=>!validParent(t,task)))return 'child';
  if(task.data.status!=='مكتملة' && next.some(t=>t.started||['قيد التنفيذ','قيد المراجعة','مكتملة'].includes(t.data.status)))return 'reopen';
  if((task.started||['قيد التنفيذ','قيد المراجعة','مكتملة'].includes(task.data.status))&&blockedBy(task,tasks).length)return 'blocked';
  return '';
}
export const flowErrors = {
  link:['اختار مهمة مختلفة من نفس المشروع، بحد أقصى ١٢ متطلب.','Choose another task in this project, up to 12 prerequisites.'],
  cycle:['الوصلة دي هتعمل حلقة. اختار مهمة تانية.','This would create a loop. Choose another task.'],
  child:['في مهام مرتبطة بالخطوة دي. عدّل الروابط الأول.','Update dependent steps before moving this task.'],
  reopen:['أوقف المهام اللي بدأت وتعتمد على الخطوة دي الأول.','Pause active dependent tasks before reopening this step.'],
  blocked:['أكمل المتطلبات السابقة الأول.','Complete the required steps first.']
} as const;
export function waNumber(raw:string){
 const clean=raw.trim().replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[\s().-]/g,'').replace(/^00/,'+');
 if(/^01[0125]\d{8}$/.test(clean))return '20'+clean.slice(1);
 return /^\+?[1-9]\d{7,14}$/.test(clean)?clean.replace(/^\+/,''):'';
}
export function chatLink(phone:string,text:string){
 const number=waNumber(phone);
 return number?'https://wa.me/'+number+(text.trim()?'?text='+encodeURIComponent(text.trim()):''):'';
}
