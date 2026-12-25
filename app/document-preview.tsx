'use client';
import { Remove } from './recycle';
import { asset } from '@/lib/supabase';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Printer, Copy, Pencil, Wallet } from 'lucide-react';
import { docKinds, totals, money, type Row } from '@/lib/model';
export function DocumentPreview({
  allowInvoice,
  demo,
  row,
  client,
  studio,
  payments,
  onClose,
  onEdit,
  onCopy,
  onPay,
}: {
  allowInvoice: boolean;
  demo: boolean;
  row: Row;
  client?: Row;
  studio?: Row;
  payments: Row[];
  onClose: () => void;
  onEdit?: () => void;
  onCopy?: (kind: keyof typeof docKinds) => void;
  onPay?: () => void;
}) {
  const d = row.data,
    c = d.clientSnapshot || client?.data || {},
    s = d.studioSnapshot || studio?.data || { name: 'Kira Studio' },
    t = totals(d);
  const paid = payments.reduce((n, r) => n + r.data.amount, 0);
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="document-dialog" dir="rtl">
        <div className="document-toolbar">
          <div>
            <DialogTitle>{d.title}</DialogTitle>
            <DialogDescription>
              {d.status === 'صادر' ? 'نسخة ثابتة محفوظة وقت الإصدار' : 'مسودة قابلة للتعديل'}
            </DialogDescription>
          </div>
          <div className="inline-actions">
            <Remove row={row} icon />
            <button className="primary" onClick={() => window.print()}>
              <Printer size={16} /> طباعة / PDF
            </button>
            {d.status === 'مسودة' && onEdit && (
              <button className="secondary" onClick={onEdit}>
                <Pencil size={16} /> تعديل
              </button>
            )}
            {onPay && (
              <button className="secondary" onClick={onPay}>
                <Wallet size={16} /> دفعة
              </button>
            )}
          </div>
        </div>
        <div id="print-document" className="document-paper">
          {demo && <div className="sample-document">نموذج تجريبي · غير صالح للاستخدام</div>}
          <header className="doc-head">
            <img src={asset('kira-logo.webp')} alt="Kira Studio" />
            <div>
              <span>
                {
                  (
                    {
                      quote: 'QUOTATION',
                      contract: 'SERVICES AGREEMENT',
                      invoice: 'INVOICE',
                      proposal: 'PROJECT PROPOSAL',
                    } as any
                  )[d.docKind]
                }
              </span>
              <b dir="ltr">{d.number || 'DRAFT / مسودة'}</b>
            </div>
          </header>
          <div className="doc-body">
            <div className="doc-heading">
              <span className="eyebrow">KIRA STUDIO / DOCUMENTS</span>
              <h1>{docKinds[d.docKind as keyof typeof docKinds]}</h1>
              <h2>{d.title}</h2>
              <p>
                تاريخ الإصدار: {d.date || '—'}
                {d.due && ` · ${d.docKind === 'quote' ? 'صالح حتى' : 'الاستحقاق / النهاية'}: ${d.due}`}
              </p>
            </div>
            <div className="doc-parties">
              <section>
                <small>مقدم الخدمة</small>
                <h3>{s.name}</h3>
                <p>{s.address}</p>
                <p>{s.email}</p>
                <p dir="ltr">{s.phone}</p>
                {s.taxId && <p>الرقم الضريبي: {s.taxId}</p>}
              </section>
              <section>
                <small>مقدم إلى</small>
                <h3>{c.name || '—'}</h3>
                <p>{c.contact}</p>
                <p>{c.email}</p>
                <p dir="ltr">{c.phone}</p>
              </section>
            </div>
            {d.scope && (
              <section className="doc-section">
                <h3>{d.docKind === 'proposal' ? 'الاحتياج والمنهج والجدول الزمني' : 'نطاق العمل'}</h3>
                <p className="pre-line">{d.scope}</p>
              </section>
            )}
            <table className="doc-table">
              <thead>
                <tr>
                  <th>الخدمة / المخرجات</th>
                  <th>الكمية</th>
                  <th>سعر الوحدة</th>
                  <th>القيمة</th>
                </tr>
              </thead>
              <tbody>
                {d.items.map((i: any, n: number) => (
                  <tr key={n}>
                    <td>
                      <b>{i.name}</b>
                      <p className="pre-line">{i.details}</p>
                    </td>
                    <td>{i.qty}</td>
                    <td>{money(i.price, d.currency)}</td>
                    <td>{money(i.qty * i.price, d.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="doc-totals">
              <div>
                <span>الإجمالي قبل الخصم</span>
                <b>{money(t.subtotal, d.currency)}</b>
              </div>
              {d.discount > 0 && (
                <div>
                  <span>الخصم</span>
                  <b>{money(d.discount, d.currency)}</b>
                </div>
              )}
              <div>
                <span>الضريبة ({d.taxRate}%)</span>
                <b>{money(t.tax, d.currency)}</b>
              </div>
              <div className="final-total">
                <span>الإجمالي</span>
                <b>{money(t.total, d.currency)}</b>
              </div>
            </div>
            {(s.bank || s.iban) && (
              <section className="doc-section">
                <h3>بيانات السداد</h3>
                <p>{s.bank}</p>
                <p dir="ltr">{s.iban}</p>
              </section>
            )}
            {d.terms && (
              <section className="doc-section">
                <h3>الشروط والأحكام</h3>
                <p className="pre-line">{d.terms}</p>
              </section>
            )}
            {d.docKind === 'invoice' && (
              <p className="doc-note">
                هذه الفاتورة لا تُعد إيصالًا بالسداد. تُسجّل الدفعات وإيصالاتها في سجل مستقل.
              </p>
            )}
            {d.docKind === 'contract' && (
              <div className="signatures">
                <div>
                  <b>عن {s.name}</b>
                  <p>الاسم: ................................</p>
                  <p>التوقيع: ..............................</p>
                  <p>التاريخ: ...............................</p>
                </div>
                <div>
                  <b>عن {c.name}</b>
                  <p>الاسم: ................................</p>
                  <p>التوقيع: ..............................</p>
                  <p>التاريخ: ...............................</p>
                </div>
              </div>
            )}
          </div>
          <footer className="doc-foot">
            <b>KIRA STUDIO</b>
            <span>{s.email || 'CREATIVE WORK. CLEAR AGREEMENTS.'}</span>
          </footer>
        </div>
        {d.docKind === 'invoice' && (
          <div className="payment-summary">
            <strong>سجل التحصيل الحالي</strong>
            <span>
              المدفوع: {money(paid, d.currency)} · المتبقي:{' '}
              {money(Math.max(0, t.total - paid), d.currency)}
            </span>
            {payments.map((p) => (
              <p key={p.id}>
                {p.data.date} · {money(p.data.amount, d.currency)} · {p.data.method} · {p.data.reference}{' '}
                <Remove row={p} icon />
              </p>
            ))}
          </div>
        )}
        {onCopy && (
          <div className="document-convert">
            <span>إنشاء نسخة مرتبطة:</span>
            {Object.entries(docKinds)
              .filter(([key]) => allowInvoice || key !== 'invoice')
              .map(([kind, label]) => (
                <button
                  className="secondary"
                  key={kind}
                  onClick={() => onCopy(kind as keyof typeof docKinds)}
                >
                  <Copy size={14} />
                  {label}
                </button>
              ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
