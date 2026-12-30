import { t as trUI, direction as flowDir, locale as uiLocale } from '@/lib/locale';
import { useState, useEffect } from 'react';
import { ChevronLeft, ChevronRight, CalendarPlus, CalendarDays, Video, Clock3 } from 'lucide-react';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Field } from './editor';
import { day, type Member, type Row } from '@/lib/model';
import type { Act, Meeting } from '@/lib/operations';

const dt = (value: string) => new Date(value + 'T12:00:00Z');
const key = (date: Date) => date.toISOString().slice(0, 10);
const shift = (date: string, i: number) => {
  const v = dt(date);
  v.setUTCDate(v.getUTCDate() + i);
  return key(v);
};
const monthShift = (date: string, i: number) => {
  const v = dt(date.slice(0, 7) + '-01');
  v.setUTCMonth(v.getUTCMonth() + i);
  return key(v);
};
const label = (date: string, monthOnly = false) =>
  dt(date).toLocaleDateString(uiLocale(), {
    month: 'long',
    ...(monthOnly
      ? { year: 'numeric' as const }
      : { day: 'numeric' as const, weekday: 'long' as const }),
    timeZone: 'UTC',
  });

export function Calendar({
  rows,
  members,
  me,
  meetings,
  initial,
  open,
  act,
}: {
  rows: Row[];
  members: Member[];
  me: Member;
  meetings: Meeting[];
  initial: string;
  open: (r: Row) => void;
  act: Act;
}) {
  const target = meetings.find((m) => m.id === initial);
  const [selected, setDay] = useState(target?.date.slice(0, 10) || day()),
    [mine, only] = useState(me.role !== 'admin'),
    [edit, setEdit] = useState<Meeting | undefined>(target);
  const start = selected.slice(0, 7) + '-01',
    first = shift(start, -((dt(start).getUTCDay() + 1) % 7));
  useEffect(() => {
    if (target) {
      setDay(target.date.slice(0, 10));
      setEdit(target);
    }
  }, [initial]);
  const slots = [
    ...meetings
      .filter((m) => !mine || m.guests.includes(me.email))
      .map((m) => ({
        id: m.id,
        date: m.date.slice(0, 10),
        time: m.date.slice(11),
        label: 'اجتماع',
        title: m.title,
        kind: 'meeting',
        onClick: () => setEdit(m),
      })),
    ...rows
      .filter((r) => !mine || r.owner === me.email)
      .map((r) => ({
        id: r.id,
        date: String(r.data.due),
        time: r.data.dueTime || '',
        label:
          trUI((
            { task: 'مهمة', project: 'مشروع', document: 'فاتورة', deal: 'متابعة' } as Record<
              string,
              string
            >
          )[r.kind]) +
          ' · ' +
          trUI(r.data.status || r.data.stage),
        title: r.data.title,
        kind: r.kind,
        onClick: () => open(r),
      })),
  ].sort((a, b) => (a.date + (a.time || '24:00')).localeCompare(b.date + (b.time || '24:00')));
  const byDate = new Map<string, typeof slots>();
  for (const e of slots) {
    if (!byDate.has(e.date)) byDate.set(e.date, []);
    byDate.get(e.date)!.push(e);
  }
  const list = byDate.get(selected) || [];
  return (
    <div className="op-calendar">
      <section className="panel op-month">
        <div className="op-month-head">
          <button aria-label={trUI("الشهر السابق")} onClick={() => setDay(monthShift(selected, -1))}>
            <ChevronRight size={17} />
          </button>
          <strong>{label(start, true)}</strong>
          <button aria-label={trUI("الشهر التالي")} onClick={() => setDay(monthShift(selected, 1))}>
            <ChevronLeft size={17} />
          </button>
          <button onClick={() => setDay(day())}>{trUI("اليوم")}</button>
          <button aria-pressed={mine} onClick={() => only(!mine)}>
            {trUI("مواعيدي")}
          </button>
        </div>
        <div className="op-days">
          {['سبت', 'أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة'].map((s) => (
            <strong key={s}>{trUI(s)}</strong>
          ))}
          {Array.from({ length: 42 }, (_, i) => {
            const date = shift(first, i),
              items = byDate.get(date) || [];
            return (
              <button
                key={date}
                data-out={date.slice(0, 7) !== start.slice(0, 7)}
                aria-label={date + ' · ' + items.length + trUI(' مواعيد')}
                aria-pressed={date === selected}
                aria-current={date === day() ? 'date' : undefined}
                onClick={() => setDay(date)}
              >
                <b>{Number(date.slice(-2))}</b>
                {items.slice(0, 2).map((e) => (
                  <span data-kind={e.kind} key={e.id}>
                    {e.time} {e.title}
                  </span>
                ))}
                {items.length > 2 && <small>+{items.length - 2}</small>}
                {!!items.length && <i>{items.length}</i>}
              </button>
            );
          })}
        </div>
        <div className="op-key">
          <span>{trUI("تسليمات ومتابعات")}</span>
          <span>{trUI("اجتماعات")}</span>
          <span>{trUI("فواتير مستحقة")}</span>
        </div>
      </section>
      <section className="panel op-agenda">
        <small>{trUI("بتوقيت القاهرة")}</small>
        <h2>{label(selected)}</h2>
        <button
          className="primary"
          onClick={() =>
            setEdit({
              id: '',
              host: me.email,
              title: '',
              notes: '',
              minutes: 30,
              date: selected + 'T10:00',
              guests: [me.email],
            })
          }
        >
          <CalendarPlus size={16} /> {trUI("اجتماع جديد")}
        </button>
        {!list.length && <p className="op-empty">{trUI("مفيش مواعيد في اليوم ده.")}</p>}
        {list.map((e) => (
          <button key={e.id} className="op-event" onClick={e.onClick} data-kind={e.kind}>
            <span>
              {e.kind === 'meeting' ? <Video size={15} /> : <CalendarDays size={15} />}
              {trUI(e.label)}
            </span>
            <strong>{e.title}</strong>
            <small>
              <Clock3 size={13} />
              {e.time || trUI('طوال اليوم')}
            </small>
          </button>
        ))}
      </section>
      {edit && (
        <MeetingForm
          key={edit.id}
          me={me}
          members={members}
          current={edit}
          close={() => setEdit(undefined)}
          act={act}
          changed={(date) => {
            setDay(date);
            only(false);
          }}
        />
      )}
    </div>
  );
}
function MeetingForm({
  current,
  me,
  members,
  act,
  close,
  changed,
}: {
  current: Meeting;
  me: Member;
  members: Member[];
  act: Act;
  close: () => void;
  changed: (d: string) => void;
}) {
  const [meeting, update] = useState(current),
    [busy, setBusy] = useState(false),
    [cancel, confirm] = useState(false),
    [error, setError] = useState('');
  const can = me.role === 'admin' || me.email === current.host;
  async function submit(remove = false) {
    if (!can || busy) return;
    setBusy(true);
    setError('');
    try {
      await act(remove ? 'cancel' : 'meeting', { ...meeting, text: meeting.title });
      changed(meeting.date.slice(0, 10));
      toast.success(trUI(remove ? 'تم إلغاء الاجتماع' : 'اتحفظ الاجتماع في التقويم'));
      close();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(v) => !v && !busy && close()}>
      <DialogContent dir={flowDir()} className="editor op-meeting">
        <DialogHeader>
          <DialogTitle>{current.id ? trUI('تفاصيل الاجتماع') : trUI('اجتماع جديد')}</DialogTitle>
          <DialogDescription>{trUI("بتوقيت القاهرة · الإشعارات داخل كيرا للحاضرين فقط")}</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <fieldset disabled={!can || busy} className="form-grid">
            <Field label={trUI("اسم الاجتماع")} wide>
              <input
                aria-label={trUI("اسم الاجتماع")}
                value={meeting.title}
                required
                maxLength={170}
                onChange={(e) => update({ ...meeting, title: e.target.value })}
              />
            </Field>
            <Field label={trUI("التاريخ والوقت")}>
              <input
                aria-label={trUI("تاريخ الاجتماع")}
                type="datetime-local"
                value={meeting.date}
                required
                onChange={(e) => update({ ...meeting, date: e.target.value })}
              />
            </Field>
            <Field label={trUI("المدة بالدقائق")}>
              <input
                type="number"
                min={5}
                max={720}
                required
                value={meeting.minutes || ''}
                onChange={(e) => update({ ...meeting, minutes: Number(e.target.value) })}
              />
            </Field>
            <div className="wide op-guests">
              <b>{trUI("الحاضرون")}</b>
              {members
                .filter((m) => m.active)
                .map((m) => (
                  <label key={m.email}>
                    <input
                      type="checkbox"
                      checked={meeting.guests.includes(m.email)}
                      disabled={m.email === meeting.host || m.email === me.email}
                      onChange={(e) =>
                        update({
                          ...meeting,
                          guests: e.target.checked
                            ? [...meeting.guests, m.email]
                            : meeting.guests.filter((v) => v !== m.email),
                        })
                      }
                    />
                    {m.name}
                  </label>
                ))}
            </div>
            <Field label={trUI("ملاحظات أو رابط الاجتماع")} wide>
              <textarea
                rows={3}
                maxLength={2000}
                value={meeting.notes}
                onChange={(e) => update({ ...meeting, notes: e.target.value })}
              />
            </Field>
          </fieldset>
          {error && (
            <p role="alert" className="late">
              {trUI(error)}
            </p>
          )}
          <div className="form-actions">
            {can && (
              <button className="primary" disabled={busy || cancel}>
                {trUI("حفظ الاجتماع")}
              </button>
            )}
            <button className="secondary" type="button" disabled={busy} onClick={close}>
              {trUI("إغلاق")}
            </button>
            {current.id && can && (
              <button
                className="text-button"
                type="button"
                disabled={busy}
                onClick={() => (cancel ? void submit(true) : confirm(true))}
              >
                {cancel ? trUI('تأكيد إلغاء الاجتماع') : trUI('إلغاء الاجتماع')}
              </button>
            )}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
