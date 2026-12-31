'use client';
import {MonthlyReport} from './monthly-report';
import {stopSessionPush} from './device-push';
import {TeamSpace,ChatButton,MessageMember} from './team-space';
import { t as trUI, direction as flowDir, locale as uiLocale } from '@/lib/locale';
import studioLogo from './black/studio.png';
import { KiraWing } from './kira-wing';
import { Pipeline } from './pipeline';
import { League } from './league';
import { Controls, Moments, Pace, cue } from './effects';
import { aggregate, sharedScores, memberKey, standings, rulesFor, withCompletion } from '@/lib/race';
import { useState, useEffect, useMemo, useRef } from 'react';
import { invitationNotice, automaticInvite } from '@/lib/invitations';
import { sendInvitation, supabase, glassApi, asset, onlineStore, previewMode, type Store } from '@/lib/supabase';
import { Calendar } from './calendar';
import { Language } from './language';
import {Directory,ProfileButton,Avatar,ProfileReminder} from './profile';
import {Install,WhatsApp} from './install';
import type {Change} from './flow-canvas';
import {WorkflowBoard} from './workflow';
import {Workflow,Smartphone} from 'lucide-react';
import {checkFlow,flowErrors,blockedBy} from '@/lib/workflow';
import {Journey} from './journey';
import {PanelsTopLeft, Sun, Moon} from 'lucide-react';
import {lang, t, useLanguage} from '@/lib/locale';
import { PortalHub, Publish } from './portal';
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
  Settings,
  RefreshCw,
  Phone,
  Mail,
  Download,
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
  ['بوابات العملاء', PanelsTopLeft],
  ['سير العمل', Workflow],
] as const;
const nums = (n: number) => new Intl.NumberFormat(uiLocale()).format(n);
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
        <EmptyTitle>{trUI(title)}</EmptyTitle>
        <EmptyDescription>{trUI(text)}</EmptyDescription>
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
      {trUI(text)}
    </span>
  );
}
export default function Workspace({
  store = onlineStore,
  exitTour,
  userId,
  savedLayout,
  welcomeHidden=false,
}: {
  userId?: string;
  savedLayout?: unknown;
  welcomeHidden?: boolean;
  store?: Store;
  exitTour?: () => void;
}) {
  const { data, load, applyPosition, loading, error, online, synced, live } = useWorkspace(store);
  const syncStatus=error?t('غير متزامن'):live?lang('مزامنة لحظية','Live sync'):lang('مزامنة احتياطية','Backup sync');
  const [mobile, showMenu] = useState(false),
    [collapsed, collapse] = useState(false),
    [finder, find] = useState(false);
  const en = useLanguage();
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
  const glass=display.theme.startsWith('glass'), night=display.theme==='glass-night';
  const [install,showInstall]=useState(false),[flowProject,setProject]=useState('');
  const [building,buildFlow]=useState(previewMode&&(document.documentElement.hasAttribute('data-builder')||new URLSearchParams(location.search).get('view')==='builder'));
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
  useEffect(()=>{
    if(!glass||!matchMedia('(pointer:fine) and (prefers-reduced-motion:no-preference)').matches)return;
    let current:HTMLElement|null=null,frame=0,last=0;
    function glow(e:PointerEvent){
      if(e.buttons||document.documentElement.dataset.kiraCalm==='yes')return;
      if((e.target as HTMLElement)?.closest?.('.kc-surface,.kg-stack,.kg-list'))return;
      const pane=(e.target as HTMLElement)?.closest?.<HTMLElement>('.kg-board,.kg-lower>section,.kx-stat,.kx-box,.panel,.kanban-column,.k-column,.op-calendar,.metric,.kg-modal')??null;
      if(current===pane&&e.timeStamp-last<48)return;
      last=e.timeStamp;
      cancelAnimationFrame(frame);
      if(current!==pane){current?.style.removeProperty('--light');current=pane}
      if(!pane)return;
      frame=requestAnimationFrame(()=>{
        const area=pane.getBoundingClientRect();
        if(area.height>innerHeight*1.25)return;
        pane.style.setProperty('--light','radial-gradient(380px circle at '+(e.clientX-area.left)+'px '+(e.clientY-area.top)+'px,#ffffff1a,transparent)');
      });
    }
    window.addEventListener('pointermove',glow,{passive:true});
    return ()=>{window.removeEventListener('pointermove',glow);cancelAnimationFrame(frame);current?.style.removeProperty('--light')};
  },[glass]);
  const canRemove = me?.role === 'admin' && (tour || !!data.binEnabled);
  const clockTask = tasks.find((r) => r.started);
  useEffect(()=>{
    const current=document.querySelector<HTMLElement>('.kg-links button[aria-current]');
    if(!current)return;
    const nav=current.parentElement!;
    const center=()=>{
      const a=current.getBoundingClientRect(),b=nav.getBoundingClientRect();
      if(nav.scrollWidth>nav.clientWidth)nav.scrollLeft+=a.left-b.left+(a.width-b.width)/2;
    };
    center();window.addEventListener('resize',center);
    return ()=>window.removeEventListener('resize',center);
  },[page,glass,en,me?.role,wide]);
  const act: Act = async (action, p = {}) => {
    if(action==='trash'&&p.kind==='task'&&tasks.some(r=>r.data.flowAfter?.includes(p.id)))throw Error(lang(...flowErrors.child));
    if(action==='start'){
      const r=tasks.find(row=>row.id===p.id);
      if(r&&blockedBy(r,tasks).length) throw Error(lang(...flowErrors.blocked));
    }
    const res = tour ? await (store as any).demoOp(action, p) : await operation(action, p);
    if (action === 'trash' && p.kind === 'task') setEdit(null);
    if (!['thread', 'backup', 'bin'].includes(action)) {
      const ok = await load(true);
      if (ok === false && ['trash', 'restore'].includes(action))
        toast.warning(trUI('تم الحفظ. حدّث الصفحة لرؤية التغييرات.'));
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
        {trUI("ترتيب الفريق غير متاح حاليًا. جرّب تحديث البيانات.")}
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
    (![6,10].includes(i) || me.role === 'admin') &&
    (i !== 7 || ['admin', 'finance'].includes(me.role)) &&
    (![2, 4].includes(i) || showCommercial);
  useEffect(()=>{
    if(!glass)return;
    const motion=matchMedia('(prefers-reduced-motion: reduce)');
    function interact(e:MouseEvent){
      if(motion.matches||document.documentElement.dataset.kiraCalm==='yes')return;
      const hit=(e.target as HTMLElement)?.closest<HTMLElement>('.section-nav button,.layout-picker button,.view-switch button,.kc-modes button,.segment button,.kg-people button,.k-switch button,.op-nav button,.kx-buttons button,.kg-arcs button');
      if(!hit||hit.matches('[disabled],[aria-pressed="true"]'))return;
      const root=hit.closest('.work-area');
      requestAnimationFrame(()=>{
        if(!root?.isConnected)return;
        const selector=hit.closest('.kc-modes')?'.kc-canvas,.kg-lanes':
          hit.closest('.layout-picker,.view-switch,.k-switch')?'.k-board,.k-list,.task-month,.owner-groups,.kanban,.records':
          hit.closest('.kg-arcs,.kg-people')?'.kg-list,.kg-arcs':
          ':scope > :is(.panel,.metrics,.insights-grid,.report-totals,.kx-brief,.overview,.league,.unified,.daily-pair,.dash-bottom,.report-grid,.kx-map,.recycle-bin),.league-body';
        const panes=Array.from(root.querySelectorAll<HTMLElement>(selector)).filter(n=>n.offsetWidth&&n.offsetHeight);
        panes.filter(n=>!panes.some(x=>n!==x&&x.contains(n))).slice(0,4).forEach((n,i)=>{
          n.getAnimations().filter(a=>a.id==='kg-swap').forEach(a=>a.cancel());
          n.animate([{opacity:.5,transform:'translateY(3px)'},{opacity:1,transform:'none'}],
             {duration:180,delay:i*15,easing:'cubic-bezier(.18,.76,.19,1)',id:'kg-swap',fill:'backwards'});
        });
      });
    }
    document.addEventListener('click',interact,true);
    return ()=>document.removeEventListener('click',interact,true);
  },[glass]);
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
      !glass && page !== n &&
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
        animation.cancel();
        switchPage();
      };
    } else switchPage();
  }
  useEffect(() => {
    if (previewMode && me?.role==='admin' && new URLSearchParams(location.search).get('view')==='portal') go(10);
    else if (previewMode && me && glass && ['flow','builder',null].includes(new URLSearchParams(location.search).get('view'))) go(11);
    else if (!me || !visible(page)) go(0);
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
      toast.info(trUI('المهمة لم تعد متاحة لحسابك'));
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
    else toast.error(trUI('المهمة مش متاحة للحساب الحالي. اتأكد من البريد اللي دخلت بيه.'));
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
      toast.warning(trUI('في دعوة قيد الإرسال. أعد المحاولة من جدول الفريق.'));
      return;
    }
    sendingRef.current = true;
    setSending(email);
    try {
      const result = await sendInvitation(email);
      const message = (justSaved ? trUI('تم حفظ العضو. ') : '') + trUI(invitationNotice[result]);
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
    if (recipient && sendingRef.current) throw Error(trUI('استنى لحد ما إرسال الدعوة الحالية يخلص.'));
    const old = rows.find((r) => r.id === payload.id);
    if (payload.kind === 'task') {
      payload.data = withCompletion(payload.data, old, day());
      const why=checkFlow({...old,...payload,id:payload.id||''} as Row,tasks);
      if(why)throw Error(lang(flowErrors[why][0],flowErrors[why][1]));
    }
    if (tour && payload.kind === 'task')
      payload.sampleFiles = (old?.fileCount || 0) + added.length - removed.length;
    const saved = await mutate(payload);
    if(page===11 && payload.kind==='project'&&!payload.id&&saved?.id){setProject(saved.id);buildFlow(true)}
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
      if (refreshed === false) toast.warning(trUI('تم الحفظ، لكن القائمة محتاجة تحديث.'));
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
      toast.error(trUI('المهمة اتحفظت. راجع المرفقات اللي ما اتحدّثتش'), {
        description: failed.join('، '),
        duration: 12000,
      });
    if (notified === 'sent') toast.success(trUI('اتسندت المهمة وقبِل خادم البريد الإشعار'));
    else if (notified) toast.warning(trUI('اتسندت المهمة. تابع حالة الإشعار من لوحة المهام.'));
    if (refreshed === false) {
      toast.warning(trUI('تم الحفظ، لكن العرض لم يتحدّث بعد. لا تكرّر العملية.'));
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
      toast.success(trUI(p.clientId ? 'اكتملت المتابعة' : 'اكتملت المهمة') + (tour ? trUI(' في الجولة') : ''), {
        duration: 6500,
        action: {
          label: trUI('تراجع'),
          onClick: () => {
            void save(back).catch((e: Error) => toast.error(trUI(e.message)));
          },
        },
      });
      return;
    }
    if (notified || failed.length) return;
    toast.success(trUI(tour ? 'تم التعديل في الجولة فقط' : 'تم الحفظ في مساحة كيرا'));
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
          toast.error(trUI('طلب التعديل للمدير فقط'));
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
      toast.error(trUI(e.message));
    } finally {
      setBusy(false);
    }
  }
  const changeFlow:Change=async (row,patch)=>{
    if(!canEdit(row)||row.kind!=='task')throw Error(lang('غير مسموح بتعديل المهمة.','Task editing is restricted.'));
    const payload={kind:'task',id:row.id,version:row.version,owner:row.owner,clientId:row.clientId,data:{...row.data,...patch}};
    if(!patch.flowPoint){await save(payload);return}
    const move={id:row.id,version:row.version,...patch.flowPoint};
    try{
      let version:number;
      if(tour)version=await (store as any).demoOp('position',move);
      else{
        if(!glassApi.positionMissing){
          const {data,error}=await supabase!.rpc('kira_position_task',{p:move})
            .retry(false).abortSignal(AbortSignal.timeout(12000));
          if(!error){
            if(data!==row.version+1)throw Error();
            applyPosition(row,patch.flowPoint,data);
            return;
          }
          if(error.code!=='PGRST202')throw error;
          glassApi.positionMissing=true;
        }
        // On the pre-upgrade database keep normal server-side edit checks.
        const saved=await store.saveRecord(payload);
        if(saved?.id!==row.id)throw Error();
        version=row.version+1;
      }
      applyPosition(row,patch.flowPoint,version);
    }catch{
      await load(true);
      throw Error(lang('تعذّر نقل الكارت. راجع الصلاحية وآخر تحديث وحاول تاني.','Could not move this card. Check permissions and the latest changes.'));
    }
  };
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
    else if (r.kind === 'payment') {const doc=docs.find(d=>d.id===r.data.documentId); if(doc)setPreview(doc);else setClient(r.clientId)}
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
            aria-label={trUI("البحث")}
            placeholder={trUI("ابحث باسم العميل أو التفاصيل…")}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <div className="toolbar-main">
          <button
            className="filter-trigger"
            aria-label={trUI("تصفية النتائج")}
            aria-expanded={filtersOpen}
            aria-controls="view-filters"
            onClick={() => revealFilters(!filtersOpen)}
          >
            <SlidersHorizontal size={16} />
            {trUI("تصفية")}{count > 0 && <b>{nums(count)}</b>}
          </button>
          {count > 0 && !filtersOpen && (
            <button
              className="reset-filter"
              aria-label={trUI("مسح الفلاتر")}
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
              label={trUI("تصفية حسب المسؤول")}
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
                {trUI("مسح الفلاتر")} <X size={14} />
              </button>
            )}
            <button
              className="filter-done"
              onClick={() => revealFilters(false)}
              aria-label={trUI("إغلاق الفلاتر")}
              hidden={!filtersOpen}
            >
              <Check size={15} /> {trUI("تم")}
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
            <TableHead>{trUI("المستند")}</TableHead>
            <TableHead>{trUI("العميل")}</TableHead>
            <TableHead>{trUI("القيمة")}</TableHead>
            <TableHead>{trUI("الحالة")}</TableHead>
            <TableHead>{trUI("التاريخ")}</TableHead>
            <TableHead>{trUI("الإجراء")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {list.map((r) => (
            <TableRow key={r.id}>
              <TableCell data-k-field="المستند" data-label={trUI("المستند")}>
                <button className="cell-title" onClick={() => setPreview(r)}>
                  {r.data.title}
                </button>
                <small className="cell-sub" dir="ltr">
                  {r.data.number || trUI('مسودة بدون رقم')}
                </small>
              </TableCell>
              <TableCell data-k-field="العميل" data-label={trUI("العميل")}>
                <button onClick={() => setClient(r.clientId)}>{clientName(r.clientId)}</button>
              </TableCell>
              <TableCell data-k-field="القيمة" data-label={trUI("القيمة")}>{money(totals(r.data).total, r.data.currency)}</TableCell>
              <TableCell data-k-field="الحالة" data-label={trUI("الحالة")}>
                <Badge
                  text={
                    r.data.docKind === 'invoice' && r.data.status === 'صادر' && outstanding(r) === 0
                      ? 'مسددة'
                      : r.data.status
                  }
                />
              </TableCell>
              <TableCell data-k-field="التاريخ" data-label={trUI("التاريخ")}>{r.data.date || '—'}</TableCell>
              <TableCell className="record-action">
                <button className="text-button" onClick={() => setPreview(r)}>
                  {trUI("فتح")} <ArrowUpLeft size={14} />
                </button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    ) : (
      <EmptyState
        title={trUI("مستنداتك تبدأ من هنا")}
        text="أنشئ عرض سعر أو عقدًا أو فاتورة مرتبطة بعميل."
        action={
          allowed('document') && (
            <button className="primary" onClick={() => add('document', client || '')}>
              {trUI("إنشاء مستند")}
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
    await stopSessionPush();
    const { error } = await supabase!.auth.signOut({ scope: 'local' });
    if (error) toast.error(trUI('تعذر تسجيل الخروج. أعد المحاولة.'));
  }
  const logoutButton = (
    <button
      className="quit"
      onClick={logout}
      title={tour ? trUI('إنهاء الجولة') : trUI('تسجيل الخروج')}
      aria-label={tour ? trUI('إنهاء الجولة') : trUI('تسجيل الخروج')}
    >
      <LogOut size={18} />
    </button>
  );
  const menu = me && (
    <>
      <div className="rail-logo">
        <img src={display.theme === 'black' ? studioLogo : asset('kira-logo.webp')} alt="Kira" />
        <small>STUDIO</small>
        <button
          aria-label={collapsed ? trUI('توسيع القائمة') : trUI('طي القائمة')}
          onClick={() => collapse(!collapsed)}
        >
          <PanelRightClose size={18} />
        </button>
      </div>
      <nav>
        {[
          [0, 8, 11, 9, 1, 2, 3, 4],
          [10, 7, 5, 6],
        ].map((group, i) => (
          <div key={i}>
            <p>{i ? trUI('الإدارة') : trUI('مساحة العمل')}</p>
            {group.filter(visible).map((n) => {
              const [title, Icon] = nav[n];
              return (
                <button
                  key={n}
                  aria-current={page === n ? 'page' : undefined}
                  title={trUI(title)}
                  onClick={() => go(n)}
                >
                  <Icon size={19} />
                  <span>{t(title)}</span>
                  {n === 8 && pendingTasks.length > 0 && <small>{pendingTasks.length}</small>}
                </button>
              );
            })}
          </div>
        ))}
      </nav>
      <button className="rail-team" title={trUI("حالة الفريق")} onClick={() => go(5)}>
        <i className={'online-dot ' + (online ? 'here' : '')} />
        <span>
          {online ? (tour ? trUI('محاكاة الحضور') : trUI('متصل الآن')) + ' · ' + online.length : trUI('الحضور غير متاح')}
        </span>
      </button>
      <div className="rail-user">
        <ProfileButton person={me} short/>
        <div>
          <b>{me.name}</b>
          <small>{trUI(roles[me.role])}</small>
        </div>
        {logoutButton}
      </div>
    </>
  );
  const workspace = (
    <div className={'studio ' + (collapsed ? 'compact' : '') + (wide && page === 0 ? ' dash-wide' : '')}>
      <Toaster position={en?"bottom-right":"bottom-left"} richColors />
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
          {glass ? <aside className="kg-dock" aria-label={lang('اختصارات','Shortcuts')}>
            <button title={t('فتح القائمة')} onClick={()=>showMenu(true)}><Menu/></button>
            <button title={t('مهمة جديدة')} onClick={()=>add('task')}><Plus/></button>
            {[9,5,7,10,6].filter(visible).map(n=>{const [title,Icon]=nav[n];return <button key={n} title={t(title)} aria-current={page===n?'page':undefined} onClick={()=>go(n)}><Icon/></button>})}
            <button title={lang('تطبيق الموبايل','Get app')} onClick={()=>showInstall(true)}><Smartphone/></button>
            <button aria-label={t('تحديث البيانات')} title={t('تحديث البيانات')+(tour?'':' · '+syncStatus+' · '+synced)} data-sync={tour?undefined:error?'error':live?'live':'fallback'} onClick={()=>load(true)}><RefreshCw/></button>
            <div/>
            <button title="Kira Glass · Night" aria-pressed={night} onClick={()=>display.setTheme('glass-night')}><Moon/></button>
            <button title="Kira Glass" aria-pressed={!night} onClick={()=>display.setTheme('glass')}><Sun/></button>
          </aside>: <aside className="rail">{menu}</aside>}
          <Sheet open={mobile} onOpenChange={showMenu}>
            <SheetContent className="rail drawer" side={en?'left':'right'} dir={flowDir()}>
              <SheetTitle className="sr-only">{trUI("مساحة العمل")}</SheetTitle>
              <SheetDescription className="sr-only">{trUI("اختار القسم")}</SheetDescription>
              {menu}
            </SheetContent>
          </Sheet>
        </>
      )}
      <div className="desk">
        {glass&&<div className="kg-water" key={page} aria-hidden="true"/>}
        {tour && (
          <div className="tour-bar">
            <span>{lang('معاينة تفاعلية · بيانات تجريبية مؤقتة','Interactive preview · Temporary sample data')}</span>
            <button onClick={exitTour}>
              {trUI("إنهاء الجولة")} <X size={14} />
            </button>
          </div>
        )}
        {me && (
          <header className="desk-top">
            {glass&&<>
             <button className="kg-brand" onClick={()=>go(0)} aria-label="Kira Studio"><img src={asset('kira-logo.webp')} alt="Kira"/><span>workspace</span></button>
             <nav className="kg-links">{[0,1,2,3,11,8,4].filter(visible).map(i=><button key={i} aria-current={page===i?'page':undefined} onClick={()=>go(i)}>{t(nav[i][0])}</button>)}</nav>
            </>}
            <button
              aria-label={trUI("فتح القائمة")}
              className="round mobile-menu"
              onClick={() => showMenu(true)}
            >
              <Menu size={20} />
            </button>
            <button aria-label={trUI("بحث في مساحة العمل")} className="command" onClick={() => find(true)}>
              <Search size={17} />
              <span>{trUI("ابحث في مساحة العمل")}</span>
              <kbd dir="ltr">Ctrl K</kbd>
            </button>
            <div className="spacer" />
            <Language/>
            {!glass&&<>
            <button className="round kx-theme" aria-label={lang('تبديل المظهر','Toggle theme')} onClick={()=>display.setTheme(['carbon','black','ruby','night'].includes(display.theme)?'mist':'carbon')}>{['carbon','black','ruby','night'].includes(display.theme)?<Sun size={17}/>:<Moon size={17}/>}</button>
            {ready && !error && (
              <Pace
                me={board.people.find((p) => p.id === memberKey(me))}
                open={() => go(5, '', '', 1)}
              />
            )}
            <span className="sync-text">
              {error ? trUI('غير متزامن') : tour ? trUI('محاكاة محلية') : syncStatus+' · '+synced}
            </span>
            <button className="round" aria-label={trUI("تحديث البيانات")} onClick={() => load(true)}>
              <RefreshCw size={17} />
            </button>
            </>}
            <Controls>
              <ThemePicker {...display} />
            </Controls>
            <ChatButton/>
            <Inbox tour={tour}
              act={act}
              inbox={data.inbox || []}
              reminders={reminders}
              open={(id) => {
                const r = rows.find((x) => x.id === id);
                if (r) openDetail(r);
                else toast.info(trUI('السجل لم يعد متاحًا'));
              }}
              meeting={(id) => {
                if (data.meetings?.some((m) => m.id === id)) {
                  focusMeeting(id);
                  go(9);
                } else toast.info(trUI('تم إلغاء الاجتماع'));
              }}
            />
            {glass&&<ProfileButton person={me} short size={44}/>}
          </header>
        )}
        <main key={page} className="work-area" data-view={page}>
          {error && (
            <div className="error-banner" role="alert">
              <AlertCircle size={18} />
              <span>
                {!me && error.includes('غير مضاف لفريق كيرا')
                  ? trUI('تسجيل الدخول نجح، لكن البريد مش مضاف للفريق أو عضويته موقوفة. اطلب من المدير إضافة نفس البريد أو تفعيله من «الفريق والتقارير»، وبعدها اضغط «إعادة المحاولة».')
                  : error}
              </span>
              <button className="secondary" onClick={() => load(!!me)}>
                {trUI("إعادة المحاولة")}
              </button>
              {!me && (
                <button className="secondary" onClick={logout}>
                  {trUI("تسجيل الخروج")}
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
                {page!==11&&<div className="heading">
                  <div>
                    <h1>{page === 0 ? lang('أهلًا، ','Welcome, ') + me.name.split(' ')[0] : t(nav[page][0])}</h1>
                    <p>
                      {page === 0
                        ? new Date().toLocaleDateString(uiLocale(), {
                            timeZone: 'Africa/Cairo',
                            weekday: 'long',
                            day: 'numeric',
                            month: 'long',
                            year: 'numeric',
                          })
                        : [
                            '',
                            clients.length + trUI(' عميل في سجلاتك'),
                            openDeals.length + trUI(' فرصة مفتوحة'),
                            projects.filter((r) => r.data.status !== 'مكتمل').length +
                              trUI(' مشروعات غير مكتملة'),
                            trUI('عروض الأسعار والعقود والفواتير والتحصيل'),
                            trUI('حالة الاتصال حسب آخر ٤٥ ثانية من النشاط في تبويب ظاهر'),
                            trUI('هوية الاستوديو والخدمات والنسخ الاحتياطي'),
                            trUI('المصروفات والمرتبات والأصول والمستحقات'),
                            pendingTasks.filter((r) => overdue(r, today)).length +
                              trUI(' متأخرة من ') +
                              pendingTasks.length +
                              trUI(' مهمة غير مكتملة'),
                            trUI('المهام والتسليمات والاجتماعات بتوقيت القاهرة'),
                            trUI('اختيار المشاريع والمستندات اللي يقدر كل عميل يتابعها'),
                          ][page]}
                    </p>
                  </div>
                  {display.theme === 'black' && <KiraWing />}
                  {me &&
                    page !== 7 &&
                    !(page === 5 && section !== 0) &&
                    !(page === 6 && section !== 0) &&
                    !(page === 4 && section === 1) &&
                    page !== 9 && page!==10 &&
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
                        {trUI(headerAction[1])}
                      </button>
                    )}
                </div>}
                {page===0&&<ProfileReminder person={me}/>}
                {clockTask && (
                  <button className="op-running" onClick={() => openDetail(clockTask)}>
                    <Timer size={15} />
                    {trUI("المؤقت يعمل ·")} {clockTask.data.title}
                    <TimeLabel row={clockTask} />
                  </button>
                )}
                {page===11&&<WorkflowBoard rows={rows} members={members} projectId={flowProject} select={setProject}
                  building={building} setBuilding={buildFlow} change={changeFlow} canMove={canEdit}
                  canAdd={allowed('task')} editable={r=>canEdit(r)&&(me.role==='admin'||r.data.status!=='مكتملة')} edit={openDetail} add={add} go={go} canCreate={allowed('project')} tour={tour}/>}
                {page===10 && me.role==='admin'&& <PortalHub clients={clients} rows={rows} act={act} tour={tour} shares={data.shares||[]}/>}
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
                  <Overview start={add}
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
                          label={trUI("حالة المهمة")}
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
                          {trUI("مهامي")}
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
                        label={trUI("حالة العميل")}
                        options={[{ value: '', label: 'كل الحالات' }, 'نشط', 'محتمل', 'مؤرشف']}
                      />,
                    )}
                    <div className="panel">
                      {clients.filter(matching).filter((r) => !filter || r.data.status === filter)
                        .length ? (
                        <Table className="records">
                          <TableHeader>
                            <TableRow>
                              <TableHead>{trUI("العميل")}</TableHead>
                              <TableHead>{trUI("جهة التواصل")}</TableHead>
                              <TableHead>{trUI("المسؤول")}</TableHead>
                              {showCommercial && <TableHead>{trUI("الفرص")}</TableHead>}
                              <TableHead>{trUI("الحالة")}</TableHead>
                              <TableHead />
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {clients
                              .filter(matching)
                              .filter((r) => !filter || r.data.status === filter)
                              .map((r) => (
                                <TableRow key={r.id}>
                                  <TableCell data-k-field="العميل" data-label={trUI("العميل")}>
                                    <button className="client-cell" onClick={() => setClient(r.id)}>
                                      <span className="avatar">{r.data.name.slice(0, 2)}</span>
                                      <span>
                                        <b>{r.data.name}</b>
                                        <small>{r.data.industry || trUI('بدون تصنيف')}</small>
                                      </span>
                                    </button>
                                  </TableCell>
                                  <TableCell data-k-field="جهة التواصل" data-label={trUI("جهة التواصل")}>
                                    {r.data.contact || '—'}
                                    <small className="cell-sub" dir="ltr">
                                      {r.data.phone}
                                    </small>
                                  </TableCell>
                                  <TableCell data-k-field="المسؤول" data-label={trUI("المسؤول")}>{ownerName(r.owner)}</TableCell>
                                  {showCommercial && (
                                    <TableCell data-k-field="الفرص" data-label={trUI("الفرص")}>
                                      {nums(deals.filter((d) => d.clientId === r.id).length)}
                                    </TableCell>
                                  )}
                                  <TableCell data-k-field="الحالة" data-label={trUI("الحالة")}>
                                    <Badge text={r.data.status} />
                                  </TableCell>
                                  <TableCell className="record-action">
                                    <button
                                      aria-label={trUI('فتح ') + r.data.name}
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
                            allowed('client') ? trUI('ابدأ بعلاقة جديدة') : trUI('مفيش عملاء مرتبطين بحسابك حاليًا')
                          }
                          text={
                            allowed('client')
                              ? 'أضف بيانات العميل مرة واحدة واستخدمها في كل فرصة ومستند.'
                              : 'هنا هتلاقي العملاء المرتبطين بالشغل المسند ليك.'
                          }
                          action={
                            allowed('client') && (
                              <button className="primary" onClick={() => add('client')}>
                                {trUI("إضافة عميل")}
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
                          label={trUI("مرحلة الفرصة")}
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
                          {trUI("لوحة")}
                        </button>
                        <button
                          className={view === 'table' ? 'active' : ''}
                          onClick={() => setView('table')}
                        >
                          {trUI("جدول")}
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
                              <TableHead>{trUI("الفرصة")}</TableHead>
                              <TableHead>{trUI("العميل")}</TableHead>
                              <TableHead>{trUI("القيمة")}</TableHead>
                              <TableHead>{trUI("المرحلة")}</TableHead>
                              <TableHead>{trUI("المتابعة")}</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {deals
                              .filter(matching)
                              .filter((r) => !filter || r.data.stage === filter)
                              .map((r) => (
                                <TableRow key={r.id}>
                                  <TableCell data-k-field="الفرصة" data-label={trUI("الفرصة")}>
                                    <button className="cell-title" onClick={() => openDetail(r)}>
                                      {r.data.title}
                                    </button>
                                  </TableCell>
                                  <TableCell data-k-field="العميل" data-label={trUI("العميل")}>{clientName(r.clientId)}</TableCell>
                                  <TableCell data-k-field="القيمة" data-label={trUI("القيمة")}>
                                    {money(r.data.value, r.data.currency)}
                                  </TableCell>
                                  <TableCell data-k-field="المرحلة" data-label={trUI("المرحلة")}>
                                    <Badge text={r.data.stage} />
                                  </TableCell>
                                  <TableCell data-k-field="المتابعة" data-label={trUI("المتابعة")}>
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
                            title={trUI("لا توجد فرص مطابقة")}
                            text="جرّب تغيير البحث أو إضافة فرصة."
                          />
                        )}
                      </div>
                    )}
                    {view === 'board' && (
                      <p className="section-note">
                        {trUI("اسحب الكارت بين المراحل، أو استخدم قائمة النقل. الخسارة تتطلب سببًا قبل الحفظ. المبالغ بعملاتها الأصلية.")}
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
                        label={trUI("حالة المشروع")}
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
                              <p>{r.data.notes || trUI('أضف نطاق العمل والتسليمات.')}</p>
                              <div className="line-title">
                                <small>{trUI("التسليمات المكتملة")}</small>
                                <small>
                                  {nums(complete)} / {nums(ts.length)}
                                </small>
                              </div>
                              <Progress value={ts.length ? (complete / ts.length) * 100 : 0} />
                              <div className="line-title">
                                <small>{r.data.due || trUI('بدون موعد تسليم')}</small>
                                <span className="mini-avatar" title={ownerName(r.owner)}>
                                  <Avatar email={r.owner} name={ownerName(r.owner)} size={30}/>
                                </span>
                              </div>
                              <div className="kg-project-actions"><button className="text-button" onClick={()=>{setProject(r.id);go(11)}}><Workflow size={16}/>{t('سير العمل')}</button>
                              {allowed('task') && (
                                <button
                                  className="text-button"
                                  onClick={() => add('task', r.clientId, { projectId: r.id })}
                                >
                                  <Plus size={15} /> {trUI("إضافة مهمة تسليم")}
                                </button>
                              )}</div>
                            </section>
                          );
                        })}
                    </div>
                    {!projects.filter(matching).filter((r) => !filter || r.data.status === filter)
                      .length && (
                      <div className="panel">
                        <EmptyState
                          title={trUI("مساحة للأفكار التي تتحقق")}
                          text="أنشئ مشروعًا للعميل، ثم أضف مهام التسليم لتتابع تقدمه."
                        />
                      </div>
                    )}
                  </>
                )}
                {page === 4 && (
                  <>
                    <Sections
                      label={trUI("أقسام المستندات")}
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
                            label={trUI("نوع المستند")}
                            value={filter}
                            onChange={setFilter}
                            options={[
                              { value: '', label: 'كل المستندات' },
                              ...Object.entries(docKinds).map(([value, label]) => ({ value, label: trUI(label) })),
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
                          <h2>{trUI("التحصيل")}</h2>
                          {allowed('payment') && (
                            <button className="secondary" onClick={() => add('payment')}>
                              <Plus size={16} /> {trUI("تسجيل دفعة")}
                            </button>
                          )}
                        </div>
                        <div className="panel">
                          <Table className="records">
                            <TableHeader>
                              <TableRow>
                                <TableHead>{trUI("الفاتورة")}</TableHead>
                                <TableHead>{trUI("العميل")}</TableHead>
                                <TableHead>{trUI("المتبقي")}</TableHead>
                                <TableHead>{trUI("الاستحقاق")}</TableHead>
                                <TableHead>{trUI("الحالة")}</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {invoices.filter(matching).map((r) => (
                                <TableRow key={r.id}>
                                  <TableCell data-k-field="الفاتورة" data-label={trUI("الفاتورة")}>
                                    <button onClick={() => setPreview(r)}>{r.data.number}</button>
                                  </TableCell>
                                  <TableCell data-k-field="العميل" data-label={trUI("العميل")}>{clientName(r.clientId)}</TableCell>
                                  <TableCell data-k-field="المتبقي" data-label={trUI("المتبقي")}>
                                    {money(outstanding(r), r.data.currency)}
                                  </TableCell>
                                  <TableCell data-k-field="الاستحقاق" data-label={trUI("الاستحقاق")}>{r.data.due || '—'}</TableCell>
                                  <TableCell data-k-field="الحالة" data-label={trUI("الحالة")}>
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
                              {trUI("الفواتير الصادرة تظهر هنا مع المبالغ المتبقية.")}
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
                      label={trUI("أقسام الفريق")}
                      items={['الأعضاء', 'المنافسة', 'التقارير',lang('الجرد الشهري','Monthly report')]}
                      value={section}
                      onChange={switchTo}
                    />
                    {section === 0 && (
                      <div className="panel">
                        <div className="panel-title">
                          <h2>{trUI("الفريق ومسؤولياته")}</h2>
                          <span className="chip">{nums(members.length)} {trUI("أعضاء")}</span>
                        </div>
                        <Table className="records">
                          <TableHeader>
                            <TableRow>
                              <TableHead>{trUI("العضو")}</TableHead>
                              <TableHead>{trUI("الدور")}</TableHead>
                              {showCommercial && <TableHead>{trUI("الفرص المفتوحة")}</TableHead>}
                              <TableHead>{trUI("المتابعات")}</TableHead>
                              <TableHead>{trUI("الحساب")}</TableHead>
                              <TableHead>{trUI("الاتصال")}</TableHead>
                              <TableHead />
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {members.map((m) => (
                              <TableRow key={m.email}>
                                <TableCell data-k-field="العضو" data-label={trUI("العضو")}>
                                  {m.active?<ProfileButton person={m}/>:<b>{m.name}</b>}
                                  <small className="cell-sub">{m.email}</small>
                                </TableCell>
                                <TableCell data-k-field="الدور" data-label={trUI("الدور")}>{trUI(roles[m.role])}</TableCell>
                                {showCommercial && (
                                  <TableCell data-k-field="الفرص المفتوحة" data-label={trUI("الفرص المفتوحة")}>
                                    {nums(openDeals.filter((r) => r.owner === m.email).length)}
                                  </TableCell>
                                )}
                                <TableCell data-k-field="المتابعات" data-label={trUI("المتابعات")}>
                                  {nums(pendingTasks.filter((r) => r.owner === m.email).length)}
                                </TableCell>
                                <TableCell data-k-field="الحساب" data-label={trUI("الحساب")}>
                                  <Badge text={m.active ? 'نشط' : 'موقوف'} />
                                </TableCell>
                                <TableCell data-k-field="الاتصال" data-label={trUI("الاتصال")}>
                                  <div className="kt-member-contact"><Status member={m} online={online} /><MessageMember person={m}/></div>
                                </TableCell>
                                <TableCell className="record-action">
                                  {!tour &&
                                    me.role === 'admin' &&
                                    !!m.active &&
                                    m.email !== me.email && (
                                      <button
                                        className="text-button"
                                        disabled={!!sending}
                                        aria-label={trUI('إعادة إرسال الدعوة إلى ') + m.name}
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
                                        {sending === m.email ? trUI('جارٍ الإرسال…') : trUI('إعادة الدعوة')}
                                      </button>
                                    )}
                                  {!tour && me.role === 'admin' && (
                                    <button
                                      className="icon-button"
                                      aria-label={trUI('تعديل ') + m.name}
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
                    {section === 3 && <MonthlyReport rows={rows} members={members} tour={tour} open={openDetail}/>}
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
                          {trUI("المؤشرات محسوبة من السجلات المتاحة لصلاحياتك.")}
                          {showCommercial &&
                            trUI(' معدل الكسب = المكتسبة ÷ جميع الفرص المغلقة، عبر كل الفترات.')}
                        </p>
                      </>
                    )}
                  </>
                )}
                {page === 6 && me.role === 'admin' && (
                  <>
                    <Sections
                      label={trUI("أقسام الإعدادات")}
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
                          <h2>{trUI("مكتبة خدمات كيرا")}</h2>
                          <span className="chip">{trUI("للإضافة السريعة للمستندات")}</span>
                        </div>
                        {rows.filter((r) => r.kind === 'service').length ? (
                          <Table className="records">
                            <TableHeader>
                              <TableRow>
                                <TableHead>{trUI("الخدمة")}</TableHead>
                                <TableHead>{trUI("السعر")}</TableHead>
                                <TableHead>{trUI("التفاصيل")}</TableHead>
                                <TableHead />
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {rows
                                .filter((r) => r.kind === 'service')
                                .map((r) => (
                                  <TableRow key={r.id}>
                                    <TableCell data-k-field="الخدمة" data-label={trUI("الخدمة")}>{r.data.name}</TableCell>
                                    <TableCell data-k-field="السعر" data-label={trUI("السعر")}>
                                      {money(r.data.price, r.data.currency)}
                                    </TableCell>
                                    <TableCell data-k-field="التفاصيل" data-label={trUI("التفاصيل")}>{r.data.details}</TableCell>
                                    <TableCell className="record-action">
                                      <button
                                        className="text-button"
                                        onClick={() => setEdit({ kind: 'service', row: r })}
                                      >
                                        {trUI("تعديل")}
                                      </button>
                                    </TableCell>
                                  </TableRow>
                                ))}
                            </TableBody>
                          </Table>
                        ) : (
                          <EmptyState
                            title={trUI("خدماتك جاهزة لإعادة الاستخدام")}
                            text="أضف باقات كيرا وأسعارها لتختارها أثناء إعداد المستند."
                          />
                        )}
                      </section>
                    )}
                    {section === 1 && (
                      <section className="panel">
                        <div className="panel-title">
                          <h2>{trUI("هوية المستندات")}</h2>
                          <button
                            className="text-button"
                            onClick={() => setEdit({ kind: 'settings', row: studio })}
                          >
                            <Pencil size={15} /> {trUI("تعديل")}
                          </button>
                        </div>
                        <div className="padded">
                          <h3>{studio?.data.name || 'Kira Studio'}</h3>
                          <p className="muted">
                            {studio?.data.email || trUI('أكمل بيانات الاستوديو قبل إصدار أول مستند.')}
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
                              <h2>{trUI("نقل البيانات ونسخة احتياطية")}</h2>
                              <Download size={18} />
                            </div>
                            <div className="padded">
                              <p className="muted">
                                {trUI("نزّل نسخة من السجلات المتاحة لك، أو استورد نسخة JSON من Glitch CRM القديم. الاستيراد يضيف البيانات ولا يمسح الموجود.")}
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
                                  <Download size={16} /> {trUI("تصدير نسخة")}
                                </button>
                                <label className="secondary import-label">
                                  <Upload size={16} />
                                  {busy ? trUI('جارٍ الاستيراد…') : trUI('استيراد Glitch')}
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
                                        toast.success(lang(`تم استيراد ${result} سجل`, `Imported ${result} records`));
                                        await load(true);
                                      } catch (e: any) {
                                        toast.error(trUI(e.message));
                                        await load(true);
                                      } finally {
                                        setBusy(false);
                                      }
                                    }}
                                  />
                                </label>
                              </div>
                              <p className="form-hint">
                                {trUI("الاستيراد يشمل العملاء والفرص. التواريخ القديمة غير الكاملة تحتاج مراجعة، والمسؤول الافتراضي هو المستورد.")}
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
            <SheetContent side={en?"right":"left"} className="client-sheet" dir={flowDir()}>
              <SheetHeader className="sr-only">
                <SheetTitle>{selected?.data.name}</SheetTitle>
                <SheetDescription>{trUI("ملف العميل")}</SheetDescription>
              </SheetHeader>
              {selected && (
                <>
                  <div className="client-overview">
                    <span className="avatar large">{selected.data.name.slice(0, 2)}</span>
                    <div>
                      <h2>{selected.data.name}</h2>
                      <p className="muted">
                        {selected.data.industry || trUI('بدون تصنيف')} · {ownerName(selected.owner)}
                      </p>
                    </div>
                    <Badge text={selected.data.status} />
                  </div>
                  <div className="contact-grid">
                    <WhatsApp key={selected.id} phone={selected.data.phone||''} tour={tour}/>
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
                        <Plus size={16} /> {trUI("تسجيل تواصل")}
                      </button>
                    )}
                    {allowed('task') && (
                      <button className="secondary" onClick={() => add('task', selected.id)}>
                        {trUI("متابعة")}
                      </button>
                    )}
                    {allowed('document') && (
                      <button className="secondary" onClick={() => add('document', selected.id)}>
                        {trUI("مستند جديد")}
                      </button>
                    )}
                    {canEdit(selected) && (
                      <button
                        className="icon-button"
                        aria-label={trUI("تعديل العميل")}
                        onClick={() => setEdit({ kind: 'client', row: selected })}
                      >
                        <Pencil size={16} />
                      </button>
                    )}
                    <Remove row={selected} icon />
                  </div>
                  <Tabs defaultValue="overview" dir={flowDir()} className="client-tabs">
                    <TabsList variant="line">
                      <TabsTrigger value="overview">{trUI("النشاط")}</TabsTrigger>
                      {showCommercial && <TabsTrigger value="deals">{trUI("الفرص")}</TabsTrigger>}
                      <TabsTrigger value="tasks">{trUI("المهام")}</TabsTrigger>
                      {showCommercial && <TabsTrigger value="documents">{trUI("المستندات")}</TabsTrigger>}
                      <TabsTrigger value="projects">{trUI("المشروعات")}</TabsTrigger>
                      {me.role === 'admin' && <TabsTrigger value="portal">{trUI("بوابة العميل")}</TabsTrigger>}
                    </TabsList>
                    <TabsContent value="overview">
                      <Journey clientId={selected.id} rows={rows} members={members} open={openDetail} financial={showCommercial}/>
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
                              {ownerName(r.owner)} · {new Date(r.updatedAt).toLocaleDateString(uiLocale())}
                            </small>
                          </div>
                        ))}
                      <div className="timeline">
                        {activities
                          .filter((a) => a.clientId === selected.id)
                          .map((a) => (
                            <div key={a.id}>
                              <span className="timeline-dot" />
                              <b>{trUI(a.message)}</b>
                              <small>
                                {a.actor} · {new Date(a.createdAt).toLocaleString(uiLocale())}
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
                              {trUI("إضافة فرصة")}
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
                                  {trUI("بدء مشروع")}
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
                                  {trUI("عرض سعر")}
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
              <SheetContent side={en?"right":"left"} dir={flowDir()} className="client-sheet">
                <SheetHeader>
                  <SheetTitle>{trUI(detail.title)}</SheetTitle>
                  <SheetDescription>{trUI("اضغط على أي سجل لفتح تفاصيله.")}</SheetDescription>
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
                            {r.data.name || r.data.title || (r.kind==='payment'?clientName(r.clientId)+' · '+r.data.amount:'—')}
                            <small className="cell-sub">
                              {r.kind === 'task' && !r.clientId
                                ? trUI('مهمة عادية · ') + ownerName(r.owner)
                                : r.kind==='payment'?lang('دفعة','Payment'):trUI(labels[r.kind])}{' '}
                              {r.clientId ? ' · ' + clientName(r.clientId) : ''}{' '}
                              {r.data.due ? ' · ' + r.data.due : ''}
                            </small>
                          </b>
                          <span>
                            {r.kind === 'document'
                              ? money(outstanding(r), r.data.currency)
                              : trUI(r.data.stage || r.data.status)}
                          </span>
                          <ArrowUpLeft size={16} />
                        </button>
                      ))
                  ) : (
                    <EmptyState title={trUI("لا توجد سجلات")} text="ستظهر التفاصيل هنا عند إضافة بيانات." />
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
      <Directory userId={userId} welcomeHidden={welcomeHidden} deferWelcome={!!(edit||client||detail||finder||loading||error||selectedPreview||install)} me={me??null} members={members} rows={rows} tour={tour} online={online} install={()=>showInstall(true)} logout={logout}>
       {me?<TeamSpace key={me.email+':'+me.role} me={me} online={online} rows={rows} members={members} tour={tour} activities={activities} open={openDetail}>
        {workspace}
       </TeamSpace>:workspace}
       {install&&<Install close={()=>showInstall(false)} tour={tour}/>}
      </Directory>
    </RemovalProvider>
  );
}
