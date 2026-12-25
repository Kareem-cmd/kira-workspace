import { Remove } from './recycle';
import { useEffect, useRef, useState } from 'react';
import {
  Check,
  FileDown,
  Link2,
  Paperclip,
  Trash2,
  Upload,
  Send,
  Plus,
  Flag,
  Mail,
  X,
  UserRound,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { day, type Row, type Member } from '@/lib/model';
import { WorkLog } from './work-log';
import type { Act } from '@/lib/operations';
import { accepted, availableStates, needsApproval, validateAttachment } from '@/lib/tasks';
import { listFiles, fetchAttachment, type Attachment } from '@/lib/task-files';
import { Field, Pick, type Edit } from './editor';
import { toast } from 'sonner';

type Props = {
  edit: Edit;
  act: Act;
  me: Member;
  rows: Row[];
  members: Member[];
  tour: boolean;
  close: () => void;
  save: (p: any) => Promise<void>;
};
function weight(n: number) {
  return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.ceil(n / 1024) + ' KB';
}
export function TaskEditor({ edit, me, rows, members, tour, close, save, act }: Props) {
  const row = edit.row as Row | undefined;
  const [draft, change] = useState<any>(() => ({
    title: '',
    status: 'مفتوحة',
    due: day(),
    dueTime: '',
    notes: '',
    priority: 'عادية',
    projectId: '',
    steps: [],
    ...row?.data,
    ...edit.data,
  }));
  const [reviewNote, writeNote] = useState('');
  const [discussion, discuss] = useState(false);
  const [activityMounted, showActivity] = useState(false);
  const [activityTab, pickActivity] = useState(0);
  function activity(tab: number) {
    pickActivity(tab);
    showActivity(true);
    discuss(true);
  }
  const [manualLink, showLink] = useState('');
  const copyLink = async () => {
    if (!row || tour) return;
    const url = new URL(location.pathname, location.origin);
    url.searchParams.set('task', row.id);
    try {
      await navigator.clipboard.writeText(url.href);
      showLink('');
      toast.success('اتنسخ رابط المهمة. فتحه محتاج حساب له صلاحية.');
    } catch {
      showLink(url.href);
    }
  };
  const [owner, setOwner] = useState(row?.owner || me.email);
  const [cid, setCid] = useState(row?.clientId || edit.clientId || '');
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [fileError, setFileError] = useState('');
  const [added, addFiles] = useState<File[]>([]),
    [removed, removeFiles] = useState<Attachment[]>([]),
    [attached, attach] = useState<Attachment[]>([]);
  const [checking, check] = useState(!!row),
    [refresh, refetch] = useState(0),
    [step, writeStep] = useState('');
  const admin = me.role === 'admin';
  const restricted = !!cid || !!(row && needsApproval(row)) || owner !== me.email;
  const locked = !admin && restricted && row?.data.status === 'مكتملة';
  const review = draft.status === 'مطلوب تعديل' && row?.data.status !== draft.status;
  const latest = rows.find((r) => r.id === row?.id);
  const picker = useRef<HTMLInputElement>(null);
  const set = (key: string, value: any) => change((d: any) => ({ ...d, [key]: value }));
  const steps: { text: string; done: boolean }[] = Array.isArray(draft.steps)
    ? draft.steps
        .filter((s: any) => typeof s?.text === 'string' && typeof s?.done === 'boolean')
        .slice(0, 40)
    : [];
  const assign =
    me.role === 'admin' && owner !== me.email && row?.owner !== owner && draft.status !== 'مكتملة';
  const linked = rows.find((r) => r.id === cid && r.kind === 'client');
  const team = members.filter((m) => m.active || m.email === owner);
  const onChoose = (files: File[]) => {
    try {
      if (added.length + files.length > 8) throw Error('أضف ٨ ملفات بحد أقصى في المرة الواحدة.');
      files.forEach(validateAttachment);
      addFiles((old) => [
        ...old,
        ...files.filter((f) => !old.some((a) => a.name === f.name && a.size === f.size)),
      ]);
      setError('');
    } catch (e: any) {
      setError(e.message);
    }
  };
  useEffect(() => {
    if (!row) return;
    let active = true;
    check(true);
    setFileError('');
    listFiles(row.id, tour)
      .then((files) => {
        if (active) attach(files);
      })
      .catch((e) => {
        if (active) setFileError(e.message);
      })
      .finally(() => {
        if (active) check(false);
      });
    return () => {
      active = false;
    };
  }, [row?.id, tour, refresh]);
  const addStep = () => {
    if (!step.trim() || steps.length >= 40) return;
    set('steps', [...steps, { text: step.trim(), done: false }]);
    writeStep('');
  };
  const submit = async () => {
    if (busy) return;
    if (discussion || locked) return;
    if (review && !reviewNote.trim()) return setError('اكتب التعديلات المطلوبة قبل الحفظ.');
    if (!draft.title.trim()) return setError('اكتب عنوان المهمة.');
    if (draft.dueTime && !draft.due) return setError('اختار تاريخ التسليم مع الوقت.');
    const items =
      step.trim() && steps.length < 40 ? [...steps, { text: step.trim(), done: false }] : steps;
    setBusy(true);
    setError('');
    try {
      await save({
        kind: 'task',
        id: row?.id,
        version: row?.version,
        owner,
        assign: me.role === 'admin',
        reviewNote: review ? reviewNote : '',
        clientId: cid,
        data: { ...draft, title: draft.title.trim(), steps: items },
        added,
        removed,
      });
      edit.onSaved?.(owner !== me.email);
      close();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(v) => !v && !busy && close()}>
      <DialogContent
        dir="rtl"
        className="editor k-task-editor"
        onOpenAutoFocus={(e) => {
          if (row) e.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle>
            <span className="k-task-kicker">
              <Flag size={14} /> KIRA / TASKS
            </span>
            {row ? 'تفاصيل المهمة' : 'مهمة جديدة'}
          </DialogTitle>
          <DialogDescription>
            {row?.data.assignedBy ? 'أضافها أو أسندها ' + row.data.assignedBy + ' · ' : ''}
            {cid
              ? 'مرتبطة بالعميل ' + (linked?.data.name || '')
              : 'بدون عميل · يراها المسؤول والمدير فقط'}
          </DialogDescription>
          {!!row && !tour && (
            <button type="button" className="k-copy-link" onClick={copyLink}>
              <Link2 size={15} />
              نسخ رابط المهمة
            </button>
          )}
          {row && (
            <div className="op-nav op-detail-tabs">
              <button type="button" aria-pressed={!discussion} onClick={() => discuss(false)}>
                التفاصيل
              </button>
              <button type="button" aria-pressed={discussion} onClick={() => activity(activityTab)}>
                النشاط والوقت {latest?.comments ? ' · ' + latest.comments : ''}
                {latest?.started ? ' ●' : ''}
              </button>
            </div>
          )}
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {row && activityMounted && (
            <div hidden={!discussion}>
              <WorkLog
                row={latest || row}
                me={me}
                members={members}
                act={act}
                tab={activityTab}
                pick={pickActivity}
                visible={discussion}
              />
            </div>
          )}
          <fieldset disabled={busy || locked} hidden={discussion}>
            {locked && <p className="op-caption">اعتمد المدير المهمة. التعديل متاح بعد إعادة فتحها.</p>}
            {row && row.data.status === 'قيد المراجعة' && admin && (
              <div className="op-verdict">
                <strong>بانتظار قرارك</strong>
                <button
                  type="button"
                  aria-pressed={draft.status === 'مكتملة'}
                  onClick={() => set('status', 'مكتملة')}
                >
                  اعتماد
                </button>
                <button
                  type="button"
                  aria-pressed={draft.status === 'مطلوب تعديل'}
                  onClick={() => set('status', 'مطلوب تعديل')}
                >
                  طلب تعديل
                </button>
              </div>
            )}
            {row && row.data.status === 'مطلوب تعديل' && (
              <button type="button" className="op-verdict" onClick={() => activity(1)}>
                راجع ملاحظات المدير في سجل الحالة ←
              </button>
            )}

            <div className="form-grid">
              {manualLink && (
                <Field label="انسخ رابط المهمة" wide>
                  <input
                    dir="ltr"
                    aria-label="رابط المهمة"
                    readOnly
                    onFocus={(e) => e.target.select()}
                    value={manualLink}
                  />
                </Field>
              )}
              <Field label="عنوان المهمة *" wide>
                <input
                  className="k-title-input"
                  aria-label="عنوان المهمة"
                  placeholder="ما المطلوب إنجازه؟"
                  value={draft.title}
                  maxLength={250}
                  onChange={(e) => set('title', e.target.value)}
                />
              </Field>
              <Field label="المسؤول">
                {me.role === 'admin' ? (
                  <Pick
                    label="المسؤول"
                    value={owner}
                    onChange={setOwner}
                    options={team.map((m) => ({
                      value: m.email,
                      label: m.name + (m.email === me.email ? ' · أنا' : ''),
                    }))}
                  />
                ) : (
                  <strong className="k-read">
                    <UserRound size={16} />
                    {me.name}
                  </strong>
                )}
              </Field>
              <Field label="الحالة">
                <Pick
                  label="الحالة"
                  value={draft.status}
                  onChange={(v) => set('status', v)}
                  options={availableStates(admin, restricted, row?.data.status || '')}
                />
              </Field>
              {review && (
                <Field label="التعديلات المطلوبة *" wide>
                  <textarea
                    aria-label="التعديلات المطلوبة"
                    value={reviewNote}
                    onChange={(e) => writeNote(e.target.value)}
                    maxLength={1000}
                    rows={2}
                  />
                </Field>
              )}
              <Field label="تاريخ التسليم">
                <input
                  aria-label="تاريخ التسليم"
                  type="date"
                  value={draft.due || ''}
                  onChange={(e) => {
                    set('due', e.target.value);
                    if (!e.target.value) set('dueTime', '');
                  }}
                />
              </Field>
              <Field label="الوقت · القاهرة">
                <input
                  aria-label="وقت التسليم"
                  type="time"
                  disabled={!draft.due}
                  value={draft.dueTime || ''}
                  onChange={(e) => set('dueTime', e.target.value)}
                />
              </Field>
              <Field label="الأولوية">
                <Pick
                  label="الأولوية"
                  value={draft.priority}
                  onChange={(v) => set('priority', v)}
                  options={['عادية', 'عاجلة']}
                />
              </Field>
              {!row && me.role !== 'finance' && (
                <Field label="العميل · اختياري">
                  <Pick
                    label="العميل"
                    value={cid}
                    onChange={(id) => {
                      setCid(id);
                      set('projectId', '');
                    }}
                    options={[
                      { value: '', label: 'بدون عميل' },
                      ...rows
                        .filter((r) => r.kind === 'client')
                        .map((r) => ({ value: r.id, label: r.data.name })),
                    ]}
                  />
                </Field>
              )}
              {!!cid && (
                <Field label="المشروع">
                  <Pick
                    label="المشروع"
                    value={draft.projectId || ''}
                    onChange={(v) => set('projectId', v)}
                    options={[
                      { value: '', label: 'بدون مشروع' },
                      ...rows
                        .filter((r) => r.kind === 'project' && r.clientId === cid)
                        .map((r) => ({ value: r.id, label: r.data.title })),
                    ]}
                  />
                </Field>
              )}
              {assign && (
                <div className="wide k-mail-note">
                  <Mail size={16} />
                  <span>
                    {tour ? 'معاينة فقط، لن يتم الإرسال. ' : 'هنبعت إشعار ورابط المهمة إلى '}
                    <bdi>{owner}</bdi>
                    {cid && ' · الإسناد يتيح الوصول للعميل حسب دور العضو.'}
                  </span>
                </div>
              )}
              <Field label="التفاصيل" wide>
                <textarea
                  maxLength={10000}
                  aria-label="تفاصيل المهمة"
                  placeholder="المطلوب، مراجع الشغل، ومعايير التسليم…"
                  value={draft.notes || ''}
                  onChange={(e) => set('notes', e.target.value)}
                  rows={3}
                />
              </Field>
              <div className="wide k-checklist">
                <h3>
                  خطوات التنفيذ{' '}
                  <small>
                    {steps.filter((s) => s.done).length} / {steps.length}
                  </small>
                </h3>
                {steps.map((s, i) => (
                  <div key={i} className="k-file">
                    <label>
                      <input
                        type="checkbox"
                        checked={s.done}
                        onChange={() =>
                          set(
                            'steps',
                            steps.map((x, j) => (j === i ? { ...x, done: !x.done } : x)),
                          )
                        }
                      />
                      <span>{s.text}</span>
                    </label>
                    <button
                      type="button"
                      aria-label={'إزالة الخطوة ' + s.text}
                      onClick={() =>
                        set(
                          'steps',
                          steps.filter((_, j) => i !== j),
                        )
                      }
                    >
                      <X size={16} />
                    </button>
                  </div>
                ))}
                {steps.length < 40 && (
                  <div className="k-add-step">
                    <input
                      aria-label="خطوة جديدة"
                      placeholder="أضف خطوة صغيرة…"
                      maxLength={220}
                      value={step}
                      onChange={(e) => writeStep(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addStep();
                        }
                      }}
                    />
                    <button type="button" aria-label="إضافة خطوة" onClick={addStep}>
                      <Plus size={17} />
                    </button>
                  </div>
                )}
              </div>
            </div>
          </fieldset>
          <fieldset disabled={busy} hidden={discussion}>
            <div className="wide k-uploads">
              <h3>
                <Paperclip size={15} /> المرفقات <small>للمسؤول والمدير فقط</small>
              </h3>
              {checking && <p>جارٍ تحميل الملفات…</p>}
              {fileError && (
                <button type="button" className="late" onClick={() => refetch((n) => n + 1)}>
                  {fileError}
                </button>
              )}
              {attached.map((f) => {
                const del = removed.includes(f);
                return (
                  <div key={f.path} className="k-file">
                    <button
                      type="button"
                      disabled={del}
                      onClick={() => void fetchAttachment(f, tour).catch((e) => toast.error(e.message))}
                    >
                      <FileDown size={16} />
                      <bdi>{f.name}</bdi>
                      <small>{weight(f.size)}</small>
                    </button>
                    <button
                      type="button"
                      disabled={locked}
                      aria-label={(del ? 'استعادة ' : 'إزالة ') + f.name}
                      onClick={() => removeFiles(del ? removed.filter((x) => x !== f) : [...removed, f])}
                    >
                      {del ? 'تراجع عن الإزالة' : <Trash2 size={15} />}
                    </button>
                  </div>
                );
              })}
              {added.map((f, i) => (
                <div key={i} className="k-file">
                  <span>
                    <Paperclip size={15} />
                    <bdi>{f.name}</bdi>
                    <small>{weight(f.size)}</small>
                  </span>
                  <button
                    type="button"
                    aria-label={'إزالة ' + f.name}
                    onClick={() => addFiles(added.filter((_, j) => j !== i))}
                  >
                    <X size={16} />
                  </button>
                </div>
              ))}
              <input
                ref={picker}
                disabled={locked}
                type="file"
                aria-label="اختيار المرفقات"
                hidden
                multiple
                accept={accepted}
                onChange={(e) => {
                  onChoose(Array.from(e.target.files || []));
                  e.target.value = '';
                }}
              />
              {!locked && (
                <button
                  className="k-drop"
                  type="button"
                  onClick={() => picker.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (!busy) onChoose(Array.from(e.dataTransfer.files));
                  }}
                >
                  <Upload size={17} /> أضف ملفات أو اسحبها هنا{' '}
                  <small>صور، PDF، Office، TXT أو ZIP · حتى ١٠ م.ب للملف</small>
                </button>
              )}
              {!!removed.length && <p className="late">هيتم حذف الملفات المحددة عند الحفظ.</p>}
            </div>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <div className="form-actions">
              {row && <Remove row={row} disabled={busy} />}
              {row && restricted && !admin && !locked && draft.status !== 'قيد المراجعة' && (
                <button
                  className="secondary"
                  type="button"
                  onClick={() => set('status', 'قيد المراجعة')}
                >
                  تسليم للمراجعة
                </button>
              )}
              {!locked && (
                <button type="submit" className="primary" disabled={busy}>
                  {assign ? <Send size={16} /> : <Check size={16} />}
                  {busy
                    ? 'جارٍ الحفظ…'
                    : draft.status === 'قيد المراجعة' && row?.data.status !== draft.status
                      ? 'حفظ وإرسال للمراجعة'
                      : review
                        ? 'حفظ طلب التعديل'
                        : draft.status === 'مكتملة' && restricted && admin
                          ? 'حفظ واعتماد'
                          : assign
                            ? 'حفظ وإسناد المهمة'
                            : row
                              ? 'حفظ التعديلات'
                              : 'إضافة المهمة'}
                </button>
              )}
              <button type="button" className="secondary" onClick={close}>
                {locked ? 'إغلاق' : 'إلغاء'}
              </button>
            </div>
          </fieldset>
        </form>
      </DialogContent>
    </Dialog>
  );
}
