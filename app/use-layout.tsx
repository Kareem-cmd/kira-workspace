import { t as trUI } from '@/lib/locale';
import { useRef, useState } from 'react';
import { preferences, type Preferences } from '@/lib/dashboard';
import { supabase } from '@/lib/supabase';
import { toast } from 'sonner';

// Only visual choices are synced. Never use preference metadata to grant access or select rows.
const writes = new Map<string, Promise<void>>();
function read(key: string, saved: unknown) {
  try {
    const local = JSON.parse(localStorage.getItem(key) || 'null');
    if (local?.pending || !saved) return preferences(local?.value);
  } catch {}
  return preferences(saved);
}
export function useLayout(userId: string | undefined, saved: unknown) {
  const key = 'kira-layout-v1:' + (userId || 'demo');
  const [value, set] = useState(() => read(key, saved));
  const current = useRef(value);
  function update(patch: Partial<Preferences>) {
    const next = preferences({ ...current.current, ...patch });
    current.current = next;
    set(next);
    const pending = JSON.stringify({ value: next, pending: !!userId });
    try {
      localStorage.setItem(key, pending);
    } catch {}
    if (!userId || !supabase) return;
    const job = (writes.get(userId) || Promise.resolve()).then(async () => {
      if (current.current !== next || !supabase) return;
      try {
        const { data } = await supabase.auth.getSession();
        if (data.session?.user.id !== userId) return;
        const result = await supabase.auth.updateUser({ data: { kira_layout: next } });
        if (result.error) throw result.error;
        try {
          if (localStorage.getItem(key) === pending)
            localStorage.setItem(key, JSON.stringify({ value: next, pending: false }));
        } catch {}
      } catch {
        if (current.current === next)
          toast.error(
            trUI('تعذّر مزامنة شكل اللوحة مع حسابك. اختياراتك شغالة هنا، جرّب الحفظ تاني بعد رجوع الاتصال.'),
          );
      }
    });
    writes.set(userId, job);
    void job.finally(() => {
      if (writes.get(userId) === job) writes.delete(userId);
    });
  }
  return { value, update };
}
export type LayoutControl = ReturnType<typeof useLayout>;
