import { t as trUI, direction as flowDir } from '@/lib/locale';
import { Remove } from './recycle';
import { Sections } from './sections';
import { Count, cue } from './effects';
import { useEffect, useRef, useState } from 'react';
import { problem, type Store } from '@/lib/supabase';
import { day, money, totals, type Row } from '@/lib/model';
import { financeSummary, type FinanceRow } from '@/lib/finance';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
const labels: Record<string, string> = {
  income: 'إيراد آخر / مستحق',
  expense: 'مصروف',
  salary: 'راتب',
  asset: 'أصل للشركة',
};
const blank = () => ({
  kind: 'expense',
  title: '',
  amount: 0,
  currency: 'EGP',
  date: day(),
  due: '',
  status: 'pending',
  paidDate: '',
  employee: '',
  category: '',
  notes: '',
});
export function Finance({
  rows,
  onDocument,
  request,
}: {
  request: Store['financeRequest'];
  rows: Row[];
  onDocument: (r: Row) => void;
}) {
  const [entries, setEntries] = useState<FinanceRow[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [month, setMonth] = useState(day().slice(0, 7)),
    [currency, setCurrency] = useState('EGP'),
    [tab, setTab] = useState('all'),
    [section, setSection] = useState(0),
    [editing, setEditing] = useState<FinanceRow | null | undefined>(),
    [d, setD] = useState(blank()),
    [saving, setSaving] = useState(false),
    [formError, setFormError] = useState('');
  const serial = useRef(0);
  async function load() {
    const n = ++serial.current;
    try {
      const { data, error } = await request('kira_finance_list');
      if (n !== serial.current) return;
      if (error) throw error;
      setEntries(data);
      setError('');
      return true;
    } catch (e: any) {
      if (n === serial.current) {
        setEntries([]);
        setError(problem(e.message));
        return false;
      }
    } finally {
      if (n === serial.current) setLoading(false);
    }
  }
  useEffect(() => {
    load();
    const refresh = () => {
      if (!document.hidden && navigator.onLine) load();
    };
    const timer = setInterval(refresh, 30000);
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      serial.current++;
      clearInterval(timer);
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [request]);
  const s = financeSummary(entries, rows, month, currency),
    set = (k: string, v: any) => setD((x) => ({ ...x, [k]: v }));
  function edit(r?: FinanceRow) {
    setEditing(r || null);
    setD(
      r
        ? { ...r.data }
        : {
            ...blank(),
            currency,
            date: month && !day().startsWith(month) ? month + '-01' : day(),
            kind: section === 1 && labels[tab] ? tab : 'expense',
          },
    );
    setFormError('');
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      const { error } = await request('kira_finance_save', {
        id: editing?.id,
        version: editing?.version,
        data: d,
      });
      if (error) throw error;
      cue('spark');
      const refreshed = await load();
      if (refreshed === false)
        setError(trUI('تم الحفظ، لكن العرض لم يتحدّث بعد. حدّث المالية ولا تكرّر العملية.'));
      setEditing(undefined);
    } catch (e: any) {
      setFormError(problem(e.message));
    } finally {
      setSaving(false);
    }
  }
  const invoices = s.invoices.filter((r) => !month || r.data.date.startsWith(month));
  const filtered = entries.filter(
    (r) =>
      r.data.currency === currency &&
      (!month || r.data.date.startsWith(month)) &&
      (tab === 'all' || tab === r.data.kind),
  );
  const input = (k: string, label: string, type = 'text', required = false) => (
    <label className="field">
      <span>{trUI(label)}</span>
      <input
        required={required}
        type={type}
        value={(d as any)[k]}
        min={type === 'number' ? '0.01' : undefined}
        step={type === 'number' ? '0.01' : undefined}
        onChange={(e) => set(k, type === 'number' ? Number(e.target.value) : e.target.value)}
      />
    </label>
  );
  return (
    <>
      <Sections
        label={trUI("أقسام المالية")}
        value={section}
        onChange={setSection}
        items={['الملخّص', 'سجل الحركات', 'مستحقات العملاء']}
      />
      <div className="toolbar">
        <div className="toolbar-controls">
          <label>
            {trUI("الفترة")}{' '}
            <input
              aria-label={trUI("شهر التقرير")}
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
            />
          </label>
          <button className="secondary" onClick={() => setMonth('')}>
            {trUI("كل الفترات")}
          </button>
          <select
            aria-label={trUI("عملة التقرير")}
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
          >
            {['EGP', 'SAR', 'USD', 'AED'].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <button className="secondary" onClick={load}>
            {trUI("تحديث المالية")}
          </button>
        </div>
        <button className="primary" disabled={loading || !!error} onClick={() => edit()}>
          {trUI("+ إضافة حركة")}
        </button>
      </div>
      {error && (
        <p role="alert" className="error-banner">
          {trUI(error)}
        </p>
      )}
      {error ? null : loading ? (
        <p>{trUI("جارٍ تحميل المالية…")}</p>
      ) : (
        <>
          {section === 0 ? (
            <>
              <div className="metrics">
                {[
                  ['إيراد الفترة قبل ضريبة الفواتير', s.revenue],
                  ['المصروفات والمرتبات المستحقة', s.expenses],
                  ['نتيجة تشغيلية تقديرية', s.profit],
                  ['صافي حركة النقد', s.cash],
                ].map(([label, value]) => (
                  <div className="metric" key={String(label)}>
                    <span>{trUI(label)}</span>
                    <strong className="money-metric">
                      <Count value={Number(value)} currency={currency} />
                    </strong>
                  </div>
                ))}
              </div>
              <details className="finance-note">
                <summary>{trUI("إزاي بتتحسب الأرقام؟")}</summary>
                {trUI("النتيجة التشغيلية = صافي الفواتير الصادرة + الإيرادات الأخرى − المصاريف والمرتبات، حسب تاريخ العملية. لا تشمل إهلاك الأصول أو تسويات الضرائب. صافي حركة النقد حسب تاريخ السداد ويشمل شراء الأصول؛ ليس رصيد البنك. لا تُكرر فاتورة أو دفعة عميل كإيراد يدوي.")}
              </details>
              <div className="insights-grid">
                <section className="panel padded">
                  <h2>{trUI("الداخل والخارج خلال الفترة")}</h2>
                  <div className="cash-bars">
                    {[
                      ['نقد داخل', s.incoming],
                      ['نقد خارج', s.outgoing],
                    ].map(([label, v]) => (
                      <div key={String(label)}>
                        <span>
                          {trUI(label)} · {money(Number(v), currency)}
                        </span>
                        <div>
                          <i
                            style={{
                              width: `${Math.max(s.incoming, s.outgoing) ? (Number(v) / Math.max(s.incoming, s.outgoing)) * 100 : 0}%`,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
                <section className="panel padded">
                  <h2>{trUI("أرصدة كل الفترات ·")} {currency}</h2>
                  <p>
                    {trUI("مستحق لك:")} <b>{money(s.receivables, currency)}</b>
                  </p>
                  <p>
                    {trUI("التزامات غير مدفوعة:")} <b>{money(s.payables, currency)}</b>
                  </p>
                  <p>
                    {trUI("الأصول بتكلفة الشراء:")} <b>{money(s.assets, currency)}</b>
                  </p>
                </section>
              </div>
            </>
          ) : (
            <>
              {section === 1 && (
                <div className="toolbar-controls finance-tabs">
                  {[['all', 'كل الحركات'], ...Object.entries(labels)].map(([k, label]) => (
                    <button
                      className={tab === k ? 'primary' : 'secondary'}
                      key={k}
                      onClick={() => setTab(k)}
                    >
                      {trUI(label)}
                    </button>
                  ))}
                </div>
              )}
              <section className="panel finance-table">
                <table className="records">
                  <thead>
                    <tr>
                      <th>{trUI("البيان")}</th>
                      <th>{trUI("النوع")}</th>
                      <th>{trUI("التاريخ")}</th>
                      <th>{trUI("المبلغ")}</th>
                      <th>{trUI("الحالة / المتبقي")}</th>
                      <th>{trUI("الإجراء")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {section === 2
                      ? invoices.map((r) => (
                          <tr key={r.id}>
                            <td data-k-field="البيان" data-label={trUI("البيان")}>
                              {r.data.title}
                              <small>{r.data.number}</small>
                            </td>
                            <td data-k-field="النوع" data-label={trUI("النوع")}>{trUI("فاتورة")}</td>
                            <td data-k-field="التاريخ" data-label={trUI("التاريخ")}>{r.data.date}</td>
                            <td data-k-field="المبلغ" data-label={trUI("المبلغ")}>{money(totals(r.data).total, currency)}</td>
                            <td data-k-field="الحالة / المتبقي" data-label={trUI("الحالة / المتبقي")}>
                              {money(
                                Math.max(
                                  0,
                                  totals(r.data).total -
                                    s.payments
                                      .filter((p) => p.data.documentId === r.id)
                                      .reduce((n, p) => n + p.data.amount, 0),
                                ),
                                currency,
                              )}
                            </td>
                            <td className="record-action">
                              <button className="text-button" onClick={() => onDocument(r)}>
                                {trUI("فتح / تسجيل دفعة")}
                              </button>
                            </td>
                          </tr>
                        ))
                      : filtered.map((r) => (
                          <tr key={r.id}>
                            <td data-k-field="البيان" data-label={trUI("البيان")}>
                              {r.data.title}
                              <small>{r.data.employee || r.data.category}</small>
                            </td>
                            <td data-k-field="النوع" data-label={trUI("النوع")}>{trUI(labels[r.data.kind])}</td>
                            <td data-k-field="التاريخ" data-label={trUI("التاريخ")}>{r.data.date}</td>
                            <td data-k-field="المبلغ" data-label={trUI("المبلغ")}>{money(r.data.amount, currency)}</td>
                            <td data-k-field="الحالة / المتبقي" data-label={trUI("الحالة / المتبقي")}>
                              {r.data.status === 'paid'
                                ? trUI('مسدد')
                                : r.data.status === 'void'
                                  ? trUI('ملغى')
                                  : trUI('مستحق')}{' '}
                              {r.data.due && <small>{trUI("الاستحقاق:")} {r.data.due}</small>}
                            </td>
                            <td className="record-action">
                              <button className="text-button" onClick={() => edit(r)}>
                                {trUI("تعديل")}
                              </button>
                            </td>
                          </tr>
                        ))}
                  </tbody>
                </table>
                {(section === 2 ? !invoices.length : !filtered.length) && (
                  <p className="padded muted">
                    {trUI("لا توجد سجلات لهذه الفترة والعملة. أضف أول حركة لبدء التقرير.")}
                  </p>
                )}
              </section>
              {section === 1 && (
                <p className="section-note">
                  {trUI("المرتبات تُسجَّل لكل موظف وكل شهر كحركة مستقلة قابلة للتعديل، ولا تتكرر تلقائيًا. لإلغاء حركة اختر «ملغى» فتُستبعد من الحسابات مع الاحتفاظ بها.")}
                </p>
              )}
            </>
          )}
        </>
      )}
      {editing !== undefined && (
        <Dialog open onOpenChange={(v) => !v && !saving && setEditing(undefined)}>
          <DialogContent className="editor" dir={flowDir()}>
            <DialogHeader>
              <DialogTitle>{editing ? trUI('تعديل الحركة') : trUI('إضافة حركة مالية')}</DialogTitle>
              <DialogDescription>
                {trUI("بيانات المدير والحسابات فقط. ما تسجّلش الفاتورة أو دفعة عميل تاني كإيراد يدوي.")}
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={save}>
              <fieldset disabled={saving}>
                <div className="form-grid">
                  <label className="field">
                    <span>{trUI("النوع")}</span>
                    <select value={d.kind} onChange={(e) => set('kind', e.target.value)}>
                      {Object.entries(labels).map(([k, v]) => (
                        <option value={k} key={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </label>
                  {input('title', 'البيان *', 'text', true)}
                  {input('amount', 'المبلغ *', 'number', true)}
                  <label className="field">
                    <span>{trUI("العملة")}</span>
                    <select value={d.currency} onChange={(e) => set('currency', e.target.value)}>
                      {['EGP', 'SAR', 'USD', 'AED'].map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </label>
                  {input(
                    'date',
                    d.kind === 'salary' ? 'تاريخ استحقاق راتب الشهر *' : 'تاريخ العملية *',
                    'date',
                    true,
                  )}
                  {input('due', 'موعد السداد المتوقع', 'date')}
                  {d.kind === 'salary'
                    ? input('employee', 'اسم الموظف *', 'text', true)
                    : input('category', 'التصنيف / وصف الأصل')}
                  <label className="field">
                    <span>{trUI("الحالة")}</span>
                    <select value={d.status} onChange={(e) => set('status', e.target.value)}>
                      <option value="pending">{trUI("مستحق")}</option>
                      <option value="paid">{trUI("مسدد")}</option>
                      <option value="void">{trUI("ملغى")}</option>
                    </select>
                  </label>
                  {d.status === 'paid' && input('paidDate', 'تاريخ السداد الفعلي *', 'date', true)}
                  <label className="field wide">
                    <span>{trUI("ملاحظات")}</span>
                    <textarea value={d.notes} onChange={(e) => set('notes', e.target.value)} />
                  </label>
                </div>
                {formError && (
                  <p role="alert" className="form-error">
                    {formError}
                  </p>
                )}
                <div className="form-actions">
                  {editing && (
                    <Remove
                      row={editing}
                      disabled={saving}
                      after={() => {
                        setEditing(undefined);
                        void load();
                      }}
                    />
                  )}
                  <button className="primary" disabled={saving}>
                    {saving ? trUI('جارٍ الحفظ…') : trUI('حفظ')}
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => setEditing(undefined)}
                    disabled={saving}
                  >
                    {trUI("إلغاء")}
                  </button>
                </div>
              </fieldset>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
