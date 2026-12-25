// In-memory sample only. No auth calls, CRM requests, imports or browser persistence.
import { day, stages, schemas, totals, type Row, type Member, type Activity } from './model.ts';
import type { FinanceRow } from './finance';
function offset(n: number) {
  const date = new Date(day() + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
}
export function createTour() {
  const members: Member[] = ['سلمى عادل', 'عمر محمود', 'ليلى سامح', 'آدم نور', 'هنا أمين'].map(
    (name, i) => ({
      email: 'member' + i + '@example.test',
      name,
      active: 1,
      role: (['admin', 'sales', 'delivery', 'finance', 'delivery'] as const)[i],
    }),
  );
  const me = members[0],
    rows: Row[] = [],
    activities: Activity[] = [],
    entries: FinanceRow[] = [];
  const stamp = () => new Date().toISOString();
  function insert(kind: Row['kind'], data: any, cid = '', i = 0) {
    const r = {
      kind,
      data,
      clientId: cid,
      owner: members[i].email,
      version: 1,
      id: 'demo-' + rows.length,
      updatedAt: stamp(),
    };
    rows.push(r);
    return r.id;
  }
  const names = [
    'مدار',
    'نواة',
    'سفر',
    'رواق',
    'أثر',
    'غصن',
    'ورد',
    'طيف',
    'بيت الندى',
    'خيوط',
    'سما',
    'أطلس',
  ];
  const work = [
    'هوية العلامة',
    'حملة الإطلاق',
    'تجربة المتجر',
    'تصوير المنتجات',
    'تصميم العبوة',
    'دليل الهوية',
    'موقع تعريفي',
    'إدارة المحتوى',
    'استراتيجية التسويق',
    'إنتاج إعلان',
    'تجربة التطبيق',
    'تصميم الشعار',
  ];
  const actions = [
    'مراجعة لوحة الألوان',
    'إرسال العرض المحدث',
    'اعتماد واجهة المتجر',
    'مكالمة فريق الإنتاج',
    'تجهيز العينة',
    'تسليم الخطوط',
  ];
  names.forEach((name, i) => {
    const cid = insert(
      'client',
      {
        name,
        contact: members[(i + 1) % 5].name,
        industry: ['تقنية', 'مطاعم', 'سياحة', 'تجزئة'][i % 4],
        source: 'إحالة',
        status: i % 3 ? 'نشط' : 'محتمل',
      },
      '',
      i % 2,
    );
    const stage = stages[[3, 5, 6, 2, 1, 6, 0, 4, 7, 1, 0, 2][i]];
    const dealId = insert(
      'deal',
      {
        title: work[i],
        value: 6000 + i * 1250,
        currency: 'EGP',
        stage,
        nextAction: actions[i % 6],
        due: offset(i + 1),
        closedAt: i === 2 || i === 5 || i === 8 ? day() : '',
        lostReason: stage === 'مفقودة' ? 'تأجيل الميزانية' : '',
      },
      cid,
      i % 2,
    );
    const projectId =
      i < 6
        ? insert(
            'project',
            {
              title: work[i],
              status: [
                'قيد التنفيذ',
                'بانتظار العميل',
                'قيد التنفيذ',
                'لم يبدأ',
                'قيد التنفيذ',
                'مكتمل',
              ][i],
              due: offset(i + 2),
              dealId,
            },
            cid,
            i % 2 ? 2 : 4,
          )
        : '';
    if (i < 6)
      insert(
        'task',
        {
          title: actions[i],
          due: offset([-1, 0, 0, 1, 2, 0][i]),
          status: i === 5 ? 'مكتملة' : 'مفتوحة',
          priority: i < 2 ? 'عاجلة' : 'عادية',
          projectId,
        },
        cid,
        [0, 1, 2, 0, 4, 2][i],
      );
    if (i < 3) {
      const documentId = insert(
        'document',
        {
          title: work[i],
          docKind: 'invoice',
          currency: 'EGP',
          items: [{ name: work[i], price: 10000 + i * 6000, qty: 1, details: '' }],
          date: day(),
          due: offset(i === 1 ? 0 : 5),
          status: 'صادر',
          number: 'DEMO-00' + (i + 1),
          discount: 0,
          taxRate: 0,
        },
        cid,
        3,
      );
      if (i !== 1)
        insert(
          'payment',
          { documentId, amount: i === 0 ? 10000 : 8500, date: day(), method: 'تحويل بنكي' },
          cid,
          3,
        );
    }
    if (i < 5)
      activities.push({
        id: 'a' + i,
        actor: members[i].email,
        message: ['حدّث بيانات فرصة', 'أضاف متابعة', 'عدّل مشروعًا', 'سجّل دفعة', 'أضاف عميلًا'][i],
        createdAt: new Date(Date.now() - (i + 1) * 960000).toISOString(),
        clientId: cid,
      });
  });
  // A fictional week of activity for exploring the interactive timeline.
  [2, 7, 4, 9, 5, 8].forEach((count, i) => {
    for (let j = 0; j < count; j++) {
      const a = activities[j % 5];
      activities.push({
        ...a,
        id: 'sample-' + i + '-' + j,
        createdAt: offset(-i - 1) + 'T' + (18 - j) + ':30:00Z',
      });
    }
  });
  ['expense', 'salary', 'asset', 'income'].forEach((kind, i) =>
    entries.push({
      id: 'demo-f' + i,
      version: 1,
      data: {
        kind,
        title: ['اشتراكات البرامج', 'راتب التصميم', 'كاميرا', 'استشارة'][i],
        amount: [1700, 9000, 14000, 3500][i],
        currency: 'EGP',
        date: day(),
        due: '',
        status: i === 1 ? 'pending' : 'paid',
        paidDate: i === 1 ? '' : day(),
        employee: i === 1 ? members[2].name : '',
        category: '',
        notes: '',
      },
    }),
  );
  return {
    readWorkspace: async () => structuredClone({ rows, members, me, activities }),
    heartbeat: async () => [me.email, members[2].email, members[3].email],
    async saveRecord(p: any) {
      if (!p.kind || p.action) throw Error('إدارة الأعضاء متاحة في الحساب الفعلي فقط.');
      const kind: Row['kind'] = p.kind;
      if (!['client', 'settings', 'service', 'task'].includes(kind) && !p.clientId)
        throw Error('اختر عميلًا أولًا.');
      const check = schemas[kind].safeParse(p.data);
      if (!check.success) throw Error('راجع الحقول المطلوبة والقيم المُدخلة.');
      const data = check.data;
      if (kind === 'task') {
        data.completedOn = p.data.completedOn || '';
        data.assignedBy = me.name;
        data.steps = p.data.steps || [];
      }
      if (kind === 'settings' && p.data.league) data.league = structuredClone(p.data.league);
      if (kind === 'deal') {
        if (data.stage === 'مفقودة' && !data.lostReason.trim()) throw Error('أدخل سبب الخسارة.');
        data.closedAt = ['مكتسبة', 'مفقودة'].includes(data.stage) ? data.closedAt || day() : '';
      }
      if (kind === 'payment') {
        const inv = rows.find(
          (r) =>
            r.id === data.documentId &&
            r.clientId === p.clientId &&
            r.data.docKind === 'invoice' &&
            r.data.status === 'صادر',
        );
        if (
          !inv ||
          data.amount +
            rows
              .filter((r) => r.data.documentId === data.documentId)
              .reduce((s, r) => s + r.data.amount, 0) >
            totals(inv.data).total
        )
          throw Error('راجع الفاتورة والمبلغ المتبقي.');
      }
      if (kind === 'document' && data.status === 'صادر') data.number = 'DEMO-' + rows.length;
      const personal = kind === 'task' && !p.clientId;
      if (personal && data.projectId) throw Error('المشروع يحتاج إلى عميل.');
      if (p.id && kind === 'task' && rows.find((r) => r.id === p.id)?.clientId !== (p.clientId || ''))
        throw Error('لا يمكن نقل المهمة.');
      const id = p.id || insert(kind, data, p.clientId);
      const r = rows.find((x) => x.id === id)!;
      Object.assign(r, {
        data,
        ...(kind === 'task' ? { fileCount: p.sampleFiles ?? r.fileCount ?? 0 } : {}),
        owner: p.owner || me.email,
        clientId: p.clientId || '',
        version: r.version + 1,
        updatedAt: stamp(),
      });
      if (!personal)
        activities.unshift({
          id: crypto.randomUUID(),
          actor: me.email,
          message: 'حفظ ' + (data.title || data.name || 'سجل'),
          createdAt: stamp(),
          clientId: kind === 'client' ? id : r.clientId,
        });
      return { id };
    },
    async financeRequest(name: string, p?: any) {
      if (name === 'kira_finance_list') return { data: structuredClone(entries), error: null };
      if (
        !p.data.title ||
        p.data.amount <= 0 ||
        (p.data.kind === 'salary' && !p.data.employee) ||
        (p.data.status === 'paid' && !p.data.paidDate)
      )
        return { data: null, error: { message: 'أكمل بيانات الحركة.' } };
      const r = entries.find((x) => x.id === p.id);
      if (r) {
        r.data = p.data;
        r.version++;
      } else entries.unshift({ id: crypto.randomUUID(), version: 1, data: p.data });
      return { data: 'ok', error: null };
    },
  };
}
