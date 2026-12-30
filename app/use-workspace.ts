import { useCallback, useEffect, useRef, useState } from 'react';
import { useTeamChanges, useRefreshOn } from './live';
import { type Store, onlineStore, problem } from '@/lib/supabase';
import type { Member, Row, Activity } from '@/lib/model';
import type { SharedScores } from '@/lib/race';
import type { Extras } from '@/lib/operations';
const initial = {
  ...({} as Extras),
  scores: null as SharedScores | null,
  rows: [] as Row[],
  members: [] as Member[],
  activities: [] as Activity[],
  me: null as Member | null,
};
export function useWorkspace(store: Store) {
  const [data, setData] = useState(initial),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [online, setOnline] = useState<string[] | null>(null),
    [synced, setSynced] = useState('');
  const serial = useRef(0);
  const live = useTeamChanges(store === onlineStore ? data.me?.email : undefined);
  const recheck = useRef(false);
  const pingNow = useRef<()=>void>(()=>{});
  type Position = {version:number; point:{x:number;y:number}};
  const duringRead = useRef<Map<string,Position> | null>(null);
  function patchRow(row:Row, saved?:Position) {
    if (row.kind !== 'task' || !saved || row.version >= saved.version) return row;
    return {...row,version:saved.version,data:{...row.data,flowPoint:saved.point}};
  }
  function applyPosition(row:Row, point:Position['point'], version:number) {
    const saved={point,version};
    duringRead.current?.set(row.id,saved);
    setData(prev=>({...prev,rows:prev.rows.map(r=>r.id===row.id ? patchRow(r,saved) : r)}));
  }
  const load = useCallback(
    async (silent = false) => {
      recheck.current=false;
      const id = ++serial.current;
      const moves = new Map<string,Position>();
      duringRead.current=moves;
      if (!silent) setLoading(true);
      try {
        const snapshot = await store.readWorkspace();
        if (id !== serial.current) return;
        // A refresh started before the drop may return its older position.
        // Merge only into rows that the current user can still see.
        if (moves.size) snapshot.rows=snapshot.rows.map((r:Row)=>patchRow(r,moves.get(r.id)));
        setData(snapshot);
        setSynced(new Date().toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' }));
        setError('');
        return true;
      } catch (e: any) {
        if (id !== serial.current) return;
        if (['42501', '28000', 'PGRST301', 'PGRST303'].includes(e.code)) {
          setData(initial);
          setSynced('');
        }
        setOnline(null);
        setError(problem(e.message));
        return false;
      } finally {
        if (id === serial.current) {
          duringRead.current=null;
          setLoading(false);
          if(recheck.current)void load(true);
        }
      }
    },
    [store],
  );
  useRefreshOn(['workspace','thread','files','roster'],()=>{
    if(duringRead.current)recheck.current=true;
    else void load(true);
  });
  useRefreshOn(['presence','roster'],()=>pingNow.current());
  useEffect(() => {
    load();
    function offline() {
      serial.current++;
      duringRead.current=null;
      setLoading(false);
      setOnline(null);
      setError('الاتصال مقطوع. آخر بيانات معروضة قد تكون قديمة.');
    }

    window.addEventListener('offline', offline);
    return () => {
      serial.current++;

      window.removeEventListener('offline', offline);
    };
  }, [load]);
  useEffect(()=>{
    if(store!==onlineStore || (data.me && !error))return;
    const refresh=()=>{if(!document.hidden&&navigator.onLine&&!duringRead.current)void load(true)};
    const timer=setInterval(refresh,10000);
    window.addEventListener('online',refresh);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{
      clearInterval(timer);
      window.removeEventListener('online',refresh);
      document.removeEventListener('visibilitychange',refresh);
    };
  },[store,load,!!data.me,error]);
  const enabled = !!data.me && !error;
  useEffect(() => {
    if (!enabled) {
      setOnline(null);
      return;
    }
    let request = 0,
      timer: number;
    async function ping() {
      const id = ++request;
      clearTimeout(timer);
      if (document.hidden || !navigator.onLine) {
        setOnline(null);
        return;
      }
      let next = 15000;
      try {
        const roster = await store.heartbeat();
        if (id === request) setOnline(roster);
      } catch (e: any) {
        if (id !== request) return;
        setOnline(null);
        if (['42501', '28000'].includes(e?.code)) load(true);
        if (e?.code === 'PGRST202') next = 120000;
      }
      if (id === request) timer = window.setTimeout(ping, next);
    }
    pingNow.current=ping;
    ping();
    return () => {
      request++;
      clearTimeout(timer);
      pingNow.current=()=>{};
    };
  }, [enabled, load, store]);
  return { data, load, applyPosition, loading, error, online, synced, live };
}
