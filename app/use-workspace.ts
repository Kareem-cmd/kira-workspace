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
  const load = useCallback(
    async (silent = false) => {
      const id = ++serial.current;
      if (!silent) setLoading(true);
      try {
        const snapshot = await store.readWorkspace();
        if (id !== serial.current) return;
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
        if (id === serial.current) setLoading(false);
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
  return { data, load, loading, error, online, synced };
}
