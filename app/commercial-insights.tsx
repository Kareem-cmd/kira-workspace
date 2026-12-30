import { useState } from 'react';
import { ChartNoAxesCombined, Wallet, ChevronDown } from 'lucide-react';
import { day, money, type Row } from '@/lib/model';
import { bySource, receivables } from '@/lib/insights';
import { lang as l, t } from '@/lib/locale';

type Props = {
  clients: Row[];
  deals: Row[];
  invoices: Row[];
  balance: (r: Row) => number;
  drill: (name: string, list: Row[]) => void;
  showFinance: boolean;
};

export function CommercialInsights({clients, deals, invoices, balance, drill, showFinance}: Props) {
  const [currency, setCurrency] = useState('EGP');
  const [expanded, expand] = useState(false);
  const sources = bySource(clients, deals);
  const bands = [
    l('متأخرة','Overdue'),l('خلال 7 أيام','Next 7 days'),l('من 8 إلى 30 يوم','Days 8–30'),
    l('بعد 30 يوم','After 30 days'),l('بدون موعد','Unscheduled'),
  ];
  const due = showFinance ? receivables(invoices, balance, day(), currency) : [];
  const total = due.reduce((s, bucket) => s + bucket.amount, 0);
  return <div className="kx-business">
    <section className="kx-box">
      <div className="kx-row"><h2><ChartNoAxesCombined size={18}/>{l('تحويل العملاء حسب المصدر','Conversion by source')}</h2></div>
      <p>{l('نسبة العملاء اللي كسبنا معاهم صفقة واحدة على الأقل. اختار المصدر لعرض كل عملائه.','Clients with at least one won deal. Select a source to see all its clients.')}</p>
      {!sources.length && <p>{l('لا يوجد عملاء في النطاق المحدد.','No clients in this selection.')}</p>}
      {sources.slice(0, expanded ? sources.length : 5).map(({source, list, converted, percent}) => {
        const title = t(source) || l('غير محدد','Unspecified');
        return <button className="kx-breakdown" key={source} onClick={()=>drill(title, list)}>
          <span>{title}<small>{converted.length} {l('من','of')} {list.length}</small></span>
          <i><b style={{width:percent+'%'}}/></i><bdi dir="ltr">{percent}%</bdi>
        </button>;
      })}
      {sources.length>5 && <button className="kx-all" onClick={()=>expand(!expanded)}>
        {expanded?l('عرض أقل','Show less'):l('كل المصادر','All sources')}</button>}
    </section>
    {showFinance && <section className="kx-box">
      <div className="kx-row">
        <h2><Wallet size={18}/>{l('المبالغ المتبقية','Outstanding invoices')}</h2>
        <label className="kx-filter">
          <select aria-label={l('عملة الفواتير','Invoice currency')} value={currency} onChange={e=>setCurrency(e.target.value)}>
            {['EGP','SAR','USD','AED'].map(c=><option key={c}>{c}</option>)}
          </select><ChevronDown size={14}/>
        </label>
      </div>
      <p>{l('رصيد الفواتير الصادرة بعد خصم الدفعات، حسب موعد الاستحقاق.','Issued invoices net of payments, grouped by due date.')} <bdi>{money(total,currency)}</bdi></p>
      {due.map(({list,amount},i)=>
        <button key={i} className={'kx-breakdown '+(!i&&amount?'late':'')} disabled={!list.length} onClick={()=>drill(bands[i],list)}>
          <span>{bands[i]}</span><i><b style={{width:(total?100*amount/total:0)+'%'}}/></i><bdi>{money(amount,currency)}</bdi>
        </button>)}
    </section>}
  </div>;
}
