import {useEffect, useRef, useState} from 'react';
import {supabase} from '@/lib/supabase';

type Scope = 'workspace'|'profiles'|'thread'|'files'|'roster'|'presence'|'chat'|'reaction'|'receipt'|'refresh';
type Batch = Set<Scope>;
const listeners = new Set<(events:Batch)=>void>();
const allowed = new Set<Scope>(['workspace','profiles','thread','files','roster','presence','chat','reaction','receipt','refresh']);

// Keep one channel per page, never a subscription per card or per member.
// The event body isn't a data source. Every reader uses its existing permissions.
export function watchChanges(topic:string, receive:(batch:Batch)=>void, state?:(up:boolean)=>void) {
  const client=supabase;
  if (!client) return ()=>{};
  const team=topic==='kira:team';
  let closed=false, connected=false, tries=0, generation=0;
  let channel:ReturnType<typeof client.channel>|undefined;
  let timer:number|undefined, retry:number|undefined, safety:number|undefined;
  const pending:Batch=new Set();
  function queue(event:Scope='refresh') {
    if(closed || document.hidden || !navigator.onLine || !allowed.has(event))return;
    pending.add(event);
    // Bounded window: continuous activity cannot indefinitely delay a refresh.
    if (timer!==undefined) return;
    timer=window.setTimeout(()=>{
      timer=undefined;
      const batch=new Set(pending);
      pending.clear();
      if(!closed && !document.hidden && navigator.onLine) receive(batch);
    },team?145:350);
  }
  function fallback(){
    clearTimeout(safety);
    safety=window.setTimeout(()=>{queue();fallback()},connected ? 180000 : 10000);
  }
  function change(up:boolean){
    if(connected===up)return;
    connected=up;
    state?.(up);
    fallback();
  }
  function reconnect(){
    if(closed || retry!==undefined || !navigator.onLine)return;
    retry=window.setTimeout(async()=>{
      retry=undefined;
      if(closed || connected)return;
      ++generation;
      const old=channel;
      channel=undefined;
      if(old)await client!.removeChannel(old).catch(()=>{});
      if(!closed)join();
    },Math.min(60000,4000*2**Math.min(tries++,4)));
  }
  function join(){
    if(!client || closed)return;
    const id=++generation;
    try {
      channel=client.channel(topic,{config:{private:team}});
      channel.on('broadcast',{event:'*'},msg=>{
        if(id===generation)queue(team?msg.event as Scope:'refresh');
      }).subscribe(status=>{
        if(closed||id!==generation)return;
        const up=status==='SUBSCRIBED';
        change(up);
        if(up){
          clearTimeout(retry);retry=undefined;tries=0;
          queue(); // catch writes between the first snapshot and the join, or during an outage
        }else reconnect();
      });
    } catch {
      change(false);
      reconnect();
    }
  }
  const visible=()=>{if(!document.hidden){queue();if(!connected)reconnect()}};
  const offline=()=>change(false);
  document.addEventListener('visibilitychange',visible);
  window.addEventListener('online',visible);
  window.addEventListener('offline',offline);
  window.addEventListener('pageshow',visible);
  fallback();
  join();
  return ()=>{
    closed=true;
    clearTimeout(timer);clearTimeout(retry);clearTimeout(safety);
    document.removeEventListener('visibilitychange',visible);
    window.removeEventListener('online',visible);
    window.removeEventListener('offline',offline);
    window.removeEventListener('pageshow',visible);
    if(channel)void client.removeChannel(channel).catch(()=>{});
  };
}

export function useTeamChanges(identity?:string) {
  const [live,setLive]=useState(false);
  useEffect(()=>{
    setLive(false);
    if(!identity)return;
    return watchChanges('kira:team',events=>listeners.forEach(fn=>fn(events)),setLive);
  },[identity]);
  return live && !!identity;
}

export function useRefreshOn(scopes:Scope[], refresh:()=>unknown, enabled=true) {
  const latest=useRef({scopes,refresh,enabled});
  useEffect(()=>{latest.current={scopes,refresh,enabled}});
  useEffect(()=>{
    const listener=(events:Batch)=>{
      const next=latest.current;
      if(next.enabled && (events.has('refresh') || next.scopes.some(s=>events.has(s))))next.refresh();
    };
    listeners.add(listener);
    return ()=>{listeners.delete(listener)};
  },[]);
}
