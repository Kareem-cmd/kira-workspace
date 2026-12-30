import {useRefreshOn} from './live';
import { t as trUI, direction as flowDir, locale as uiLocale } from '@/lib/locale';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { ArchiveRestore, Trash2, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogTitle, DialogContent, DialogDescription } from '@/components/ui/dialog';
import type { Row } from '@/lib/model';
import type { FinanceRow } from '@/lib/finance';
import { localDate, type Act } from '@/lib/operations';

const labels: Record<string, string> = {
  task: 'المهمة',
  client: 'العميل',
  deal: 'الفرصة',
  note: 'التواصل',
  project: 'المشروع',
  document: 'المستند',
  payment: 'الدفعة',
  finance: 'الحركة المالية',
  service: 'الخدمة',
};
type Item = { id: string; kind: string; title: string; version: number; count: number; saved: string };
type Target = Row | FinanceRow;
type Request = { row: Target; after?: () => void };
const Removal = createContext<((request: Request) => void) | null>(null);
function describe(row: Target) {
  const kind = 'kind' in row ? row.kind : 'finance';
  const title =
    kind === 'payment'
      ? [row.data.date, row.data.amount, row.data.reference].filter(Boolean).join(' · ')
      : row.data.title || row.data.name;
  return { kind, title, id: row.id, version: row.version };
}

export function Remove({
  row,
  after,
  icon = false,
  disabled = false,
}: Request & { icon?: boolean; disabled?: boolean }) {
  const open = useContext(Removal);
  if (!open || !row) return null;
  const { kind, title } = describe(row);
  if (!labels[kind]) return null;
  const label = 'حذف ' + labels[kind];
  return (
    <button
      type="button"
      className={'secondary remove-record' + (icon ? ' icon-button' : '')}
      disabled={disabled}
      aria-label={label + ' ' + title}
      title={trUI(label)}
      onClick={() => open({ row, after })}
    >
      <Trash2 size={16} />
      {!icon && label}
    </button>
  );
}

export function RemovalProvider({
  children,
  enabled,
  act,
  rows,
  closeRecord,
}: {
  children: ReactNode;
  enabled: boolean;
  act: Act;
  rows: Row[];
  closeRecord: (kind: string) => void;
}) {
  const [pending, setPending] = useState<(Request & { linked: Row[] }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState('');
  function open(request: Request) {
    const { id, kind } = describe(request.row);
    fail('');
    setPending({ ...request, linked: kind === 'client' ? rows.filter((x) => x.clientId === id) : [] });
  }
  const target = pending && describe(pending.row);
  const linked = pending?.linked || [];
  const kind = target?.kind || '';
  const financial =
    ['payment', 'finance'].includes(kind) ||
    [pending?.row, ...linked].some(
      (r) => r && 'kind' in r && (r.kind === 'payment' || r.data.docKind === 'invoice'),
    );
  async function remove() {
    if (!target || !pending || busy) return;
    const { kind, id, version } = target;
    setBusy(true);
    fail('');
    try {
      await act('trash', { id, kind, version, count: 1 + linked.length });
      setPending(null);
      closeRecord(kind);
      pending.after?.();
      toast.success(trUI('اتنقل لسلة المحذوفات'), {
        description: 'تقدر تستعيده من الإعدادات.',
        duration: 6500,
      });
    } catch (e: any) {
      fail(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Removal.Provider value={enabled ? open : null}>
      {children}
      {enabled && pending && target && (
        <Dialog open onOpenChange={(v) => !v && !busy && setPending(null)}>
          <DialogContent dir={flowDir()} className="recycle-confirm" showCloseButton={false}>
            <DialogTitle>{trUI("حذف")} {trUI(labels[kind])}{trUI("؟")}</DialogTitle>
            <DialogDescription>
              {trUI("هينتقل")} <strong dir="auto">{target.title}</strong> {trUI("لسلة المحذوفات، وهيختفي من مساحة الفريق. تقدر تستعيده من الإعدادات.")}
            </DialogDescription>
            {!!linked.length && (
              <div className="remove-impact">
                <b>{trUI("السجلات اللي هتتنقل مع العميل (")}{linked.length.toLocaleString(uiLocale())})</b>
                <div>
                  {Object.entries(labels).map(([key, label]) => {
                    const count = linked.filter((x) => x.kind === key).length;
                    return count ? (
                      <span key={key}>
                        {trUI(label)} ({count.toLocaleString(uiLocale())})
                      </span>
                    ) : null;
                  })}
                </div>
              </div>
            )}
            {financial && <p>{trUI("حذف السجل ده ممكن يغيّر إجماليات التقارير المالية.")}</p>}
            {['client', 'project', 'document'].includes(kind) && (
              <p>{trUI("أي رابط مشاركة يشمل السجل ده هيتوقف. بعد الاستعادة هتحتاج تنشئ رابط جديد.")}</p>
            )}
            {(kind === 'task' || linked.some((r) => r.kind === 'task')) && (
              <p>{trUI("أي مؤقت شغّال هيتوقف، والمرفقات هتفضل محفوظة.")}</p>
            )}
            {error && (
              <p className="form-error" role="alert">
                {trUI(error)}
              </p>
            )}
            <div className="inline-actions">
              <button
                className="secondary"
                type="button"
                disabled={busy}
                onClick={() => setPending(null)}
              >
                {trUI("إلغاء")}
              </button>
              <button className="primary confirm-remove" type="button" disabled={busy} onClick={remove}>
                <Trash2 size={16} />
                {busy ? trUI('جارٍ النقل…') : trUI('نقل للسلة')}
              </button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </Removal.Provider>
  );
}

export function RecycleBin({ act }: { act: Act }) {
  const [items, set] = useState<Item[] | null>(null);
  const [filter, search] = useState('');
  const [busy, wait] = useState('');
  const [error, fail] = useState('');
  const [revision, refresh] = useState(0);
  useRefreshOn(['workspace','roster'],()=>refresh(n=>n+1));
  useEffect(() => {
    let live = true;
    fail('');
    act('bin')
      .then((data) => {
        if (live) set(data);
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [revision]);
  async function restore({ id, kind, version }: Item) {
    if (busy) return;
    wait(id);
    fail('');
    try {
      await act('restore', { id, kind, version });
      set((old) => old?.filter((x) => x.id !== id) ?? null);
      toast.success(trUI('تمت استعادة ') + trUI(labels[kind]));
    } catch (e: any) {
      fail(e.message);
    } finally {
      wait('');
    }
  }
  const visible = items?.filter((x) =>
    (x.title + ' ' + labels[x.kind]).toLowerCase().includes(filter.trim().toLowerCase()),
  );
  return (
    <section className="panel recycle-bin">
      <div className="panel-title">
        <h2>{trUI("سلة المحذوفات")}</h2>
        <button className="secondary" disabled={!!busy} onClick={() => refresh((n) => n + 1)}>
          {trUI("تحديث")}
        </button>
      </div>
      <p>{trUI("استعادة العميل بترجّع معاه السجلات اللي اتحذفت في نفس المرة.")}</p>
      {!!items?.length && (
        <label className="bin-search">
          <Search size={16} />
          <input
            type="search"
            aria-label={trUI("بحث في المحذوفات")}
            placeholder={trUI("ابحث بالاسم أو النوع")}
            value={filter}
            onChange={(e) => search(e.target.value)}
          />
        </label>
      )}
      {error && (
        <p className="form-error" role="alert">
          {trUI(error)}
        </p>
      )}
      {!error && !visible?.length && (
        <p className="bin-empty" role="status">
          {!items ? trUI('جارٍ التحميل…') : items.length ? trUI('مفيش نتائج مطابقة') : trUI('السلة فاضية')}
        </p>
      )}
      {visible?.map((x) => (
        <div key={x.id} className="bin-row">
          <div>
            <b dir="auto">{x.title || labels[x.kind]}</b>
            <small>
              {trUI(labels[x.kind])} · {localDate(x.saved)}{' '}
              {x.count > 1 && trUI(' · سجلات مرتبطة (') + (x.count - 1).toLocaleString(uiLocale()) + ')'}
            </small>
          </div>
          <button type="button" className="secondary" disabled={!!busy} onClick={() => restore(x)}>
            <ArchiveRestore size={16} />
            {busy === x.id ? trUI('جارٍ الاستعادة…') : trUI('استعادة')}
          </button>
        </div>
      ))}
    </section>
  );
}
