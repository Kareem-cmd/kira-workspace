import { useCallback, useEffect, useRef, useState } from 'react';
import { type Store, problem } from '@/lib/supabase';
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
        if (id === serial.current) {duringRead.current=null;setLoading(false)}
      }
    },
    [store],
  );
  useEffect(() => {
    load();
    function refresh() {
      if (document.visibilityState === 'visible' && navigator.onLine) load(true);
    }
    function offline() {
      serial.current++;
      duringRead.current=null;
      setLoading(false);
      setOnline(null);
      setError('الاتصال مقطوع. آخر بيانات معروضة قد تكون قديمة.');
    }
    const timer = setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', refresh);
    window.addEventListener('offline', offline);
    return () => {
      serial.current++;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('online', refresh);
      window.removeEventListener('offline', offline);
    };
  }, [load]);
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
    ping();
    document.addEventListener('visibilitychange', ping);
    window.addEventListener('online', ping);
    return () => {
      request++;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', ping);
      window.removeEventListener('online', ping);
    };
  }, [enabled, load, store]);
  return { data, load, applyPosition, loading, error, online, synced };
}
