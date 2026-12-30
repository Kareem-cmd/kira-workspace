import type { Member, Row } from './model';

export const taskStages = [
  'مفتوحة',
  'قيد التنفيذ',
  'متوقفة',
  'قيد المراجعة',
  'مطلوب تعديل',
  'مكتملة',
] as const;
export const needsApproval = (r: Row) =>
  !!(
    r.clientId ||
    r.data.requiresReview ||
    r.data.status === 'قيد المراجعة' ||
    r.data.status === 'مطلوب تعديل'
  );
export const availableStates = (admin: boolean, required: boolean, status: string) =>
  taskStages.filter(
    (s) => admin || s === status || (s !== 'مطلوب تعديل' && (!required || s !== 'مكتملة')),
  );
export const canManageTask = (me: Member, r: Row) => me.role === 'admin' || me.email === r.owner;
const clockInCairo = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
export const cairoTime = () => clockInCairo.format(new Date());
export const overdue = (r: Row, today: string, time = cairoTime()) =>
  r.data.status !== 'مكتملة' &&
  !!r.data.due &&
  (r.data.due < today || (r.data.due === today && !!r.data.dueTime && r.data.dueTime < time));
export function deadline(r: Row, today: string) {
  const due = r.data.due;
  if (!due) return 'بدون موعد';
  return (
    (due === today ? 'اليوم' : due.split('-').reverse().join('/')) +
    (r.data.dueTime ? ' · ' + r.data.dueTime : '')
  );
}
export const compareTasks = (a: Row, b: Row) =>
  Number(a.data.status === 'مكتملة') - Number(b.data.status === 'مكتملة') ||
  (a.data.status === 'مكتملة' ? b.updatedAt.localeCompare(a.updatedAt) : 0) ||
  (a.data.due || '9999').localeCompare(b.data.due || '9999') ||
  (a.data.dueTime || '24:00').localeCompare(b.data.dueTime || '24:00') ||
  Number(b.data.priority === 'عاجلة') - Number(a.data.priority === 'عاجلة') ||
  b.updatedAt.localeCompare(a.updatedAt);
export function taskLink(query: string) {
  const value = new URLSearchParams(query).get('task');
  return value && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value)
    ? value
    : null;
}

export const types: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  txt: 'text/plain',
  zip: 'application/zip',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
export const accepted = Object.keys(types)
  .map((x) => '.' + x)
  .join(',');
export function safeFileName(name: string) {
  const label = name.replace(/[\\/\x00-\x1F\x7F\u202A-\u202E\u2066-\u2069]/g, '').trim();
  const dot = label.lastIndexOf('.');
  const ext = label.slice(dot + 1).toLowerCase();
  if (dot < 1 || !Object.hasOwn(types, ext))
    throw Error('اختار PDF أو صورة أو ملف Office حديث أو ZIP أو TXT.');
  const original = label.slice(0, dot);
  const bytes = new TextEncoder().encode(original);
  if (bytes.length > 180) throw Error('اختصر اسم الملف وحاول تاني.');
  const stem = btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
  return { encoded: stem + '.' + ext, type: types[ext] };
}
export function prettyFileName(name: string) {
  try {
    const entry = name.slice(37),
      dot = entry.lastIndexOf('.');
    const stem = entry.slice(0, dot).replaceAll('-', '+').replaceAll('_', '/');
    const label =
      new TextDecoder().decode(Uint8Array.from(atob(stem), (c) => c.charCodeAt(0))) + entry.slice(dot);
    if (safeFileName(label).encoded === entry) return label;
  } catch {}
  return 'ملف مرفق';
}
export function validateAttachment(file: File) {
  if (!file.size || file.size > 10 * 1024 * 1024)
    throw Error('اختار ملف غير فارغ بحجم ١٠ ميجابايت أو أقل.');
  return safeFileName(file.name);
}
