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
  const events: any[] = [];
  const hidden = new Set<string>();
  const batches = new Map<
    string,
    {
      id: string;
      kind: string;
      version: number;
      title: string;
      saved: string;
      count: number;
      items: (Row | FinanceRow)[];
    }
  >();
  const refs = (r: Row) =>
    [r.clientId, r.data.dealId, r.data.projectId, r.data.sourceId, r.data.documentId].filter(Boolean);
  const visible = (r: { id: string }) => !hidden.has(r.id);
  const sessions: any[] = [];
  const inbox: any[] = [];
  let meetings: any[] = [];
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
  function stop(item: Row) {
    const s = sessions.find((e) => e.id === item.id && !e.stop);
    if (s) {
      s.stop = stamp();
      item.seconds = (item.seconds || 0) + Math.floor((Date.parse(s.stop) - Date.parse(s.start)) / 1000);
    }
    item.started = null;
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
    readWorkspace: async () =>
      structuredClone({
        rows: rows.filter(visible),
        members,
        me,
        activities: activities.filter((x) => !hidden.has(x.clientId)),
        inbox: inbox.filter((x) => !hidden.has(x.task)),
        meetings,
      }),
    async demoOp(action: string, p: any) {
      const id = p.id;
      const item = rows.find((x) => x.id === id);
      if (action === 'bin') return [...batches.values()].reverse().map(({ items, ...entry }) => entry);
      if (action === 'trash' || action === 'restore') {
        const row = item ?? entries.find((x) => x.id === id);
        if (
          !row ||
          p.version !== row.version ||
          p.kind !== ('kind' in row ? row.kind : 'finance') ||
          p.kind === 'settings'
        )
          throw Error('السجل تغير.');
        if (action === 'trash') {
          if (!visible(row)) throw Error('السجل في السلة بالفعل.');
          if (p.kind !== 'client' && rows.some((r) => visible(r) && refs(r).includes(id)))
            throw Error('فيه سجلات مرتبطة. انقلها أو احذفها الأول.');
          const items = [
            row,
            ...(p.kind === 'client' ? rows.filter((r) => visible(r) && r.clientId === id) : []),
          ];
          if (items.length !== p.count) throw Error('عدد السجلات تغير.');
          items.forEach((r) => {
            if ('kind' in r && r.started) stop(r);
            r.version++;
            hidden.add(r.id);
          });
          batches.set(id, {
            id,
            version: row.version,
            kind: p.kind,
            title: row.data.title || row.data.name || row.data.date,
            count: items.length,
            saved: stamp(),
            items,
          });
        } else {
          const batch = batches.get(id);
          if (!batch || (item && refs(item).some((x) => hidden.has(x))))
            throw Error('استعد العميل أو السجل المرتبط الأول.');
          if (item?.kind === 'payment') {
            const inv = rows.find((r) => r.id === item.data.documentId);
            const sum = rows
              .filter((r) => visible(r) && r.data.documentId === item.data.documentId)
              .reduce((s, r) => s + r.data.amount, 0);
            if (!inv || sum + item.data.amount > totals(inv.data).total)
              throw Error('استعادة الدفعة هتتجاوز إجمالي الفاتورة.');
          }
          batch.items.forEach((r) => {
            r.version++;
            hidden.delete(r.id);
          });
          batches.delete(id);
        }
        return { id, version: row.version };
      }
      if (hidden.has(id)) throw Error('السجل في سلة المحذوفات.');
      if (action === 'read') {
        inbox.filter((n) => !id || n.id === id).forEach((n) => (n.seen = true));
        return {};
      }
      if (action === 'cancel') {
        meetings = meetings.filter((x) => x.id !== id);
        return {};
      }
      if (action === 'meeting') {
        meetings = meetings.filter((x) => x.id !== id);
        meetings.push({ ...p, title: p.text, id: id || crypto.randomUUID() });
        return {};
      }
      if (!item) throw Error('المهمة غير متاحة');
      if (action === 'start') {
        if (rows.some((r) => r.started)) throw Error('أوقف المؤقت الحالي أولًا');
        item.started = stamp();
        sessions.unshift({ id, start: item.started, person: me.email });
      }
      if (action === 'stop' && item.started) {
        stop(item);
      }
      if (action === 'comment') {
        events.unshift({
          id: crypto.randomUUID(),
          task: id,
          by: me.name,
          kind: 'comment',
          text: p.text,
          at: stamp(),
          mentions: p.mentions,
        });
        item.comments = (item.comments || 0) + 1;
      }
      return structuredClone({
        events: events.filter((e) => e.task === id),
        time: sessions.filter((e) => e.id === id),
      });
    },
    heartbeat: async () => [me.email, members[2].email, members[3].email],
    async saveRecord(p: any) {
      if (hidden.has(p.id) || hidden.has(p.clientId)) throw Error('السجل في سلة المحذوفات.');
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
        data.requiresReview = !!p.clientId || p.owner !== me.email;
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
              .filter((r) => visible(r) && r.data.documentId === data.documentId)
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
      if (kind === 'task') {
        if (
          r.started &&
          (['قيد المراجعة', 'متوقفة', 'مطلوب تعديل', 'مكتملة'].includes(data.status) ||
            r.owner !== p.owner)
        )
          stop(r);
        if (!p.id || data.status !== r.data.status || r.owner !== p.owner) {
          const event = {
            id: crypto.randomUUID(),
            task: id,
            by: me.name,
            kind: 'state',
            text: data.status + (p.reviewNote ? ' · ' + p.reviewNote : ''),
            at: stamp(),
            mentions: [],
          };
          events.unshift(event);
          inbox.unshift({ ...event, body: event.text, title: data.title, seen: false });
        }
      }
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
      if (name === 'kira_finance_list')
        return { data: structuredClone(entries.filter(visible)), error: null };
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
