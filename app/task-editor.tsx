import {useRefreshOn} from './live';
import { t as trUI, direction as flowDir } from '@/lib/locale';
import {flowLanes,laneOf,predecessors,validParent} from '@/lib/workflow';
import {planDates} from '@/lib/insights';
import {lang as l} from '@/lib/locale';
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
  const [repeat,setRepeat]=useState(0),[cycles,setCycles]=useState(3),[created,setCreated]=useState(0),[ack,setAck]=useState(false);
  let schedule:string[]=[];
  if(repeat && draft.due) {
    try { schedule=planDates(draft.due,cycles,repeat); } catch { /* An incomplete date field is not a schedule. */ }
  }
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
      toast.success(trUI('اتنسخ رابط المهمة. فتحه محتاج حساب له صلاحية.'));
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
  const flowRow={...row,id:row?.id||'',data:draft,clientId:cid,kind:'task'} as Row;
  const dependencies=predecessors(flowRow);
  const eligible=rows.filter(other=>validParent(flowRow,other));
  const admin = me.role === 'admin';
  const restricted = !!cid || !!(row && needsApproval(row)) || owner !== me.email;
  const locked = !admin && restricted && row?.data.status === 'مكتملة';
  const review = draft.status === 'مطلوب تعديل' && row?.data.status !== draft.status;
  const latest = rows.find((r) => r.id === row?.id);
  const newer = !!row && !!latest && latest.version > row.version;
  useRefreshOn(['files'],()=>refetch(n=>n+1),!!latest && !tour && !busy);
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
      if (added.length + files.length > 8) throw Error(trUI('أضف ٨ ملفات بحد أقصى في المرة الواحدة.'));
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
    if (discussion || locked || newer) return;
    if (review && !reviewNote.trim()) return setError(trUI('اكتب التعديلات المطلوبة قبل الحفظ.'));
    if (!draft.title.trim()) return setError(trUI('اكتب عنوان المهمة.'));
    if (draft.dueTime && !draft.due) return setError(trUI('اختار تاريخ التسليم مع الوقت.'));
    if(repeat&&(!schedule.length||draft.status!=='مفتوحة'||added.length||!ack))return setError(l('حدّد موعدًا وحالة مفتوحة وأكّد الجدول بدون مرفقات.','Set a due date, use Open status, remove attachments and confirm the schedule.'));
    const items =
      step.trim() && steps.length < 40 ? [...steps, { text: step.trim(), done: false }] : steps;
    setBusy(true);
    setError('');
    try {
      const dates=repeat?schedule:[draft.due];
      for(let i=created;i<dates.length;i++){
      await save({
        kind: 'task',
        id: row?.id,
        version: row?.version,
        owner,
        assign: me.role === 'admin',
        reviewNote: review ? reviewNote : '',
        clientId: cid,
        data: { ...draft, due:dates[i], title: draft.title.trim(), steps: items },
        added,
        removed,
      });
      if(repeat)setCreated(i+1);
      }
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
        dir={flowDir()}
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
            {row ? trUI('تفاصيل المهمة') : trUI('مهمة جديدة')}
          </DialogTitle>
          <DialogDescription>
            {row?.data.assignedBy ? trUI('أضافها أو أسندها ') + row.data.assignedBy + ' · ' : ''}
            {cid
              ? trUI('مرتبطة بالعميل ') + (linked?.data.name || '')
              : trUI('بدون عميل · يراها المسؤول والمدير فقط')}
          </DialogDescription>
          {!busy && newer && <p role="status" className="late">
            {l('المهمة اتحدّثت. مسودتك لسه موجودة. انسخ تعديلاتك وافتح المهمة تاني قبل الحفظ.','Task updated. Your draft is still here. Copy your edits and reopen before saving.')}
          </p>}
          {!!row && !tour && (
            <button type="button" className="k-copy-link" onClick={copyLink}>
              <Link2 size={15} />
              {trUI("نسخ رابط المهمة")}
            </button>
          )}
          {row && (
            <div className="op-nav op-detail-tabs">
              <button type="button" aria-pressed={!discussion} onClick={() => discuss(false)}>
                {trUI("التفاصيل")}
              </button>
              <button type="button" aria-pressed={discussion} onClick={() => activity(activityTab)}>
                {trUI("النشاط والوقت")} {latest?.comments ? ' · ' + latest.comments : ''}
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
            {locked && <p className="op-caption">{trUI("اعتمد المدير المهمة. التعديل متاح بعد إعادة فتحها.")}</p>}
            {row && row.data.status === 'قيد المراجعة' && admin && (
              <div className="op-verdict">
                <strong>{trUI("بانتظار قرارك")}</strong>
                <button
                  type="button"
                  aria-pressed={draft.status === 'مكتملة'}
                  onClick={() => set('status', 'مكتملة')}
                >
                  {trUI("اعتماد")}
                </button>
                <button
                  type="button"
                  aria-pressed={draft.status === 'مطلوب تعديل'}
                  onClick={() => set('status', 'مطلوب تعديل')}
                >
                  {trUI("طلب تعديل")}
                </button>
              </div>
            )}
            {row && row.data.status === 'مطلوب تعديل' && (
              <button type="button" className="op-verdict" onClick={() => activity(1)}>
                {trUI("راجع ملاحظات المدير في سجل الحالة ←")}
              </button>
            )}

            <div className="form-grid">
              {manualLink && (
                <Field label={trUI("انسخ رابط المهمة")} wide>
                  <input
                    dir="ltr"
                    aria-label={trUI("رابط المهمة")}
                    readOnly
                    onFocus={(e) => e.target.select()}
                    value={manualLink}
                  />
                </Field>
              )}
              <Field label={trUI("عنوان المهمة *")} wide>
                <input
                  className="k-title-input"
                  aria-label={trUI("عنوان المهمة")}
                  placeholder={trUI("ما المطلوب إنجازه؟")}
                  value={draft.title}
                  maxLength={250}
                  onChange={(e) => set('title', e.target.value)}
                />
              </Field>
              <Field label={trUI("المسؤول")}>
                {me.role === 'admin' ? (
                  <Pick
                    label={trUI("المسؤول")}
                    value={owner}
                    onChange={v=>{setOwner(v);setAck(false)}}
                    options={team.map((m) => ({
                      value: m.email,
                      label: m.name + (m.email === me.email ? l(' · أنا',' · me') : ''),
                    }))}
                  />
                ) : (
                  <strong className="k-read">
                    <UserRound size={16} />
                    {me.name}
                  </strong>
                )}
              </Field>
              <Field label={trUI("الحالة")}>
                <Pick
                  label={trUI("الحالة")}
                  value={draft.status}
                  onChange={(v) => set('status', v)}
                  options={availableStates(admin, restricted, row?.data.status || '')}
                />
              </Field>
              {review && (
                <Field label={trUI("التعديلات المطلوبة *")} wide>
                  <textarea
                    aria-label={trUI("التعديلات المطلوبة")}
                    value={reviewNote}
                    onChange={(e) => writeNote(e.target.value)}
                    maxLength={1000}
                    rows={2}
                  />
                </Field>
              )}
              <Field label={trUI("تاريخ التسليم")}>
                <input
                  aria-label={trUI("تاريخ التسليم")}
                  disabled={!!created}
                  type="date"
                  value={draft.due || ''}
                  onChange={(e) => {
                    set('due', e.target.value);setAck(false);
                    if (!e.target.value) set('dueTime', '');
                  }}
                />
              </Field>
              <Field label={trUI("الوقت · القاهرة")}>
                <input
                  aria-label={trUI("وقت التسليم")}
                  type="time"
                  disabled={!draft.due}
                  value={draft.dueTime || ''}
                  onChange={(e) => set('dueTime', e.target.value)}
                />
              </Field>
              {!row&&<div className="wide kx-repeat">
               <Field label={l('تكرار المهمة','Repeat task')}><select disabled={!!created} value={repeat} onChange={e=>{setRepeat(+e.target.value);setAck(false)}}>
                <option value={0}>{l('مرة واحدة','Once')}</option><option value={1}>{l('كل يوم','Daily')}</option><option value={7}>{l('كل أسبوع','Weekly')}</option><option value={14}>{l('كل أسبوعين','Every two weeks')}</option><option value={28}>{l('كل 4 أسابيع','Every four weeks')}</option>
               </select></Field>
               {!!repeat&&<><Field label={l('عدد المرات','Occurrences')}><select disabled={!!created} value={cycles} onChange={e=>{setCycles(+e.target.value);setAck(false)}}>{[2,3,4,5,6,7,8,9,10,11,12].map(n=><option key={n}>{n}</option>)}</select></Field>
               <small dir="ltr">{schedule.length?schedule.join(' · '):l('اختر تاريخ تسليم صحيحًا','Choose a valid first due date')}</small>
               {!!created&&<p>{l('تم حفظ ','Saved ')+created+l(' مهام، هتكمّل المواعيد الباقية فقط.',' tasks. Only remaining dates will be saved.')}</p>}
               <label><input type="checkbox" checked={ack} onChange={e=>setAck(e.target.checked)}/>{l('إنشاء المهام دي دلوقتي كمهام مفتوحة مستقلة من غير مرفقات. ','Create separate open tasks now, without attachments. ')}{!tour&&owner!==me.email&&l('لكل مهمة إشعار منفصل للمسؤول.','Each assignment sends a separate notification.')}</label></>}
              </div>}
              <Field label={trUI("الأولوية")}>
                <Pick
                  label={trUI("الأولوية")}
                  value={draft.priority}
                  onChange={(v) => set('priority', v)}
                  options={['عادية', 'عاجلة']}
                />
              </Field>
              {!row && me.role !== 'finance' && (
                <Field label={trUI("العميل · اختياري")}>
                  <Pick
                    label={trUI("العميل")}
                    value={cid}
                    onChange={(id) => {
                      setCid(id);
                      set('projectId', '');set('flowAfter',[]);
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
                <Field label={trUI("المشروع")}>
                  <Pick
                    label={trUI("المشروع")}
                    value={draft.projectId || ''}
                    onChange={(v) => {set('projectId', v);set('flowAfter',[])}}
                    options={[
                      { value: '', label: 'بدون مشروع' },
                      ...rows
                        .filter((r) => r.kind === 'project' && r.clientId === cid)
                        .map((r) => ({ value: r.id, label: r.data.title })),
                    ]}
                  />
                </Field>
              )}
              {!!draft.projectId&&<section className="wide kg-relations">
                <label>{l('مرحلة سير العمل','Workflow stage')}
                  <select value={laneOf(flowRow)} onChange={e=>{set('flowLane',e.target.value)}}>
                  {flowLanes.map((v,i)=><option key={v} value={v}>{l(['استلام وتخطيط','التصميم والتنفيذ','المراجعة والتسليم'][i],['Brief & planning','Production','Review & delivery'][i])}</option>)}</select>
                </label>
                {<details open={dependencies.length>0||!!edit.data?.flowLane}><summary>{l('يعتمد على','Depends on')} · {dependencies.length}</summary>
                  <small>{l('اختار المهام المطلوب إتمامها قبل البدء.','Choose the tasks that must finish first.')}</small>
                  {eligible.length===0&&<p>{l('مفيش مهام تانية في المشروع','No other tasks in this project')}</p>}
                  {eligible.map(parent=><label key={parent.id}><input type="checkbox" checked={dependencies.includes(parent.id)}
                    disabled={!dependencies.includes(parent.id)&&dependencies.length>=12}
                    onChange={e=>set('flowAfter',e.target.checked?[...dependencies,parent.id]:dependencies.filter(x=>x!==parent.id))}/>
                    {parent.data.title} · {trUI(parent.data.status)}</label>)}
                  {dependencies.filter(id=>!eligible.some(x=>x.id===id)).map(id=><button type="button" key={id} onClick={()=>set('flowAfter',dependencies.filter(x=>x!==id))}>{l('فك ارتباط بخطوة غير متاحة','Remove unavailable dependency')}</button>)}
                </details>}
              </section>}
              {assign && (
                <div className="wide k-mail-note">
                  <Mail size={16} />
                  <span>
                    {tour ? trUI('معاينة فقط، لن يتم الإرسال. ') : trUI('هنبعت إشعار ورابط المهمة إلى ')}
                    <bdi>{owner}</bdi>
                    {cid && trUI(' · الإسناد يتيح الوصول للعميل حسب دور العضو.')}
                  </span>
                </div>
              )}
              <Field label={trUI("التفاصيل")} wide>
                <textarea
                  maxLength={10000}
                  aria-label={trUI("تفاصيل المهمة")}
                  placeholder={trUI("المطلوب، مراجع الشغل، ومعايير التسليم…")}
                  value={draft.notes || ''}
                  onChange={(e) => set('notes', e.target.value)}
                  rows={3}
                />
              </Field>
              <div className="wide k-checklist">
                <h3>
                  {trUI("خطوات التنفيذ")}{' '}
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
                      aria-label={trUI('إزالة الخطوة ') + s.text}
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
                      aria-label={trUI("خطوة جديدة")}
                      placeholder={trUI("أضف خطوة صغيرة…")}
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
                    <button type="button" aria-label={trUI("إضافة خطوة")} onClick={addStep}>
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
                <Paperclip size={15} /> {trUI("المرفقات")} <small>{trUI("للمسؤول والمدير فقط")}</small>
              </h3>
              {checking && <p>{trUI("جارٍ تحميل الملفات…")}</p>}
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
                      onClick={() => void fetchAttachment(f, tour).catch((e) => toast.error(trUI(e.message)))}
                    >
                      <FileDown size={16} />
                      <bdi>{f.name}</bdi>
                      <small>{weight(f.size)}</small>
                    </button>
                    <button
                      type="button"
                      disabled={locked}
                      aria-label={(del ? trUI('استعادة ') : trUI('إزالة ')) + f.name}
                      onClick={() => removeFiles(del ? removed.filter((x) => x !== f) : [...removed, f])}
                    >
                      {del ? trUI('تراجع عن الإزالة') : <Trash2 size={15} />}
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
                    aria-label={trUI('إزالة ') + f.name}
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
                aria-label={trUI("اختيار المرفقات")}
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
                  <Upload size={17} /> {trUI("أضف ملفات أو اسحبها هنا")}{' '}
                  <small>{trUI("صور، PDF، Office، TXT أو ZIP · حتى ١٠ م.ب للملف")}</small>
                </button>
              )}
              {!!removed.length && <p className="late">{trUI("هيتم حذف الملفات المحددة عند الحفظ.")}</p>}
            </div>
            {error && (
              <p className="form-error" role="alert">
                {trUI(error)}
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
                  {trUI("تسليم للمراجعة")}
                </button>
              )}
              {!locked && (
                <button type="submit" className="primary" disabled={busy || newer}>
                  {assign ? <Send size={16} /> : <Check size={16} />}
                  {busy
                    ? trUI('جارٍ الحفظ…')
                    : draft.status === 'قيد المراجعة' && row?.data.status !== draft.status
                      ? trUI('حفظ وإرسال للمراجعة')
                      : review
                        ? trUI('حفظ طلب التعديل')
                        : draft.status === 'مكتملة' && restricted && admin
                          ? trUI('حفظ واعتماد')
                          : assign
                            ? trUI('حفظ وإسناد المهمة')
                            : row
                              ? trUI('حفظ التعديلات')
                              : trUI('إضافة المهمة')}
                </button>
              )}
              <button type="button" className="secondary" onClick={close}>
                {locked ? trUI('إغلاق') : trUI('إلغاء')}
              </button>
            </div>
          </fieldset>
        </form>
      </DialogContent>
    </Dialog>
  );
}
