import {DevicePush} from './device-push';
import {lang} from '@/lib/locale';
import {useRefreshOn} from './live';
import { t as trUI, direction as flowDir } from '@/lib/locale';
import { useEffect, useRef, useState } from 'react';
import {
  AlarmClock,
  AtSign,
  CheckCheck,
  MessageSquareText,
  History,
  Play,
  Square,
  Send,
  Timer,
  ArrowUpLeft,
  Bell,
  CalendarDays,
  RotateCcw,
  Download,
  DatabaseBackup,
} from 'lucide-react';
import { toast } from 'sonner';
import type { Row, Member } from '@/lib/model';
import {
  localDate,
  elapsed,
  duration,
  timeOf,
  type Act,
  type Thread,
  type Notice,
  type Extras,
} from '@/lib/operations';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';

export function TimeLabel({ row }: { row: Row }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!row.started) return;
    const i = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(i);
  }, [row.started]);
  return <bdi className={row.started ? 'op-live' : ''}>{duration(timeOf(row))}</bdi>;
}
export function WorkLog({
  row,
  me,
  members,
  act,
  tab,
  pick,
  visible,
}: {
  tab: number;
  pick: (v: number) => void;
  visible: boolean;
  row: Row;
  me: Member;
  members: Member[];
  act: Act;
}) {
  const [thread, put] = useState<Thread>(),
    [draft, type] = useState(''),
    [mentions, choose] = useState<string[]>([]),
    [working, wait] = useState(false),
    [error, fail] = useState('');
  const serial = useRef(0);
  const allowed = members.filter(
    (m) => m.active && m.email !== me.email && (m.email === row.owner || m.role === 'admin'),
  );
  const name = (email: string) => members.find((x) => x.email === email)?.name || 'عضو سابق';
  const refresh = async (action = 'thread') => {
    const n = ++serial.current;
    if (action !== 'thread') wait(true);
    try {
      const data = await act(action, {
        id: row.id,
        ...(action === 'comment' ? { text: draft.trim(), mentions } : {}),
      });
      if (n === serial.current) {
        put(data);
        fail('');
        if (action === 'comment') {
          type('');
          choose([]);
          pick(0);
        }
      }
    } catch (e: any) {
      if (n === serial.current) fail(e.message);
    } finally {
      if (action !== 'thread') wait(false);
    }
  };
  useEffect(() => {
    if (visible) void refresh();
    return () => {
      serial.current++;
    };
  }, [row.id, visible]);
  useRefreshOn(['thread','workspace'],()=>void refresh(),visible && !working);
  const list =
    thread?.events.filter((e) => (tab === 0 ? e.kind === 'comment' : e.kind !== 'comment')) || [];
  return (
    <section className="op-thread" aria-label={trUI("تنفيذ المهمة")}>
      <div className="op-clock">
        <div>
          <Timer size={17} />
          <strong>
            {row.started ? trUI('المؤقت يعمل') : me.role === 'admin' ? trUI('إجمالي وقت الفريق') : trUI('وقت العمل')}
          </strong>
          <TimeLabel row={row} />
        </div>
        <button
          className="secondary"
          type="button"
          disabled={
            working ||
            (!row.started && !['مفتوحة', 'قيد التنفيذ', 'مطلوب تعديل'].includes(row.data.status))
          }
          onClick={() => void refresh(row.started ? 'stop' : 'start')}
        >
          {row.started ? <Square size={13} /> : <Play size={13} />}
          {row.started ? trUI('إيقاف') : trUI('بدء المؤقت')}
        </button>
      </div>
      <div className="op-nav">
        {['التعليقات', 'سجل الحالة', 'سجل الوقت'].map((s, i) => {
          const Icon = [MessageSquareText, History, AlarmClock][i];
          return (
            <button type="button" key={i} aria-pressed={tab === i} onClick={() => pick(i)}>
              <Icon size={15} />
              {s}
            </button>
          );
        })}
      </div>
      {error && (
        <p role="alert" className="late">
          {trUI(error)}
        </p>
      )}
      {tab === 0 && (
        <div className="op-compose">
          <textarea
            aria-label={trUI("تعليق على المهمة")}
            placeholder={trUI("اكتب تحديث أو اطلب مراجعة…")}
            maxLength={3000}
            rows={2}
            value={draft}
            disabled={working}
            onChange={(e) => type(e.target.value)}
          />
          <div className="op-mentions">
            {!!allowed.length && <AtSign size={15} />}
            {allowed.map((m) => (
              <button
                type="button"
                key={m.email}
                aria-pressed={mentions.includes(m.email)}
                disabled={working}
                onClick={() =>
                  choose(
                    mentions.includes(m.email)
                      ? mentions.filter((x) => x !== m.email)
                      : [...mentions, m.email],
                  )
                }
              >
                {m.name}
              </button>
            ))}
            <button
              type="button"
              className="primary"
              disabled={!draft.trim() || working}
              onClick={() => void refresh('comment')}
            >
              <Send size={14} />
              {trUI("تعليق")}
            </button>
          </div>
          <small>{trUI("يظهر للمسؤول والمديرين فقط. اختار اسم علشان توصله إشارة.")}</small>
        </div>
      )}
      {!thread && !error && <p>{trUI("جارٍ التحميل…")}</p>}
      {thread && (
        <div className="op-log">
          {tab === 2
            ? thread.time.map((s, i) => (
                <div key={i}>
                  <b>{name(s.person)}</b>
                  <small>{localDate(s.start)}</small>
                  <bdi>{s.stop ? duration(elapsed(s.start, s.stop)) : trUI('يعمل الآن')}</bdi>
                </div>
              ))
            : list.map((e) => (
                <div key={e.id}>
                  <b>{e.by}</b>
                  <small>{localDate(e.at)}</small>
                  <p>
                    {e.mentions.map((u) => (
                      <strong key={u}>@{name(u)} </strong>
                    ))}
                    {e.text}
                  </p>
                </div>
              ))}
          {!(tab === 2 ? thread.time.length : list.length) && (
            <p className="op-empty">
              {
                ['لسه مفيش تعليقات.', 'أي تغيير في الحالة هيظهر هنا.', 'شغّل المؤقت لتسجيل أول جلسة.'][
                  tab
                ]
              }
            </p>
          )}
        </div>
      )}
    </section>
  );
}

export function Inbox({
  tour,
  inbox,
  reminders,
  act,
  open,
  meeting,
}: {
  tour:boolean;
  inbox: Notice[];
  reminders: Row[];
  act: Act;
  open: (id: string) => void;
  meeting: (id: string) => void;
}) {
  const [shown, show] = useState(false),
    [tab, pick] = useState(0);
  const count = inbox.filter((n) => !n.seen).length;
  async function read(id?: string) {
    try {
      await act('read', { id });
    } catch (e: any) {
      toast.error(e.message);
    }
  }
  return (
    <>
      <button
        className="round alert"
        title={trUI("الإشعارات والمواعيد")}
        aria-label={trUI("مركز الإشعارات")}
        onClick={() => {
          pick(count || !reminders.length ? 0 : 1);
          show(true);
        }}
      >
        <Bell size={19} />
        {!!(count || reminders.length) && <small>{count || reminders.length}</small>}
      </button>
      <Sheet open={shown} onOpenChange={show}>
        <SheetContent side="left" className="op-inbox" dir={flowDir()}>
          <SheetHeader>
            <SheetTitle>{trUI("مركز الإشعارات")}</SheetTitle>
            <SheetDescription>{trUI("آخر التحديثات والمواعيد المستحقة")}</SheetDescription>
          </SheetHeader>
          <div className="op-nav">
            <button aria-pressed={!tab} onClick={() => pick(0)}>
              {trUI("الوارد ·")} {count}
            </button>
            <button aria-pressed={tab===1} onClick={() => pick(1)}>
              {trUI("المواعيد ·")} {reminders.length}
            </button>
            <button aria-pressed={tab===2} onClick={()=>pick(2)}>{lang('الجهاز','Device')}</button>
          </div>
          {tab===2&&<DevicePush tour={tour}/>}
          {!tab && count > 0 && (
            <button className="op-read" onClick={() => void read()}>
              <CheckCheck size={16} />
              {trUI("تعليم الكل كمقروء")}
            </button>
          )}
          {tab!==2&&<div className="op-feed">
            {!tab
              ? inbox.map((n) => (
                  <button
                    key={n.id}
                    data-unread={!n.seen}
                    onClick={() => {
                      if (!n.seen) void read(n.id);
                      show(false);
                      if (n.lead) open(n.lead);
                      else if (n.task) open(n.task);
                      else if (n.meeting) meeting(n.meeting);
                    }}
                  >
                    <span>{trUI(n.body)}</span>
                    <b>{n.title}</b>
                    <small>{localDate(n.at)}</small>
                    {(n.task || n.meeting || n.lead) && <ArrowUpLeft size={16} />}
                  </button>
                ))
              : reminders.map((r) => (
                  <button
                    key={r.id}
                    onClick={() => {
                      show(false);
                      open(r.id);
                    }}
                  >
                    <CalendarDays size={16} />
                    <b>{r.data.title || r.data.name}</b>
                    <small>
                      {r.data.due} {r.data.dueTime}
                    </small>
                  </button>
                ))}
            {!(tab ? reminders.length : inbox.length) && (
              <p className="op-empty">
                {tab ? trUI('مفيش مواعيد مستحقة.') : trUI('إشعارات الإسناد والتعليقات والمراجعات هتظهر هنا.')}
              </p>
            )}
          </div>}
        </SheetContent>
      </Sheet>
    </>
  );
}

export function Copies({ data, act }: { data: Extras; act: Act }) {
  const [busy, setBusy] = useState(false);
  const run = async (action: string, day?: string, id?: string) => {
    setBusy(true);
    try {
      const result = await act(action, { day, id });
      if (day) {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([JSON.stringify(result)], { type: 'application/json' }));
        a.download = 'kira-private-' + day + '.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      } else toast.success(trUI('تمت استعادة المهمة'));
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="panel op-copies">
      <h2>
        <DatabaseBackup size={20} />
        {trUI("نسخ البيانات اليومية")}
      </h2>
      <p>
        {trUI("آخر ٧ نسخ داخل نفس المشروع. تشمل السجلات والمالية وسجل العمل ومسارات المرفقات. الملفات نفسها وحسابات الدخول غير مشمولة. احفظ النسخة المنزّلة في مكان آمن.")}
      </p>
      {data.copies?.map((c) => (
        <div key={c.day}>
          <b>{localDate(c.created)}</b>
          <small dir="ltr">{Math.ceil(c.bytes / 1024)} KB</small>
          <button className="secondary" disabled={busy} onClick={() => void run('backup', c.day)}>
            <Download size={15} />
            {trUI("تنزيل")}
          </button>
        </div>
      ))}
      {!!data.archived?.length && (
        <>
          <h2>{trUI("أرشيف الاختبارات")}</h2>
          {data.archived.map((t) => (
            <div key={t.id}>
              <b>{t.title}</b>
              <button
                className="secondary"
                disabled={busy}
                onClick={() => void run('restoreTask', undefined, t.id)}
              >
                <RotateCcw size={14} />
                {trUI("استعادة")}
              </button>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
