import { supabase } from './supabase';
import { prettyFileName, validateAttachment } from './tasks';
export type Attachment = { path: string; name: string; size: number };
const bucket = () => supabase!.storage.from('kira-tasks');
const samples = new Map<string, File>();
export function clearSamples() {
  samples.clear();
}
export async function listFiles(id: string, demo: boolean): Promise<Attachment[]> {
  if (demo)
    return [...samples.entries()]
      .filter(([path]) => path.startsWith(id + '/'))
      .map(([path, f]) => ({ path, name: f.name, size: f.size }));
  const files: Attachment[] = [];
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await bucket().list(id, {
      limit: 100,
      offset,
      sortBy: { column: 'name', order: 'asc' },
    });
    if (error || !data) throw Error('تعذّر عرض المرفقات. أعد المحاولة.');
    files.push(
      ...data
        .filter((f) => f.id)
        .map((f) => ({
          path: id + '/' + f.name,
          name: prettyFileName(f.name),
          size: f.metadata?.size || 0,
        })),
    );
    if (data.length < 100) return files;
  }
}
export async function updateFiles(id: string, added: File[], removed: Attachment[], demo: boolean) {
  const failed: string[] = [];
  for (const f of added) {
    try {
      const { encoded, type } = validateAttachment(f);
      const path = id + '/' + crypto.randomUUID() + '_' + encoded;
      if (demo) samples.set(path, f);
      else {
        const { error } = await bucket().upload(path, f, {
          contentType: type,
          cacheControl: '0',
          upsert: false,
        });
        if (error) throw error;
      }
    } catch {
      failed.push(f.name);
    }
  }
  if (removed.length && !failed.length) {
    const paths = removed.filter((r) => r.path.startsWith(id + '/')).map((r) => r.path);
    if (demo) paths.forEach((p) => samples.delete(p));
    else
      try {
        const { error, data } = await bucket().remove(paths);
        if (error || data?.length !== paths.length) throw Error();
      } catch {
        failed.push('إزالة الملفات المحددة');
      }
  }
  return failed;
}
export async function fetchAttachment(f: Attachment, demo: boolean) {
  const blob = demo ? samples.get(f.path) : (await bucket().download(f.path)).data;
  if (!blob) throw Error('تعذر تحميل الملف. راجع صلاحياتك وحاول مرة أخرى.');
  const a = document.createElement('a');
  const href = URL.createObjectURL(blob);
  a.href = href;
  a.download = f.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(href), 30000);
}
export async function taskMail(id: string | null) {
  try {
    const { data, error } = await supabase!.functions.invoke('kira-task-mail', {
      body: { id },
      signal: AbortSignal.timeout(40000),
    });
    if (!error && data?.status === 'sent') return 'sent';
    if (!error && data?.status === 'empty') return 'empty';
  } catch {}
  return 'retry';
}
