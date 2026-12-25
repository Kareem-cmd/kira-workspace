'use client';
import studioLogo from './black/studio.png';
import { KiraWing } from './kira-wing';
import { Pipeline } from './pipeline';
import { League } from './league';
import { Controls, Moments, Pace, cue } from './effects';
import { aggregate, sharedScores, memberKey, standings, rulesFor, withCompletion } from '@/lib/race';
import { useState, useEffect, useMemo, useRef } from 'react';
import { invitationNotice, automaticInvite } from '@/lib/invitations';
import { sendInvitation, supabase, asset, onlineStore, type Store } from '@/lib/supabase';
import { Calendar } from './calendar';
import { Publish } from './portal';
import { Inbox, Copies, TimeLabel } from './work-log';
import { operation, type Act } from '@/lib/operations';
import { needsApproval, taskStages } from '@/lib/tasks';
import {
  SlidersHorizontal,
  Menu,
  CalendarDays,
  Timer,
  ClipboardCheck,
  PanelRightClose,
  X,
} from 'lucide-react';
import {
  LayoutDashboard,
  Users,
  Kanban,
  FolderKanban,
  Files,
  ChartNoAxesCombined,
  Plus,
  Search,
  ArrowUpLeft,
  Check,
  Clock,
  Settings,
  RefreshCw,
  Phone,
  Mail,
  Download,
  Copy,
  Wallet,
  LogOut,
  Upload,
  Briefcase,
  AlertCircle,
  Pencil,
} from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Table, TableHeader, TableHead, TableBody, TableRow, TableCell } from '@/components/ui/table';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { Empty, EmptyHeader, EmptyTitle, EmptyDescription } from '@/components/ui/empty';
import { Toaster } from '@/components/ui/sonner';
import { toast } from 'sonner';
import { Editor, Pick, type Edit } from './editor';
import { day, stages, roles, docKinds, totals, money, canWrite, type Row, type Kind } from '@/lib/model';
import { DocumentPreview } from './document-preview';
import { importLegacy } from '@/lib/import-legacy';
import { TaskRows, TasksView } from './task-board';
import { TaskEditor } from './task-editor';
import { canManageTask, overdue, compareTasks, taskLink } from '@/lib/tasks';
import { taskMail, updateFiles, clearSamples } from '@/lib/task-files';
import { MyTasks } from './my-tasks';
import { useLayout } from './use-layout';
import { Finance } from './finance';
import { RemovalProvider, Remove, RecycleBin } from './recycle';
import { Sections } from './sections';
import { ThemePicker, useThemeChoice, Overview, Status, Finder, matches, labels } from './enhancements';
import { useWorkspace } from './use-workspace';
const nav = [
  ['نظرة عامة', LayoutDashboard],
  ['العملاء', Users],
  ['المبيعات', Kanban],
  ['المشروعات', FolderKanban],
  ['المستندات', Files],
  ['الفريق والتقارير', ChartNoAxesCombined],
  ['الإعدادات', Settings],
  ['مالية الشركة', Wallet],
  ['المهام', ClipboardCheck],
  ['التقويم', CalendarDays],
] as const;
const nums = (n: number) => new Intl.NumberFormat('ar-EG').format(n);
function EmptyState({
  title = 'لا توجد نتائج',
  text = 'أضف أول سجل لبدء العمل.',
  action,
}: {
  title?: string;
  text?: string;
  action?: React.ReactNode;
}) {
  return (
    <Empty className="empty">
      <EmptyHeader>
        <div className="empty-icon">
          <Briefcase size={23} />
        </div>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{text}</EmptyDescription>
      </EmptyHeader>
      {action}
    </Empty>
  );
}
function Badge({ text }: { text: string }) {
  return (
    <span
      className={
        'badge ' +
        (['مكتسبة', 'مكتمل', 'مكتملة', 'مسددة', 'نشط'].includes(text)
          ? 'success'
          : ['مفقودة', 'متأخرة', 'عاجلة'].includes(text)
            ? 'danger'
            : ['تفاوض', 'بانتظار العميل', 'صادر'].includes(text)
              ? 'amber'
              : '')
      }
    >
      {text}
    </span>
  );
}
export default function Workspace({
  store = onlineStore,
  exitTour,
  userId,
  savedLayout,
}: {
  userId?: string;
  savedLayout?: unknown;
  store?: Store;
  exitTour?: () => void;
}) {
  const { data, load, loading, error, online, synced } = useWorkspace(store);
  const [mobile, showMenu] = useState(false),
    [collapsed, collapse] = useState(false),
    [finder, find] = useState(false);
  const [page, setPage] = useState(0),
    [q, setQ] = useState(''),
    [filter, setFilter] = useState(''),
    [ownerFilter, setOwnerFilter] = useState(''),
    [edit, setEdit] = useState<Edit | null>(null),
    [client, setClient] = useState<string | null>(null),
    [selectedPreview, setPreview] = useState<Row | null>(null),
    [busy, setBusy] = useState(false),
    [view, setView] = useState('board');
  const [section, switchTo] = useState(0);
  const display = useThemeChoice();
  const layout = useLayout(userId, savedLayout);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    if (!wide) return;
    function exit(e: KeyboardEvent) {
      if (e.key === 'Escape' && !document.querySelector('[role="dialog"]')) setWide(false);
    }
    window.addEventListener('keydown', exit);
    return () => window.removeEventListener('keydown', exit);
  }, [wide]);
  const [filtersOpen, revealFilters] = useState(false);
  const [focusMeet, focusMeeting] = useState('');
  const [detail, setDetail] = useState<{ title: string; items: Row[] } | null>(null);
  const { rows, members, activities, me } = data;
  const clients = rows.filter((r) => r.kind === 'client'),
    deals = rows.filter((r) => r.kind === 'deal'),
    tasks = rows.filter((r) => r.kind === 'task'),
    docs = rows.filter((r) => r.kind === 'document'),
    projects = rows.filter((r) => r.kind === 'project');
  const selected = clients.find((r) => r.id === client);
  const today = day();
  const preview = selectedPreview && docs.find((d) => d.id === selectedPreview.id);
  const names = new Map(clients.map((c) => [c.id, c.data.name]));
  const clientName = (id: string) => names.get(id) || '—';
  const ownerName = (email: string) => members.find((m) => m.email === email)?.name || email;
  const allowed = (k: Kind) => !!me && canWrite(me.role, k);
  const studio = rows.find((r) => r.kind === 'settings');
  const tour = !!exitTour;
  const canRemove = me?.role === 'admin' && (tour || !!data.binEnabled);
  const clockTask = tasks.find((r) => r.started);
  const act: Act = async (action, p = {}) => {
    const res = tour ? await (store as any).demoOp(action, p) : await operation(action, p);
    if (action === 'trash' && p.kind === 'task') setEdit(null);
    if (!['thread', 'backup', 'bin'].includes(action)) {
      const ok = await load(true);
      if (ok === false && ['trash', 'restore'].includes(action))
        toast.warning('تم الحفظ. حدّث الصفحة لرؤية التغييرات.');
    }
    return res;
  };
  const shared = useMemo(() => sharedScores(data.scores, members), [data.scores, members]);
  const month = shared?.month ?? today.slice(0, 7);
  const ready = tour || !!shared;
  const rules = useMemo(() => rulesFor(studio?.data.league, members), [studio, members]);
  const board = useMemo(
    () => standings(tour ? aggregate(rows, members, month) : (shared?.totals ?? []), members, rules),
    [rows, members, month, rules, tour, shared],
  );
  const league =
    me && !ready ? (
      <div className="panel padded" role="status">
        ترتيب الفريق غير متاح حاليًا. جرّب تحديث البيانات.
      </div>
    ) : me ? (
      <League
        board={board}
        me={me}
        members={members}
        month={month}
        rules={rules}
        studio={studio}
        save={save}
        tour={tour}
        online={online}
        expanded={page === 5}
      />
    ) : null;
  const canEdit = (r: Row) =>
    r.kind === 'task'
      ? !!me && canManageTask(me, r)
      : allowed(r.kind) &&
        (me?.role !== 'sales' || (r.owner === me?.email && r.data.docKind !== 'invoice'));
  const showCommercial = !!me && me.role !== 'delivery';
  const visible = (i: number) =>
    me &&
    (i !== 6 || me.role === 'admin') &&
    (i !== 7 || ['admin', 'finance'].includes(me.role)) &&
    (![2, 4].includes(i) || showCommercial);
  const leaving = useRef<Animation | null>(null);
  function cancelExit() {
    if (leaving.current) {
      leaving.current.onfinish = null;
      leaving.current.cancel();
      leaving.current = null;
    }
  }
  useEffect(() => cancelExit, [me?.email, me?.role]);
  function go(n: number, f = '', query = '', pane = 0) {
    cancelExit();
    const area = document.querySelector<HTMLElement>('main.work-area');
    const switchPage = () => {
      setPage(n);
      setWide(false);
      switchTo(pane);
      revealFilters(false);
      if (n !== 9) focusMeeting('');
      setQ(query);
      setFilter(f);
      setOwnerFilter('');
      showMenu(false);
      setDetail(null);
      window.scrollTo({ top: 0 });
    };
    if (
      page !== n &&
      visible(page) &&
      visible(n) &&
      area?.animate &&
      !document.hidden &&
      !document.querySelector('[role="dialog"]') &&
      document.documentElement.dataset.kiraCalm !== 'yes' &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      const animation = area.animate(
        [
          { opacity: 1, translate: '0' },
          { opacity: 0.54, translate: display.theme === 'black' ? '6px 0' : '0' },
        ],
        { duration: 72, easing: 'ease-in', fill: 'forwards' },
      );
      leaving.current = animation;
      animation.onfinish = () => {
        if (leaving.current !== animation) return;
        leaving.current = null;
        switchPage();
      };
    } else switchPage();
  }
  useEffect(() => {
    if (!me || !visible(page)) go(0);
    setClient(null);
    setDetail(null);
    setPreview(null);
    setEdit(null);
    find(false);
  }, [me?.email, me?.role]);
  useEffect(() => {
    if (
      edit?.kind === 'task' &&
      edit.row &&
      me &&
      !loading &&
      !error &&
      !tasks.some((r) => r.id === edit.row.id && canManageTask(me, r))
    ) {
      setEdit(null);
      toast.info('المهمة لم تعد متاحة لحسابك');
    }
  }, [rows, edit, me, loading, error]);
  const sendingTask = useRef(0);
  const retryMail =
    !tour && me?.role === 'admin' && tasks.some((r) => r.mail === 'pending' || r.mail === 'retry');
  useEffect(() => {
    if (tour) return () => clearSamples();
    if (!retryMail) return;
    const id = setInterval(async () => {
      if (document.hidden || !navigator.onLine || sendingTask.current) return;
      sendingTask.current++;
      try {
        if ((await taskMail(null)) === 'sent') await load(true);
      } finally {
        sendingTask.current--;
      }
    }, 40000);
    return () => clearInterval(id);
  }, [retryMail, tour, me?.email]);
  useEffect(() => {
    if (!me || tour || loading || error) return;
    const url = new URL(window.location.href);
    const id = taskLink(url.search);
    if (!id) return;
    url.searchParams.delete('task');
    window.history.replaceState(window.history.state, '', url.href);
    const r = rows.find((r) => r.kind === 'task' && r.id === id);
    if (r && canManageTask(me, r)) setEdit({ kind: 'task', row: r });
    else toast.error('المهمة مش متاحة للحساب الحالي. اتأكد من البريد اللي دخلت بيه.');
  }, [me?.email, me?.role, loading, tour, error, rows]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (me && !document.querySelector('[role=dialog]')) find(true);
      }
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [me]);
  useEffect(() => {
    const mc = (document as any).modelContext;
    if (tour || !me || !mc?.registerTool) return;
    const c = new AbortController();
    Promise.resolve(
      mc.registerTool(
        {
          name: 'search_kira_clients',
          title: 'البحث عن عميل',
          description:
            'Search visible clients by name and update the clients view. Does not mutate records.',
          inputSchema: {
            type: 'object',
            properties: { query: { type: 'string' } },
            required: ['query'],
            additionalProperties: false,
          },
          annotations: { readOnlyHint: true, untrustedContentHint: true },
          execute: (v: any) => {
            if (typeof v?.query !== 'string' || v.query.length > 200) throw Error('Invalid query');
            go(1, '', v.query);
            return {
              clients: clients
                .filter((r) => r.data.name.includes(v.query))
                .map((r) => ({ id: r.id, name: r.data.name })),
            };
          },
        },
        { signal: c.signal },
      ),
    ).catch(() => {});
    return () => c.abort();
  }, [clients.map((c) => c.id + ':' + c.version).join(',')]);
  const [sending, setSending] = useState('');
  const sendingRef = useRef(false);
  async function invite(email: string, justSaved = false) {
    if (tour || me?.role !== 'admin') return;
    if (sendingRef.current) {
      toast.warning('في دعوة قيد الإرسال. أعد المحاولة من جدول الفريق.');
      return;
    }
    sendingRef.current = true;
    setSending(email);
    try {
      const result = await sendInvitation(email);
      const message = (justSaved ? 'تم حفظ العضو. ' : '') + invitationNotice[result];
      if (result === 'sent') toast.success(message, { duration: 7500 });
      else if (result === 'registered') toast.info(message, { duration: 9500 });
      else toast.warning(message, { duration: 12500 });
    } finally {
      sendingRef.current = false;
      setSending('');
    }
  }
  async function mutate(p: any) {
    return store.saveRecord(p);
  }
  async function save(p: any) {
    const { quickCompletion, newMember, added = [], removed = [], ...payload } = p;
    const recipient = automaticInvite(p, tour);
    if (recipient && sendingRef.current) throw Error('استنى لحد ما إرسال الدعوة الحالية يخلص.');
    const old = rows.find((r) => r.id === payload.id);
    if (payload.kind === 'task') payload.data = withCompletion(payload.data, old, day());
    if (tour && payload.kind === 'task')
      payload.sampleFiles = (old?.fileCount || 0) + added.length - removed.length;
    const saved = await mutate(payload);
    let notified = '',
      failed: string[] = [];
    if (payload.kind === 'task' && saved?.id) {
      sendingTask.current++;
      try {
        if (added.length || removed.length) failed = await updateFiles(saved.id, added, removed, tour);
        if (!tour && saved.notify) notified = await taskMail(saved.id);
      } finally {
        sendingTask.current--;
      }
    }
    if (recipient) {
      cue('spark');
      const [refreshed] = await Promise.all([load(true), invite(recipient, true)]);
      if (refreshed === false) toast.warning('تم الحفظ، لكن القائمة محتاجة تحديث.');
      return;
    }
    const complete =
      payload.kind === 'task' && payload.data.status === 'مكتملة' && old?.data.status !== 'مكتملة';
    const won =
      payload.kind === 'deal' && payload.data.stage === 'مكتسبة' && old?.data.stage !== 'مكتسبة';
    if (!complete && !won) cue('spark');
    else if (payload.owner && payload.owner !== me?.email) cue('pop');
    const refreshed = await load(true);
    if (failed.length)
      toast.error('المهمة اتحفظت. راجع المرفقات اللي ما اتحدّثتش', {
        description: failed.join('، '),
        duration: 12000,
      });
    if (notified === 'sent') toast.success('اتسندت المهمة وقبِل خادم البريد الإشعار');
    else if (notified) toast.warning('اتسندت المهمة. تابع حالة الإشعار من لوحة المهام.');
    if (refreshed === false) {
      toast.warning('تم الحفظ، لكن العرض لم يتحدّث بعد. لا تكرّر العملية.');
      return;
    }
    if (p.kind === 'task' && p.id && p.version && p.data.status === 'مكتملة' && quickCompletion) {
      const back = {
        ...p,
        version: p.version + 1,
        data: { ...p.data, status: old?.data.status || 'مفتوحة' },
        ...(old?.data.status === 'مطلوب تعديل'
          ? { reviewNote: 'تراجع المدير عن الاعتماد. راجع الملاحظات السابقة.' }
          : {}),
      };
      delete back.quickCompletion;
      toast.success((p.clientId ? 'اكتملت المتابعة' : 'اكتملت المهمة') + (tour ? ' في الجولة' : ''), {
        duration: 6500,
        action: {
          label: 'تراجع',
          onClick: () => {
            void save(back).catch((e: Error) => toast.error(e.message));
          },
        },
      });
      return;
    }
    if (notified || failed.length) return;
    toast.success(tour ? 'تم التعديل في الجولة فقط' : 'تم الحفظ في مساحة كيرا');
  }
  async function quick(r: Row, patch: any) {
    if (busy) return;
    if (r.kind === 'task' && me) {
      if (!canEdit(r)) return;
      if (me.role !== 'admin' && needsApproval(r) && r.data.status === 'مكتملة') {
        openDetail(r);
        return;
      }
      if (me.role !== 'admin' && patch.status === 'مكتملة' && needsApproval(r))
        patch = { ...patch, status: 'قيد المراجعة' };
      if (patch.status === r.data.status) return;
      if (patch.status === 'مطلوب تعديل') {
        if (me.role !== 'admin') {
          toast.error('طلب التعديل للمدير فقط');
          return;
        }
        setEdit({ kind: 'task', row: r, data: patch });
        return;
      }
    }
    setBusy(true);
    try {
      await save({
        kind: r.kind,
        id: r.id,
        version: r.version,
        owner: r.owner,
        clientId: r.clientId,
        data: { ...r.data, ...patch },
        quickCompletion: r.kind === 'task' && patch.status === 'مكتملة',
      });
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  }
  function canMove(r: Row) {
    return allowed('deal') && (me?.role === 'admin' || r.owner === me?.email);
  }
  async function moveDeal(id: string, stage: string) {
    const r = deals.find((x) => x.id === id);
    if (!r || !canMove(r) || busy || r.data.stage === stage) return;
    if (filter) setFilter('');
    if (stage === 'مفقودة') {
      setEdit({ kind: 'deal', row: r, data: { stage, lostReason: '' } });
      return;
    }
    await quick(r, { stage });
  }
  function openDetail(input: Row) {
    const r = rows.find((x) => x.id === input.id);
    if (!r) return;
    setDetail(null);
    if (r.kind === 'client') setClient(r.id);
    else if (r.kind === 'document') setPreview(r);
    else if (r.kind === 'note') setClient(r.clientId);
    else if (canEdit(r)) setEdit({ kind: r.kind, row: r });
    else setClient(r.clientId);
  }
  function add(kind: Kind, clientId = '', seed: any = {}) {
    setEdit({
      kind,
      clientId,
      data: kind === 'document' ? { terms: studio?.data.terms || '', ...seed } : seed,
    });
  }
  const matching = (r: Row) =>
    matches(r, q, clientName(r.clientId)) && (!ownerFilter || r.owner === ownerFilter);
  const outstanding = (d: Row) =>
    Math.max(
      0,
      Math.round(
        (totals(d.data).total -
          rows
            .filter((r) => r.kind === 'payment' && r.data.documentId === d.id)
            .reduce((n, r) => n + r.data.amount, 0)) *
          100,
      ) / 100,
    );
  function grouped(rs: Row[], value: (r: Row) => number, currency: (r: Row) => string) {
    const sums: Record<string, number> = {};
    rs.forEach((r) => {
      const c = currency(r);
      sums[c] = (sums[c] || 0) + value(r);
    });
    return (
      Object.entries(sums)
        .map(([c, v]) => money(v, c))
        .join(' / ') || money(0)
    );
  }
  const openDeals = deals.filter((r) => !['مكتسبة', 'مفقودة'].includes(r.data.stage));
  const closedCount = deals.length - openDeals.length;
  const wonCount = deals.filter((r) => r.data.stage === 'مكتسبة').length;
  const pendingTasks = tasks.filter((r) => r.data.status !== 'مكتملة').sort(compareTasks);
  const invoices = docs.filter((r) => r.data.docKind === 'invoice' && r.data.status === 'صادر');
  function toolbar(extra?: React.ReactNode, viewPicker?: React.ReactNode) {
    const count = Number(!!filter) + Number(!!ownerFilter);
    return (
      <div className="toolbar">
        <div className="search">
          <Search size={17} />
          <input
            aria-label="البحث"
            placeholder="ابحث باسم العميل أو التفاصيل…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <div className="toolbar-main">
          <button
            className="filter-trigger"
            aria-label="تصفية النتائج"
            aria-expanded={filtersOpen}
            aria-controls="view-filters"
            onClick={() => revealFilters(!filtersOpen)}
          >
            <SlidersHorizontal size={16} />
            تصفية{count > 0 && <b>{nums(count)}</b>}
          </button>
          {count > 0 && !filtersOpen && (
            <button
              className="reset-filter"
              aria-label="مسح الفلاتر"
              onClick={() => {
                setFilter('');
                setOwnerFilter('');
              }}
            >
              <span>{[filter, ownerFilter && ownerName(ownerFilter)].filter(Boolean).join(' · ')}</span>
              <X size={14} />
            </button>
          )}
          {viewPicker}
        </div>
        {filtersOpen && (
          <div className="toolbar-controls filters-open" id="view-filters">
            {extra}
            <Pick
              label="تصفية حسب المسؤول"
              value={ownerFilter}
              onChange={setOwnerFilter}
              options={[
                { value: '', label: 'كل المسؤولين' },
                ...members.map((m) => ({ value: m.email, label: m.name })),
              ]}
            />
            {count > 0 && (
              <button
                className="text-button"
                onClick={() => {
                  setFilter('');
                  setOwnerFilter('');
                  revealFilters(false);
                }}
              >
                مسح الفلاتر <X size={14} />
              </button>
            )}
            <button
              className="filter-done"
              onClick={() => revealFilters(false)}
              aria-label="إغلاق الفلاتر"
              hidden={!filtersOpen}
            >
              <Check size={15} /> تم
            </button>
          </div>
        )}
      </div>
    );
  }
  const taskProps = {
    admin: me?.role === 'admin',
    canEdit,
    open: openDetail,
    ownerName,
    clientName,
    change: (r: Row, status: string) => void quick(r, { status }),
    busy,
  };
  function taskList(list: Row[]) {
    return <TaskRows list={list} compact {...taskProps} />;
  }
  function docList(list: Row[]) {
    return list.length ? (
      <Table className="records">
        <TableHeader>
          <TableRow>
            <TableHead>المستند</TableHead>
            <TableHead>العميل</TableHead>
            <TableHead>القيمة</TableHead>
            <TableHead>الحالة</TableHead>
            <TableHead>التاريخ</TableHead>
            <TableHead>الإجراء</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {list.map((r) => (
            <TableRow key={r.id}>
              <TableCell data-label="المستند">
                <button className="cell-title" onClick={() => setPreview(r)}>
                  {r.data.title}
                </button>
                <small className="cell-sub" dir="ltr">
                  {r.data.number || 'مسودة بدون رقم'}
                </small>
              </TableCell>
              <TableCell data-label="العميل">
                <button onClick={() => setClient(r.clientId)}>{clientName(r.clientId)}</button>
              </TableCell>
              <TableCell data-label="القيمة">{money(totals(r.data).total, r.data.currency)}</TableCell>
              <TableCell data-label="الحالة">
                <Badge
                  text={
                    r.data.docKind === 'invoice' && r.data.status === 'صادر' && outstanding(r) === 0
                      ? 'مسددة'
                      : r.data.status
                  }
                />
              </TableCell>
              <TableCell data-label="التاريخ">{r.data.date || '—'}</TableCell>
              <TableCell className="record-action">
                <button className="text-button" onClick={() => setPreview(r)}>
                  فتح <ArrowUpLeft size={14} />
                </button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    ) : (
      <EmptyState
        title="مستنداتك تبدأ من هنا"
        text="أنشئ عرض سعر أو عقدًا أو فاتورة مرتبطة بعميل."
        action={
          allowed('document') && (
            <button className="primary" onClick={() => add('document', client || '')}>
              إنشاء مستند
            </button>
          )
        }
      />
    );
  }
  const headerAction =
    page === 8 || (page === 0 && !allowed('client') && allowed('task'))
      ? ['task', 'مهمة جديدة']
      : page === 0 && !allowed('client')
        ? ['document', 'إنشاء مستند']
        : page === 0 || page === 1
          ? ['client', 'إضافة عميل']
          : page === 2
            ? ['deal', 'فرصة جديدة']
            : page === 3
              ? ['project', 'مشروع جديد']
              : page === 4
                ? ['document', 'إنشاء مستند']
                : page === 5
                  ? ['member', 'إضافة عضو']
                  : ['service', 'إضافة خدمة'];
  const due = [
    ...pendingTasks,
    ...openDeals,
    ...projects.filter((r) => r.data.status !== 'مكتمل'),
    ...invoices.filter((r) => outstanding(r) > 0),
  ]
    .filter((r) => r.data.due)
    .sort((a, b) => a.data.due.localeCompare(b.data.due));
  const reminders = due.filter((r) => r.data.due <= today);
  const drill = (title: string, items: Row[]) => setDetail({ title, items });

  async function logout() {
    if (exitTour) return exitTour();
    const { error } = await supabase!.auth.signOut({ scope: 'local' });
    if (error) toast.error('تعذر تسجيل الخروج. أعد المحاولة.');
  }
  const logoutButton = (
    <button
      className="quit"
      onClick={logout}
      title={tour ? 'إنهاء الجولة' : 'تسجيل الخروج'}
      aria-label={tour ? 'إنهاء الجولة' : 'تسجيل الخروج'}
    >
      <LogOut size={18} />
    </button>
  );
  const menu = me && (
    <>
      <div className="rail-logo">
        <img src={display.theme === 'black' ? studioLogo : asset('kira-logo.webp')} alt="Kira" />
        <small>WORKSPACE</small>
        <button
          aria-label={collapsed ? 'توسيع القائمة' : 'طي القائمة'}
          onClick={() => collapse(!collapsed)}
        >
          <PanelRightClose size={18} />
        </button>
      </div>
      <nav>
        {[
          [0, 8, 9, 1, 2, 3, 4],
          [7, 5, 6],
        ].map((group, i) => (
          <div key={i}>
            <p>{i ? 'الإدارة' : 'مساحة العمل'}</p>
            {group.filter(visible).map((n) => {
              const [title, Icon] = nav[n];
              return (
                <button
                  key={n}
                  aria-current={page === n ? 'page' : undefined}
                  title={title}
                  onClick={() => go(n)}
                >
                  <Icon size={19} />
                  <span>{title}</span>
                  {n === 8 && pendingTasks.length > 0 && <small>{pendingTasks.length}</small>}
                </button>
              );
            })}
          </div>
        ))}
      </nav>
      <button className="rail-team" title="حالة الفريق" onClick={() => go(5)}>
        <i className={'online-dot ' + (online ? 'here' : '')} />
        <span>
          {online ? (tour ? 'محاكاة الحضور' : 'متصل الآن') + ' · ' + online.length : 'الحضور غير متاح'}
        </span>
      </button>
      <div className="rail-user">
        <span className="face">{me.name.slice(0, 1)}</span>
        <div>
          <b>{me.name}</b>
          <small>{roles[me.role]}</small>
        </div>
        {logoutButton}
      </div>
    </>
  );
  const workspace = (
    <div className={'studio ' + (collapsed ? 'compact' : '') + (wide && page === 0 ? ' dash-wide' : '')}>
      <Toaster position="bottom-left" richColors />
      {me && (
        <Moments
          board={board}
          period={month}
          config={JSON.stringify(rules)}
          identity={memberKey(me)}
          enabled={ready && !error}
          page={page}
        />
      )}

      {me && (
        <>
          <aside className="rail">{menu}</aside>
          <Sheet open={mobile} onOpenChange={showMenu}>
            <SheetContent className="rail drawer" side="right" dir="rtl">
              <SheetTitle className="sr-only">مساحة العمل</SheetTitle>
              <SheetDescription className="sr-only">اختار القسم</SheetDescription>
              {menu}
            </SheetContent>
          </Sheet>
        </>
      )}
      <div className="desk">
        {tour && (
          <div className="tour-bar">
            جولة تجريبية · بيانات وحضور افتراضيان · لا يتم الحفظ
            <button onClick={exitTour}>
              إنهاء الجولة <X size={14} />
            </button>
          </div>
        )}
        {me && (
          <header className="desk-top">
            <button
              aria-label="فتح القائمة"
              className="round mobile-menu"
              onClick={() => showMenu(true)}
            >
              <Menu size={20} />
            </button>
            <button aria-label="بحث في مساحة العمل" className="command" onClick={() => find(true)}>
              <Search size={17} />
              <span>ابحث في مساحة العمل</span>
              <kbd dir="ltr">Ctrl K</kbd>
            </button>
            <div className="spacer" />
            {ready && !error && (
              <Pace
                me={board.people.find((p) => p.id === memberKey(me))}
                open={() => go(5, '', '', 1)}
              />
            )}
            <span className="sync-text">
              {error ? 'غير متزامن' : tour ? 'محاكاة محلية' : 'آخر تحديث ' + synced}
            </span>
            <button className="round" aria-label="تحديث البيانات" onClick={() => load(true)}>
              <RefreshCw size={17} />
            </button>
            <Controls>
              <ThemePicker {...display} />
            </Controls>
            <Inbox
              act={act}
              inbox={data.inbox || []}
              reminders={reminders}
              open={(id) => {
                const r = rows.find((x) => x.id === id);
                if (r) openDetail(r);
                else toast.info('السجل لم يعد متاحًا');
              }}
              meeting={(id) => {
                if (data.meetings?.some((m) => m.id === id)) {
                  focusMeeting(id);
                  go(9);
                } else toast.info('تم إلغاء الاجتماع');
              }}
            />
          </header>
        )}
        <main key={page} className="work-area" data-view={page}>
          {error && (
            <div className="error-banner" role="alert">
              <AlertCircle size={18} />
              <span>
                {!me && error.includes('غير مضاف لفريق كيرا')
                  ? 'تسجيل الدخول نجح، لكن البريد مش مضاف للفريق أو عضويته موقوفة. اطلب من المدير إضافة نفس البريد أو تفعيله من «الفريق والتقارير»، وبعدها اضغط «إعادة المحاولة».'
                  : error}
              </span>
              <button className="secondary" onClick={() => load(!!me)}>
                إعادة المحاولة
              </button>
              {!me && (
                <button className="secondary" onClick={logout}>
                  تسجيل الخروج
                </button>
              )}
            </div>
          )}
          {loading ? (
            <div className="metrics">
              {[1, 2, 3, 4].map((n) => (
                <Skeleton key={n} className="h-36 w-full rounded-xl" />
              ))}
            </div>
          ) : (
            me && (
              <>
                <div className="heading">
                  <div>
                    <h1>{page === 0 ? 'أهلًا، ' + me.name.split(' ')[0] : nav[page][0]}</h1>
                    <p>
                      {page === 0
                        ? new Date().toLocaleDateString('ar-EG', {
                            timeZone: 'Africa/Cairo',
                            weekday: 'long',
                            day: 'numeric',
                            month: 'long',
                            year: 'numeric',
                          })
                        : [
                            '',
                            clients.length + ' عميل في سجلاتك',
                            openDeals.length + ' فرصة مفتوحة',
                            projects.filter((r) => r.data.status !== 'مكتمل').length +
                              ' مشروعات غير مكتملة',
                            'عروض الأسعار والعقود والفواتير والتحصيل',
                            'حالة الاتصال حسب آخر ٤٥ ثانية من النشاط في تبويب ظاهر',
                            'هوية الاستوديو والخدمات والنسخ الاحتياطي',
                            'المصروفات والمرتبات والأصول والمستحقات',
                            pendingTasks.filter((r) => overdue(r, today)).length +
                              ' متأخرة من ' +
                              pendingTasks.length +
                              ' مهمة غير مكتملة',
                            'المهام والتسليمات والاجتماعات بتوقيت القاهرة',
                          ][page]}
                    </p>
                  </div>
                  {display.theme === 'black' && <KiraWing />}
                  {me &&
                    page !== 7 &&
                    !(page === 5 && section !== 0) &&
                    !(page === 6 && section !== 0) &&
                    !(page === 4 && section === 1) &&
                    page !== 9 &&
                    !(tour && page === 5) &&
                    (headerAction[0] === 'member'
                      ? me.role === 'admin'
                      : headerAction[0] === 'task' || allowed(headerAction[0] as Kind)) && (
                      <button
                        className="primary"
                        onClick={() =>
                          headerAction[0] === 'member'
                            ? setEdit({ kind: 'member' })
                            : add(headerAction[0] as Kind)
                        }
                      >
                        <Plus size={18} />
                        {headerAction[1]}
                      </button>
                    )}
                </div>
                {clockTask && (
                  <button className="op-running" onClick={() => openDetail(clockTask)}>
                    <Timer size={15} />
                    المؤقت يعمل · {clockTask.data.title}
                    <TimeLabel row={clockTask} />
                  </button>
                )}
                {page === 9 && (
                  <Calendar
                    rows={due}
                    members={members}
                    me={me}
                    meetings={data.meetings || []}
                    act={act}
                    open={openDetail}
                    initial={focusMeet}
                  />
                )}
                {page === 0 && (
                  <Overview
                    key={me.email + me.role}
                    leaderboard={league}
                    control={layout}
                    wide={wide}
                    setWide={setWide}
                    leaders={ready ? board.people : undefined}
                    rows={rows}
                    members={members}
                    activities={activities}
                    me={me}
                    online={online}
                    name={clientName}
                    go={go}
                    open={openDetail}
                    drill={drill}
                    due={due}
                    balance={outstanding}
                    showClient={setClient}
                    tour={tour}
                    meetings={data.meetings || []}
                    meeting={(id) => {
                      focusMeeting(id);
                      go(9);
                    }}
                    myTasks={(scope) => (
                      <MyTasks
                        {...scope}
                        actions={taskProps}
                        control={layout}
                        all={() => go(8)}
                        create={async (title) =>
                          save({
                            kind: 'task',
                            clientId: '',
                            owner: me.email,
                            data: {
                              title,
                              due: day(),
                              priority: 'عادية',
                              status: 'مفتوحة',
                              notes: '',
                              projectId: '',
                            },
                          })
                        }
                        more={(title, onSaved) => setEdit({ kind: 'task', data: { title }, onSaved })}
                      />
                    )}
                  />
                )}
                {page === 8 && (
                  <>
                    {toolbar(
                      <>
                        <Pick
                          label="حالة المهمة"
                          value={filter}
                          onChange={setFilter}
                          options={[
                            { value: '', label: 'كل المهام والمتابعات' },
                            'بدون عميل',
                            ...taskStages,
                            'متأخرة',
                            'اليوم',
                            'عاجلة',
                          ]}
                        />
                        <button
                          className="secondary"
                          aria-pressed={ownerFilter === me.email}
                          onClick={() => setOwnerFilter(ownerFilter === me.email ? '' : me.email)}
                        >
                          مهامي
                        </button>
                      </>,
                    )}
                    <TasksView
                      control={layout}
                      key={filter + ':' + ownerFilter}
                      {...taskProps}
                      stage={taskStages.find((s) => s === filter)}
                      list={tasks
                        .filter(matching)
                        .filter(
                          (r) =>
                            !filter ||
                            (filter === 'بدون عميل' && !r.clientId) ||
                            r.data.status === filter ||
                            (r.data.status !== 'مكتملة' &&
                              ((filter === 'متأخرة' && overdue(r, today)) ||
                                (filter === 'اليوم' && r.data.due === today) ||
                                (filter === 'عاجلة' && r.data.priority === 'عاجلة'))),
                        )}
                    />
                  </>
                )}
                {page === 7 && ['admin', 'finance'].includes(me.role) && (
                  <Finance request={store.financeRequest} rows={rows} onDocument={setPreview} />
                )}
                {page === 1 && (
                  <>
                    {toolbar(
                      <Pick
                        value={filter}
                        onChange={setFilter}
                        label="حالة العميل"
                        options={[{ value: '', label: 'كل الحالات' }, 'نشط', 'محتمل', 'مؤرشف']}
                      />,
                    )}
                    <div className="panel">
                      {clients.filter(matching).filter((r) => !filter || r.data.status === filter)
                        .length ? (
                        <Table className="records">
                          <TableHeader>
                            <TableRow>
                              <TableHead>العميل</TableHead>
                              <TableHead>جهة التواصل</TableHead>
                              <TableHead>المسؤول</TableHead>
                              {showCommercial && <TableHead>الفرص</TableHead>}
                              <TableHead>الحالة</TableHead>
                              <TableHead />
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {clients
                              .filter(matching)
                              .filter((r) => !filter || r.data.status === filter)
                              .map((r) => (
                                <TableRow key={r.id}>
                                  <TableCell data-label="العميل">
                                    <button className="client-cell" onClick={() => setClient(r.id)}>
                                      <span className="avatar">{r.data.name.slice(0, 2)}</span>
                                      <span>
                                        <b>{r.data.name}</b>
                                        <small>{r.data.industry || 'بدون تصنيف'}</small>
                                      </span>
                                    </button>
                                  </TableCell>
                                  <TableCell data-label="جهة التواصل">
                                    {r.data.contact || '—'}
                                    <small className="cell-sub" dir="ltr">
                                      {r.data.phone}
                                    </small>
                                  </TableCell>
                                  <TableCell data-label="المسؤول">{ownerName(r.owner)}</TableCell>
                                  {showCommercial && (
                                    <TableCell data-label="الفرص">
                                      {nums(deals.filter((d) => d.clientId === r.id).length)}
                                    </TableCell>
                                  )}
                                  <TableCell data-label="الحالة">
                                    <Badge text={r.data.status} />
                                  </TableCell>
                                  <TableCell className="record-action">
                                    <button
                                      aria-label={'فتح ' + r.data.name}
                                      className="icon-button"
                                      onClick={() => setClient(r.id)}
                                    >
                                      <ArrowUpLeft size={18} />
                                    </button>
                                  </TableCell>
                                </TableRow>
                              ))}
                          </TableBody>
                        </Table>
                      ) : (
                        <EmptyState
                          title={
                            allowed('client') ? 'ابدأ بعلاقة جديدة' : 'مفيش عملاء مرتبطين بحسابك حاليًا'
                          }
                          text={
                            allowed('client')
                              ? 'أضف بيانات العميل مرة واحدة واستخدمها في كل فرصة ومستند.'
                              : 'هنا هتلاقي العملاء المرتبطين بالشغل المسند ليك.'
                          }
                          action={
                            allowed('client') && (
                              <button className="primary" onClick={() => add('client')}>
                                إضافة عميل
                              </button>
                            )
                          }
                        />
                      )}
                    </div>
                  </>
                )}
                {page === 2 && (
                  <>
                    {toolbar(
                      <>
                        <Pick
                          label="مرحلة الفرصة"
                          value={filter}
                          onChange={setFilter}
                          options={[{ value: '', label: 'كل المراحل' }, ...stages]}
                        />
                      </>,
                      <div className="view-switch">
                        <button
                          className={view === 'board' ? 'active' : ''}
                          onClick={() => setView('board')}
                        >
                          لوحة
                        </button>
                        <button
                          className={view === 'table' ? 'active' : ''}
                          onClick={() => setView('table')}
                        >
                          جدول
                        </button>
                      </div>,
                    )}
                    {view === 'board' ? (
                      <Pipeline
                        deals={deals.filter(matching)}
                        filter={filter}
                        busy={busy}
                        canMove={canMove}
                        create={allowed('deal') ? (stage) => add('deal', '', { stage }) : undefined}
                        onMove={moveDeal}
                        clientName={clientName}
                        ownerName={ownerName}
                        setClient={setClient}
                        openDetail={openDetail}
                        grouped={grouped}
                      />
                    ) : (
                      <div className="panel">
                        <Table className="records">
                          <TableHeader>
                            <TableRow>
                              <TableHead>الفرصة</TableHead>
                              <TableHead>العميل</TableHead>
                              <TableHead>القيمة</TableHead>
                              <TableHead>المرحلة</TableHead>
                              <TableHead>المتابعة</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {deals
                              .filter(matching)
                              .filter((r) => !filter || r.data.stage === filter)
                              .map((r) => (
                                <TableRow key={r.id}>
                                  <TableCell data-label="الفرصة">
                                    <button className="cell-title" onClick={() => openDetail(r)}>
                                      {r.data.title}
                                    </button>
                                  </TableCell>
                                  <TableCell data-label="العميل">{clientName(r.clientId)}</TableCell>
                                  <TableCell data-label="القيمة">
                                    {money(r.data.value, r.data.currency)}
                                  </TableCell>
                                  <TableCell data-label="المرحلة">
                                    <Badge text={r.data.stage} />
                                  </TableCell>
                                  <TableCell data-label="المتابعة">
                                    {r.data.nextAction || '—'}
                                    <small className="cell-sub">{r.data.due}</small>
                                  </TableCell>
                                </TableRow>
                              ))}
                          </TableBody>
                        </Table>
                        {!deals.filter(matching).filter((r) => !filter || r.data.stage === filter)
                          .length && (
                          <EmptyState
                            title="لا توجد فرص مطابقة"
                            text="جرّب تغيير البحث أو إضافة فرصة."
                          />
                        )}
                      </div>
                    )}
                    {view === 'board' && (
                      <p className="section-note">
                        اسحب الكارت بين المراحل، أو استخدم قائمة النقل. الخسارة تتطلب سببًا قبل الحفظ.
                        المبالغ بعملاتها الأصلية.
                      </p>
                    )}
                  </>
                )}
                {page === 3 && (
                  <>
                    {toolbar(
                      <Pick
                        value={filter}
                        onChange={setFilter}
                        label="حالة المشروع"
                        options={[
                          { value: '', label: 'كل الحالات' },
                          'لم يبدأ',
                          'قيد التنفيذ',
                          'بانتظار العميل',
                          'مكتمل',
                        ]}
                      />,
                    )}
                    <div className="project-grid">
                      {projects
                        .filter(matching)
                        .filter((r) => !filter || r.data.status === filter)
                        .map((r) => {
                          const ts = tasks.filter((t) => t.data.projectId === r.id),
                            complete = ts.filter((t) => t.data.status === 'مكتملة').length;
                          return (
                            <section className="panel project-card" key={r.id}>
                              <div className="line-title">
                                <FolderKanban size={22} />
                                <Badge text={r.data.status} />
                              </div>
                              <h2>
                                <button onClick={() => openDetail(r)}>{r.data.title}</button>
                              </h2>
                              <button className="muted" onClick={() => setClient(r.clientId)}>
                                {clientName(r.clientId)}
                              </button>
                              <p>{r.data.notes || 'أضف نطاق العمل والتسليمات.'}</p>
                              <div className="line-title">
                                <small>التسليمات المكتملة</small>
                                <small>
                                  {nums(complete)} / {nums(ts.length)}
                                </small>
                              </div>
                              <Progress value={ts.length ? (complete / ts.length) * 100 : 0} />
                              <div className="line-title">
                                <small>{r.data.due || 'بدون موعد تسليم'}</small>
                                <span className="mini-avatar" title={ownerName(r.owner)}>
                                  {ownerName(r.owner).slice(0, 1)}
                                </span>
                              </div>
                              {allowed('task') && (
                                <button
                                  className="text-button"
                                  onClick={() => add('task', r.clientId, { projectId: r.id })}
                                >
                                  <Plus size={15} /> إضافة مهمة تسليم
                                </button>
                              )}
                            </section>
                          );
                        })}
                    </div>
                    {!projects.filter(matching).filter((r) => !filter || r.data.status === filter)
                      .length && (
                      <div className="panel">
                        <EmptyState
                          title="مساحة للأفكار التي تتحقق"
                          text="أنشئ مشروعًا للعميل، ثم أضف مهام التسليم لتتابع تقدمه."
                        />
                      </div>
                    )}
                  </>
                )}
                {page === 4 && (
                  <>
                    <Sections
                      label="أقسام المستندات"
                      items={['المستندات', 'التحصيل']}
                      value={section}
                      onChange={(i) => {
                        switchTo(i);
                        setFilter('');
                        setOwnerFilter('');
                        setQ('');
                        revealFilters(false);
                      }}
                    />
                    {section === 0 ? (
                      <>
                        {' '}
                        {toolbar(
                          <Pick
                            label="نوع المستند"
                            value={filter}
                            onChange={setFilter}
                            options={[
                              { value: '', label: 'كل المستندات' },
                              ...Object.entries(docKinds).map(([value, label]) => ({ value, label })),
                            ]}
                          />,
                        )}
                        <div className="panel">
                          {docList(
                            docs.filter(matching).filter((r) => !filter || r.data.docKind === filter),
                          )}
                        </div>
                      </>
                    ) : (
                      <>
                        {toolbar()}
                        <div className="section-heading">
                          <h2>التحصيل</h2>
                          {allowed('payment') && (
                            <button className="secondary" onClick={() => add('payment')}>
                              <Plus size={16} /> تسجيل دفعة
                            </button>
                          )}
                        </div>
                        <div className="panel">
                          <Table className="records">
                            <TableHeader>
                              <TableRow>
                                <TableHead>الفاتورة</TableHead>
                                <TableHead>العميل</TableHead>
                                <TableHead>المتبقي</TableHead>
                                <TableHead>الاستحقاق</TableHead>
                                <TableHead>الحالة</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {invoices.filter(matching).map((r) => (
                                <TableRow key={r.id}>
                                  <TableCell data-label="الفاتورة">
                                    <button onClick={() => setPreview(r)}>{r.data.number}</button>
                                  </TableCell>
                                  <TableCell data-label="العميل">{clientName(r.clientId)}</TableCell>
                                  <TableCell data-label="المتبقي">
                                    {money(outstanding(r), r.data.currency)}
                                  </TableCell>
                                  <TableCell data-label="الاستحقاق">{r.data.due || '—'}</TableCell>
                                  <TableCell data-label="الحالة">
                                    <Badge
                                      text={
                                        outstanding(r) === 0
                                          ? 'مسددة'
                                          : r.data.due && r.data.due < today
                                            ? 'متأخرة'
                                            : 'بانتظار السداد'
                                      }
                                    />
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                          {!invoices.length && (
                            <p className="padded muted">
                              الفواتير الصادرة تظهر هنا مع المبالغ المتبقية.
                            </p>
                          )}
                        </div>
                      </>
                    )}
                  </>
                )}
                {page === 5 && (
                  <>
                    <Sections
                      label="أقسام الفريق"
                      items={['الأعضاء', 'المنافسة', 'التقارير']}
                      value={section}
                      onChange={switchTo}
                    />
                    {section === 0 && (
                      <div className="panel">
                        <div className="panel-title">
                          <h2>الفريق ومسؤولياته</h2>
                          <span className="chip">{nums(members.length)} أعضاء</span>
                        </div>
                        <Table className="records">
                          <TableHeader>
                            <TableRow>
                              <TableHead>العضو</TableHead>
                              <TableHead>الدور</TableHead>
                              {showCommercial && <TableHead>الفرص المفتوحة</TableHead>}
                              <TableHead>المتابعات</TableHead>
                              <TableHead>الحساب</TableHead>
                              <TableHead>الاتصال</TableHead>
                              <TableHead />
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {members.map((m) => (
                              <TableRow key={m.email}>
                                <TableCell data-label="العضو">
                                  <b>{m.name}</b>
                                  <small className="cell-sub">{m.email}</small>
                                </TableCell>
                                <TableCell data-label="الدور">{roles[m.role]}</TableCell>
                                {showCommercial && (
                                  <TableCell data-label="الفرص المفتوحة">
                                    {nums(openDeals.filter((r) => r.owner === m.email).length)}
                                  </TableCell>
                                )}
                                <TableCell data-label="المتابعات">
                                  {nums(pendingTasks.filter((r) => r.owner === m.email).length)}
                                </TableCell>
                                <TableCell data-label="الحساب">
                                  <Badge text={m.active ? 'نشط' : 'موقوف'} />
                                </TableCell>
                                <TableCell data-label="الاتصال">
                                  <Status member={m} online={online} />
                                </TableCell>
                                <TableCell className="record-action">
                                  {!tour &&
                                    me.role === 'admin' &&
                                    !!m.active &&
                                    m.email !== me.email && (
                                      <button
                                        className="text-button"
                                        disabled={!!sending}
                                        aria-label={'إعادة إرسال الدعوة إلى ' + m.name}
                                        onClick={() => {
                                          if (
                                            window.confirm(
                                              'إعادة إرسال دعوة الدخول إلى ' + m.email + '؟',
                                            )
                                          )
                                            void invite(m.email);
                                        }}
                                      >
                                        <Mail size={15} />
                                        {sending === m.email ? 'جارٍ الإرسال…' : 'إعادة الدعوة'}
                                      </button>
                                    )}
                                  {!tour && me.role === 'admin' && (
                                    <button
                                      className="icon-button"
                                      aria-label={'تعديل ' + m.name}
                                      onClick={() => setEdit({ kind: 'member', row: m })}
                                    >
                                      <Pencil size={16} />
                                    </button>
                                  )}
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    )}
                    {section === 1 && league}
                    {section === 2 && (
                      <>
                        <div className="metrics">
                          {[
                            [
                              'مكتسبة هذا الشهر',
                              grouped(
                                deals.filter(
                                  (r) =>
                                    r.data.stage === 'مكتسبة' &&
                                    r.data.closedAt?.slice(0, 7) === today.slice(0, 7),
                                ),
                                (r) => r.data.value,
                                (r) => r.data.currency,
                              ),
                            ],
                            [
                              'نسبة الفوز بالفرص المغلقة',
                              closedCount ? nums(Math.round((wonCount * 100) / closedCount)) + '٪' : '—',
                              closedCount
                                ? nums(wonCount) + ' من ' + nums(closedCount) + ' مغلقة'
                                : 'لا توجد فرص مغلقة',
                            ],
                            [
                              'مشروعات جارية',
                              nums(projects.filter((r) => r.data.status !== 'مكتمل').length),
                            ],
                            ['حسابات مفعّلة', nums(members.filter((m) => m.active).length)],
                          ]
                            .slice(showCommercial ? 0 : 2)
                            .map(([t, v, context]) => (
                              <div className="metric" key={t}>
                                <span>{t}</span>
                                <strong className="money-metric">{v}</strong>
                                {context && <small>{context}</small>}
                              </div>
                            ))}
                        </div>
                        <p className="section-note">
                          المؤشرات محسوبة من السجلات المتاحة لصلاحياتك.
                          {showCommercial &&
                            ' معدل الكسب = المكتسبة ÷ جميع الفرص المغلقة، عبر كل الفترات.'}
                        </p>
                      </>
                    )}
                  </>
                )}
                {page === 6 && me.role === 'admin' && (
                  <>
                    <Sections
                      label="أقسام الإعدادات"
                      items={[
                        'الخدمات',
                        'هوية المستندات',
                        ...(!tour ? ['النسخ والبيانات'] : []),
                        ...(canRemove ? ['سلة المحذوفات'] : []),
                      ]}
                      value={section}
                      onChange={switchTo}
                    />
                    {section === 0 && (
                      <section className="panel">
                        <div className="panel-title">
                          <h2>مكتبة خدمات كيرا</h2>
                          <span className="chip">للإضافة السريعة للمستندات</span>
                        </div>
                        {rows.filter((r) => r.kind === 'service').length ? (
                          <Table className="records">
                            <TableHeader>
                              <TableRow>
                                <TableHead>الخدمة</TableHead>
                                <TableHead>السعر</TableHead>
                                <TableHead>التفاصيل</TableHead>
                                <TableHead />
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {rows
                                .filter((r) => r.kind === 'service')
                                .map((r) => (
                                  <TableRow key={r.id}>
                                    <TableCell data-label="الخدمة">{r.data.name}</TableCell>
                                    <TableCell data-label="السعر">
                                      {money(r.data.price, r.data.currency)}
                                    </TableCell>
                                    <TableCell data-label="التفاصيل">{r.data.details}</TableCell>
                                    <TableCell className="record-action">
                                      <button
                                        className="text-button"
                                        onClick={() => setEdit({ kind: 'service', row: r })}
                                      >
                                        تعديل
                                      </button>
                                    </TableCell>
                                  </TableRow>
                                ))}
                            </TableBody>
                          </Table>
                        ) : (
                          <EmptyState
                            title="خدماتك جاهزة لإعادة الاستخدام"
                            text="أضف باقات كيرا وأسعارها لتختارها أثناء إعداد المستند."
                          />
                        )}
                      </section>
                    )}
                    {section === 1 && (
                      <section className="panel">
                        <div className="panel-title">
                          <h2>هوية المستندات</h2>
                          <button
                            className="text-button"
                            onClick={() => setEdit({ kind: 'settings', row: studio })}
                          >
                            <Pencil size={15} /> تعديل
                          </button>
                        </div>
                        <div className="padded">
                          <h3>{studio?.data.name || 'Kira Studio'}</h3>
                          <p className="muted">
                            {studio?.data.email || 'أكمل بيانات الاستوديو قبل إصدار أول مستند.'}
                          </p>
                          <p className="muted">{studio?.data.address}</p>
                          <img src={asset('kira-logo.webp')} className="settings-logo" alt="Kira" />
                        </div>
                      </section>
                    )}
                    {canRemove && section === (tour ? 2 : 3) && <RecycleBin act={act} />}
                    {!tour && section === 2 && (
                      <div className="settings-grid">
                        <Copies data={data} act={act} />
                        {!tour && (
                          <section className="panel">
                            <div className="panel-title">
                              <h2>نقل البيانات ونسخة احتياطية</h2>
                              <Download size={18} />
                            </div>
                            <div className="padded">
                              <p className="muted">
                                نزّل نسخة من السجلات المتاحة لك، أو استورد نسخة JSON من Glitch CRM
                                القديم. الاستيراد يضيف البيانات ولا يمسح الموجود.
                              </p>
                              <div className="inline-actions">
                                <button
                                  className="secondary"
                                  onClick={() => {
                                    const blob = new Blob(
                                      [
                                        JSON.stringify(
                                          {
                                            schema: 'kira-export-v1',
                                            exportedAt: new Date().toISOString(),
                                            ...data,
                                          },
                                          null,
                                          2,
                                        ),
                                      ],
                                      { type: 'application/json' },
                                    );
                                    const a = document.createElement('a');
                                    a.href = URL.createObjectURL(blob);
                                    a.download = 'kira-backup-' + today + '.json';
                                    a.click();
                                    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
                                  }}
                                >
                                  <Download size={16} /> تصدير نسخة
                                </button>
                                <label className="secondary import-label">
                                  <Upload size={16} />
                                  {busy ? 'جارٍ الاستيراد…' : 'استيراد Glitch'}
                                  <input
                                    type="file"
                                    accept=".json"
                                    disabled={busy}
                                    onChange={async (e) => {
                                      const f = e.target.files?.[0];
                                      e.target.value = '';
                                      if (!f) return;
                                      setBusy(true);
                                      try {
                                        const result = await importLegacy(
                                          JSON.parse(await f.text()),
                                          rows,
                                          me,
                                          mutate,
                                        );
                                        toast.success(`تم استيراد ${result} سجل`);
                                        await load(true);
                                      } catch (e: any) {
                                        toast.error(e.message);
                                        await load(true);
                                      } finally {
                                        setBusy(false);
                                      }
                                    }}
                                  />
                                </label>
                              </div>
                              <p className="form-hint">
                                الاستيراد يشمل العملاء والفرص. التواريخ القديمة غير الكاملة تحتاج مراجعة،
                                والمسؤول الافتراضي هو المستورد.
                              </p>
                            </div>
                          </section>
                        )}
                      </div>
                    )}
                  </>
                )}
              </>
            )
          )}
        </main>
      </div>
      {me && (
        <>
          {finder && (
            <Finder
              close={() => find(false)}
              rows={rows}
              name={clientName}
              allow={(k) => k === 'task' || allowed(k)}
              add={add}
              open={openDetail}
            />
          )}
          <Sheet open={!!selected} onOpenChange={(v) => !v && setClient(null)}>
            <SheetContent side="left" className="client-sheet" dir="rtl">
              <SheetHeader className="sr-only">
                <SheetTitle>{selected?.data.name}</SheetTitle>
                <SheetDescription>ملف العميل</SheetDescription>
              </SheetHeader>
              {selected && (
                <>
                  <div className="client-overview">
                    <span className="avatar large">{selected.data.name.slice(0, 2)}</span>
                    <div>
                      <h2>{selected.data.name}</h2>
                      <p className="muted">
                        {selected.data.industry || 'بدون تصنيف'} · {ownerName(selected.owner)}
                      </p>
                    </div>
                    <Badge text={selected.data.status} />
                  </div>
                  <div className="contact-grid">
                    {selected.data.contact && (
                      <span>
                        <Users size={15} />
                        {selected.data.contact}
                      </span>
                    )}
                    {selected.data.phone && (
                      <a href={'tel:' + selected.data.phone}>
                        <Phone size={15} />
                        <bdi>{selected.data.phone}</bdi>
                      </a>
                    )}
                    {selected.data.email && (
                      <a href={'mailto:' + selected.data.email}>
                        <Mail size={15} />
                        {selected.data.email}
                      </a>
                    )}
                  </div>
                  <div className="inline-actions sheet-actions">
                    {allowed('note') && (
                      <button className="primary" onClick={() => add('note', selected.id)}>
                        <Plus size={16} /> تسجيل تواصل
                      </button>
                    )}
                    {allowed('task') && (
                      <button className="secondary" onClick={() => add('task', selected.id)}>
                        متابعة
                      </button>
                    )}
                    {allowed('document') && (
                      <button className="secondary" onClick={() => add('document', selected.id)}>
                        مستند جديد
                      </button>
                    )}
                    {canEdit(selected) && (
                      <button
                        className="icon-button"
                        aria-label="تعديل العميل"
                        onClick={() => setEdit({ kind: 'client', row: selected })}
                      >
                        <Pencil size={16} />
                      </button>
                    )}
                    <Remove row={selected} icon />
                  </div>
                  <Tabs defaultValue="overview" dir="rtl" className="client-tabs">
                    <TabsList variant="line">
                      <TabsTrigger value="overview">النشاط</TabsTrigger>
                      {showCommercial && <TabsTrigger value="deals">الفرص</TabsTrigger>}
                      <TabsTrigger value="tasks">المهام</TabsTrigger>
                      {showCommercial && <TabsTrigger value="documents">المستندات</TabsTrigger>}
                      <TabsTrigger value="projects">المشروعات</TabsTrigger>
                      {me.role === 'admin' && <TabsTrigger value="portal">بوابة العميل</TabsTrigger>}
                    </TabsList>
                    <TabsContent value="overview">
                      {selected.data.notes && <p className="client-notes">{selected.data.notes}</p>}
                      {rows
                        .filter((r) => r.kind === 'note' && r.clientId === selected.id)
                        .map((r) => (
                          <div className="note-card" key={r.id}>
                            <div className="line-title">
                              <b>{r.data.title}</b>
                              <Badge text={r.data.channel} />
                              <Remove row={r} icon />
                            </div>
                            <p>{r.data.body}</p>
                            <small>
                              {ownerName(r.owner)} · {new Date(r.updatedAt).toLocaleDateString('ar-EG')}
                            </small>
                          </div>
                        ))}
                      <div className="timeline">
                        {activities
                          .filter((a) => a.clientId === selected.id)
                          .map((a) => (
                            <div key={a.id}>
                              <span className="timeline-dot" />
                              <b>{a.message}</b>
                              <small>
                                {a.actor} · {new Date(a.createdAt).toLocaleString('ar-EG')}
                              </small>
                            </div>
                          ))}
                      </div>
                    </TabsContent>
                    {showCommercial && (
                      <TabsContent value="deals">
                        <div className="inline-actions">
                          {allowed('deal') && (
                            <button className="secondary" onClick={() => add('deal', selected.id)}>
                              إضافة فرصة
                            </button>
                          )}
                        </div>
                        {deals
                          .filter((r) => r.clientId === selected.id)
                          .map((r) => (
                            <div className="related-card" key={r.id}>
                              <button onClick={() => openDetail(r)}>
                                <h3>{r.data.title}</h3>
                                <span>{money(r.data.value, r.data.currency)}</span>
                              </button>
                              <Badge text={r.data.stage} />
                              {r.data.stage === 'مكتسبة' && allowed('project') && (
                                <button
                                  className="text-button"
                                  onClick={() =>
                                    add('project', selected.id, {
                                      title: r.data.title,
                                      notes: '',
                                      dealId: r.id,
                                    })
                                  }
                                >
                                  بدء مشروع
                                </button>
                              )}
                              {allowed('document') && (
                                <button
                                  className="text-button"
                                  onClick={() =>
                                    add('document', selected.id, {
                                      title: 'عرض سعر · ' + r.data.title,
                                      dealId: r.id,
                                      currency: r.data.currency,
                                      items: [
                                        {
                                          name: r.data.title,
                                          details: '',
                                          qty: 1,
                                          price: r.data.value,
                                        },
                                      ],
                                    })
                                  }
                                >
                                  عرض سعر
                                </button>
                              )}
                            </div>
                          ))}
                      </TabsContent>
                    )}
                    {me.role === 'admin' && (
                      <TabsContent value="portal">
                        <Publish
                          key={selected.id}
                          client={selected}
                          rows={rows}
                          tour={tour}
                          act={act}
                          share={data.shares?.find((s) => s.client === selected.id)}
                        />
                      </TabsContent>
                    )}
                    <TabsContent value="tasks">
                      {taskList(tasks.filter((r) => r.clientId === selected.id))}
                    </TabsContent>
                    {showCommercial && (
                      <TabsContent value="documents">
                        {docList(docs.filter((r) => r.clientId === selected.id))}
                      </TabsContent>
                    )}
                    <TabsContent value="projects">
                      {projects
                        .filter((r) => r.clientId === selected.id)
                        .map((r) => (
                          <div className="related-card" key={r.id}>
                            <button onClick={() => openDetail(r)}>{r.data.title}</button>
                            <Badge text={r.data.status} />
                          </div>
                        ))}
                    </TabsContent>
                  </Tabs>
                </>
              )}
            </SheetContent>
          </Sheet>
          {detail && (
            <Sheet open onOpenChange={(v) => !v && setDetail(null)}>
              <SheetContent side="left" dir="rtl" className="client-sheet">
                <SheetHeader>
                  <SheetTitle>{detail.title}</SheetTitle>
                  <SheetDescription>اضغط على أي سجل لفتح تفاصيله.</SheetDescription>
                </SheetHeader>
                <div className="padded">
                  {detail.items.some((x) => rows.some((r) => r.id === x.id)) ? (
                    detail.items
                      .map((x) => rows.find((r) => r.id === x.id))
                      .filter((r): r is Row => !!r)
                      .map((r) => (
                        <button
                          className="related-card drill-row"
                          key={r.id}
                          onClick={() => openDetail(r)}
                        >
                          <b>
                            {r.data.name || r.data.title}
                            <small className="cell-sub">
                              {r.kind === 'task' && !r.clientId
                                ? 'مهمة عادية · ' + ownerName(r.owner)
                                : labels[r.kind]}{' '}
                              {r.clientId ? ' · ' + clientName(r.clientId) : ''}{' '}
                              {r.data.due ? ' · ' + r.data.due : ''}
                            </small>
                          </b>
                          <span>
                            {r.kind === 'document'
                              ? money(outstanding(r), r.data.currency)
                              : r.data.stage || r.data.status}
                          </span>
                          <ArrowUpLeft size={16} />
                        </button>
                      ))
                  ) : (
                    <EmptyState title="لا توجد سجلات" text="ستظهر التفاصيل هنا عند إضافة بيانات." />
                  )}
                </div>
              </SheetContent>
            </Sheet>
          )}
          {edit &&
            me &&
            (edit.kind === 'task' ? (
              <TaskEditor
                act={act}
                key={edit.row?.id || 'new'}
                edit={edit}
                me={me}
                rows={rows}
                members={members}
                tour={tour}
                close={() => setEdit(null)}
                save={save}
              />
            ) : (
              <Editor
                key={edit.kind + (edit.row?.id || edit.row?.email || 'new')}
                edit={edit}
                rows={rows}
                members={members}
                me={me}
                onClose={() => setEdit(null)}
                onSave={save}
              />
            ))}
          {preview && rows.some((r) => r.id === preview.id) && (
            <DocumentPreview
              allowInvoice={me.role !== 'sales'}
              demo={tour}
              row={preview}
              client={clients.find((r) => r.id === preview.clientId)}
              studio={studio}
              payments={rows.filter((r) => r.kind === 'payment' && r.data.documentId === preview.id)}
              onClose={() => setPreview(null)}
              onEdit={
                canEdit(preview)
                  ? () => {
                      setEdit({ kind: 'document', row: preview });
                      setPreview(null);
                    }
                  : undefined
              }
              onCopy={
                allowed('document')
                  ? (kind) => {
                      add('document', preview.clientId, {
                        ...preview.data,
                        docKind: kind,
                        title: docKinds[kind],
                        number: '',
                        status: 'مسودة',
                        date: day(),
                        due: '',
                        clientSnapshot: undefined,
                        studioSnapshot: undefined,
                        sourceId: preview.id,
                      });
                      setPreview(null);
                    }
                  : undefined
              }
              onPay={
                outstanding(preview) > 0 &&
                allowed('payment') &&
                preview.data.docKind === 'invoice' &&
                preview.data.status === 'صادر'
                  ? () => {
                      add('payment', preview.clientId, {
                        documentId: preview.id,
                        amount: outstanding(preview),
                      });
                      setPreview(null);
                    }
                  : undefined
              }
            />
          )}
        </>
      )}
    </div>
  );
  return (
    <RemovalProvider
      act={act}
      enabled={canRemove}
      rows={rows}
      closeRecord={(kind) => {
        setEdit(null);
        setDetail(null);
        if (kind === 'client') setClient(null);
        if (kind === 'document') setPreview(null);
      }}
    >
      {workspace}
    </RemovalProvider>
  );
}
