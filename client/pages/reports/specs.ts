/** The seventeen tabs: their filters, groupings, how a row is added up from its facts, and their columns. */
import {
  changeValue,
  latest,
  num,
  qtySum,
  ratio,
  sameUom,
  sum,
  sumKnown,
  type Column,
  type Fact,
  type FilterSpec,
  type GroupBy,
  type Line,
  type ReportData,
  type Value,
  type Tone,
} from './model.js';

export type TFunction = (
  key: string,
  options?: Record<string, unknown>,
) => string;

export interface Context {
  readonly t: TFunction;
  readonly data: ReportData;
  readonly day: (value: string) => string;
  /** An age in years with one place after the point, as the language writes it. */
  readonly years: (value: number) => string;
  readonly number: (value: number) => string;
}

export interface TabSpec {
  readonly key: string;
  readonly path: string;
  /** Has a period row. */
  readonly periodic?: boolean;
  /** The period a person starts with. */
  readonly period?: 'month' | 'year';
  /** Filters applied to the facts. */
  readonly filters?: readonly FilterSpec[];
  readonly groups: readonly GroupBy[];
  /** Which facts make one row inside a group; each fact its own row when not given. */
  readonly leaf?: (fact: Fact, group: string) => string;
  /** Facts that are rows (others only back a drawer). */
  readonly only?: (fact: Fact) => boolean;
  /** The figures of a row, of a group line or of the total, from their facts. */
  readonly figures: (facts: readonly Fact[]) => Record<string, Value>;
  readonly columns: (ctx: Context) => Column[];
  /** The column that orders the rows before a person picks one, largest first. */
  readonly sort?: { id: string; desc: boolean };
  /** What a row is, for the foot and the total line: a translation key under `reportsUi.count`. */
  readonly count: string;
  /** The noun beside a group's heading, when it is not `count`. */
  readonly groupCount?: string;
  /** The columns of the phone card: name, the main figure, the line under. */
  readonly card: CardSpec;
}

/** A phone's card (`note` stands on its own foot row beside the line's button, as written): the name, one figure large, and one line in words under it. */
export interface CardSpec {
  readonly main: string;
  readonly side?: string;
  /** Columns named on the line under, when `words` is not given. */
  readonly sub?: readonly string[];
  readonly note?: (line: Line, say: Say) => string | null;
  readonly noteTone?: (line: Line) => Tone | undefined;
  readonly words?: (
    line: Line,
    say: Say,
  ) => readonly (string | { text: string; tone: 'bad' | 'warn' } | null)[];
}
export interface Say {
  readonly t: TFunction;
  /** What the column's cell says; empty when the column is not shown to this person. */
  readonly cell: (id: string) => string;
  /** A quantity with its unit; empty for nothing. */
  readonly qty: (id: string) => string;
}
/** `name` with a value, or nothing without one. */
const word = (say: Say, name: string, value: string): string | null =>
  value ? say.t(`reportsUi.card.${name}`, { value }) : null;
const late = (line: Line, say: Say) =>
  num(line.v.late) > 0
    ? { text: say.cell('late').toLocaleLowerCase(), tone: 'bad' as const }
    : null;

const str = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'number'
      ? String(value)
      : '';
/** What a grouping already says in its heading, so no row says it again. */
const HIDES: Readonly<Record<string, readonly string[]>> = {
  item: ['name'],
  doc: ['number'],
  customer: ['customerName'],
  supplier: ['supplierName'],
  warehouse: ['warehouseName'],
  requester: ['requester'],
  holder: ['holder'],
  product: ['product'],
  status: ['status'],
};
const by = (
  id: string,
  label: string,
  field: string,
  name = field,
): GroupBy => ({
  id,
  label: `reportsUi.group.${label}`,
  dot: label === 'itemGroup',
  hides: HIDES[id],
  key: (fact) => str(fact[field]),
  title: (fact) => str(fact[name]) || '—',
});
const NONE: GroupBy = {
  id: 'none',
  label: 'reportsUi.group.none',
  key: () => '',
  title: () => '',
};
const filter = (
  id: string,
  all: string,
  field: string,
  name = field,
  server = false,
): FilterSpec => ({
  id,
  all: `reportsUi.all.${all}`,
  value: (fact) => str(fact[field]) || null,
  name: (fact) => str(fact[name]) || null,
  server,
});

/** A figure every fact of the line agrees on (the days late of one order), else nothing. */
const agreed = (facts: readonly Fact[], field: string): number | null =>
  facts.every((fact) => fact[field] === facts[0][field])
    ? num(facts[0][field])
    : null;

/** What every row carries of its first fact: the names, the record ids, the unit. */
const head = (facts: readonly Fact[]): Record<string, Value> => {
  const first = facts[0];
  const same = (field: string): Value =>
    facts.every((fact) => fact[field] === first[field])
      ? ((first[field] as Value) ?? null)
      : null;
  return {
    name: same('name'),
    uom: sameUom(facts),
    number: same('number'),
    date: same('date'),
    due: same('due'),
    customerName: same('customerName'),
    supplierName: same('supplierName'),
    warehouseName: same('warehouseName'),
    requester: same('requester'),
    party: same('party'),
    batch: same('batch'),
  };
};
const col = (
  id: string,
  kind: Column['kind'],
  extra: Partial<Column> = {},
): Column => ({
  id,
  title: `reportsUi.col.${id}`,
  kind,
  ...extra,
});
const nameColumn = (
  title = 'item',
  link: Column['link'] = (l) =>
    l.first.item ? { type: 'item', id: str(l.first.item) } : undefined,
): Column =>
  col('name', 'name', {
    title: `reportsUi.col.${title}`,
    pinned: true,
    width: 230,
    link,
  });
const uomColumn = col('uom', 'text', { width: 56 });
const docColumn = (title: string): Column =>
  col('number', 'doc', {
    title: `reportsUi.col.${title}`,
    width: 140,
    link: (l) =>
      l.first.doc && l.v.number
        ? { type: str(l.first.docType), id: str(l.first.doc) }
        : undefined,
  });
const lateTone = (line: Line) =>
  num(line.v.late) > 0 ? ('bad' as const) : undefined;
const lateColumn = (t: TFunction): Column =>
  col('late', 'days', {
    tone: lateTone,
    text: (l) =>
      num(l.v.late) > 0
        ? t('reportsUi.days.late', { count: num(l.v.late) })
        : '',
  });
const changeColumn = (id: string, extra: Partial<Column> = {}): Column =>
  col(id, 'change', {
    tone: (l) => {
      const value = l.v[id];
      if (
        typeof value !== 'number' ||
        value === 0 ||
        value === Number.MAX_SAFE_INTEGER ||
        value === -1
      )
        return 'muted';
      return value > 0 ? 'good' : 'bad';
    },
    ...extra,
  });
const action = (
  t: TFunction,
  label: string,
  can: boolean,
  to: (line: Line) => string | undefined,
): Column[] =>
  can
    ? [
        col('actions', 'action', {
          title: 'reportsUi.col.action',
          width: 130,
          action: (l) => {
            const address = l.first.doc ? to(l) : undefined;
            return address
              ? { label: t(`reportsUi.action.${label}`), to: address }
              : undefined;
          },
        }),
      ]
    : [];

const spanTitle = (ctx: Context): string => {
  const span = ctx.data.span;
  if (!span) return '';
  const from = ctx.day(span.from);
  // Inside one month the day is enough: "1 đến 25/12/2026".
  return ctx.t('reportsUi.span', {
    from:
      span.from.slice(0, 7) === span.to.slice(0, 7)
        ? String(Number(from.slice(0, 2)))
        : from.slice(0, 5),
    to: ctx.day(span.to),
  });
};
const beforeTitle = (ctx: Context): string => {
  const before = ctx.data.before;
  return before
    ? ctx.t('reportsUi.before', {
        from: ctx.day(before.from).slice(0, 5),
        to: ctx.day(before.to).slice(0, 5),
      })
    : '';
};

/* ---------------------------------------------------------------------------------------------------------- Bán hàng */

const current = (fact: Fact) => fact.current === true;
const earlier = (fact: Fact) => fact.current === false;

const salesProfit: TabSpec = {
  key: 'sales-profit',
  path: '/sales/reports/profit',
  periodic: true,
  filters: [
    filter('customer', 'customers', 'customer', 'customerName'),
    filter('seller', 'sellers', 'seller', 'sellerName'),
  ],
  groups: [
    by('group', 'itemGroup', 'group'),
    by('customer', 'customer', 'customer', 'customerName'),
    by('seller', 'seller', 'seller', 'sellerName'),
    NONE,
    by('month', 'month', 'month'),
  ],
  leaf: (fact) => str(fact.item),
  figures: (facts) => {
    const amount = sumKnown(facts, 'amount', current);
    const costed = sumKnown(facts, 'costed', current);
    const cost = sumKnown(facts, 'cost', current);
    const before = sumKnown(facts, 'amount', earlier);
    const profit = cost === null || costed === null ? null : costed - cost;
    const qty = qtySum(facts, 'qty', current);
    return {
      ...head(facts),
      qty,
      price: qty && amount !== null ? amount / qty : null,
      amount,
      cost,
      profit,
      rate: ratio(profit, costed),
      beforeAmount: before,
      change: changeValue(amount, before),
    };
  },
  columns: (ctx) => {
    const group = spanTitle(ctx);
    const { money, cost } = ctx.data.can;
    return [
      nameColumn(),
      uomColumn,
      col('qty', 'number', { group, drill: true }),
      ...(money
        ? [
            col('price', 'money', { group }),
            col('amount', 'money', {
              group,
              total: true,
              bar: true,
              drill: true,
            }),
          ]
        : []),
      ...(cost
        ? [
            col('cost', 'money', { group, total: true, drill: true }),
            col('profit', 'money', {
              group,
              total: true,
              drill: true,
              tone: (l) => (num(l.v.profit) < 0 ? 'bad' : undefined),
            }),
            col('rate', 'percent', { group, total: true }),
          ]
        : []),
      ...(money
        ? [
            col('beforeAmount', 'money', {
              group: beforeTitle(ctx),
              total: true,
              drill: true,
            }),
            changeColumn('change', { group: beforeTitle(ctx), total: true }),
          ]
        : []),
    ];
  },
  sort: { id: 'amount', desc: true },
  count: 'items',
  card: {
    main: 'amount',
    side: 'change',
    words: (_l, say) =>
      say.qty('qty')
        ? [say.qty('qty'), word(say, 'margin', say.cell('rate'))]
        : [say.t('reportsUi.card.notSold')],
  },
};

const salesOrders: TabSpec = {
  key: 'sales-orders',
  path: '/sales/reports/orders',
  filters: [filter('customer', 'customers', 'customer', 'customerName')],
  groups: [
    by('doc', 'order', 'doc', 'number'),
    NONE,
    by('customer', 'customer', 'customer', 'customerName'),
    by('item', 'item', 'item', 'name'),
    by('due', 'due', 'due'),
  ],
  figures: (facts) => ({
    ...head(facts),
    qty: qtySum(facts, 'qty'),
    done: qtySum(facts, 'done'),
    left: qtySum(facts, 'left'),
    stock: facts.length === 1 ? num(facts[0].stock) : null,
    late: agreed(facts, 'late'),
    value: sumKnown(facts, 'value'),
  }),
  columns: (ctx) => [
    nameColumn(),
    uomColumn,
    docColumn('order'),
    col('customerName', 'text', {
      width: 160,
      spill: true,
      link: (l) =>
        l.v.customerName
          ? { type: 'customer', id: str(l.first.customer) }
          : undefined,
    }),
    col('qty', 'number', { title: 'reportsUi.col.ordered' }),
    col('done', 'number', { title: 'reportsUi.col.delivered', hidden: true }),
    col('left', 'number', { title: 'reportsUi.col.left', total: true }),
    col('stock', 'number', {
      tone: (l) =>
        l.v.stock !== null && num(l.v.stock) < num(l.v.left)
          ? 'bad'
          : undefined,
    }),
    col('due', 'date', { title: 'reportsUi.col.deliveryDue', tone: lateTone }),
    lateColumn(ctx.t),
    ...(ctx.data.can.money
      ? [
          col('value', 'money', {
            title: 'reportsUi.col.valueLeft',
            total: true,
            bar: true,
          }),
        ]
      : []),
    ...action(
      ctx.t,
      'deliver',
      ctx.data.can.create,
      (l) =>
        `/sales/delivery-notes/new?source=salesOrder:${encodeURIComponent(str(l.first.doc))}`,
    ),
  ],
  sort: { id: 'due', desc: false },
  count: 'lines',
  card: {
    main: 'left',
    words: (l, say) => [
      say.cell('number'),
      say.cell('customerName'),
      word(say, 'promised', say.cell('due')),
      late(l, say),
    ],
  },
};

const AGE = ['notDue', 'd30', 'd60', 'd90', 'over'] as const;
const salesDebt: TabSpec = {
  key: 'sales-debt',
  path: '/sales/reports/debt',
  periodic: true,
  filters: [filter('customer', 'customers', 'customer', 'customerName')],
  groups: [NONE],
  leaf: (fact) => str(fact.customer),
  figures: (facts) => {
    const aged = (fact: Fact) => fact.aged === true;
    const books = (fact: Fact) => fact.aged !== true;
    return {
      name: facts.every((fact) => fact.customer === facts[0].customer)
        ? str(facts[0].customerName)
        : null,
      opening: sum(facts, 'opening', books),
      sales: sum(facts, 'sales', books),
      paid: sum(facts, 'paid', books),
      owed: sum(facts, 'owed', books),
      ...Object.fromEntries(AGE.map((id) => [id, sum(facts, id, aged)])),
      limit: facts.every((fact) => fact.customer === facts[0].customer)
        ? num(facts[0].limit) || null
        : null,
    };
  },
  columns: (ctx) => {
    const late = ctx.t('reportsUi.groupHead.overdue');
    const aged = ctx.data.rows.some((fact) => fact.aged === true);
    return [
      {
        ...nameColumn('customer', (l) => ({
          type: 'ledger',
          id: str(l.first.customer),
        })),
        width: 184,
      },
      col('opening', 'money', {
        group: spanTitle(ctx),
        total: true,
        drill: true,
      }),
      col('sales', 'money', {
        group: spanTitle(ctx),
        total: true,
        drill: true,
      }),
      col('paid', 'money', { group: spanTitle(ctx), total: true, drill: true }),
      col('owed', 'money', {
        group: spanTitle(ctx),
        total: true,
        bar: true,
        drill: true,
      }),
      ...(aged
        ? [
            col('notDue', 'money', { total: true, drill: true }),
            ...(['d30', 'd60', 'd90', 'over'] as const).map((id) =>
              col(id, 'money', {
                group: late,
                minWidth: 96,
                total: true,
                drill: true,
                tone: (l) => (num(l.v[id]) > 0 ? 'bad' : undefined),
              }),
            ),
          ]
        : []),
      col('limit', 'money', {
        hidden: true,
        tone: (l) =>
          num(l.v.limit) > 0 && num(l.v.owed) > num(l.v.limit)
            ? 'bad'
            : undefined,
      }),
    ];
  },
  sort: { id: 'owed', desc: true },
  count: 'customers',
  card: {
    main: 'owed',
    words: (_l, say) => [
      word(say, 'opening', say.cell('opening')),
      word(say, 'sold', say.cell('sales')),
      word(say, 'paid', say.cell('paid')),
    ],
  },
};

/* ---------------------------------------------------------------------------------------------------------- Mua hàng */

const supplierLink = (l: Line) =>
  l.v.supplierName
    ? { type: 'supplier', id: str(l.first.supplier) }
    : undefined;

const buyingMoney: TabSpec = {
  key: 'buying-money',
  path: '/purchasing/reports/money',
  periodic: true,
  filters: [
    filter('itemGroup', 'itemGroups', 'group'),
    filter('supplier', 'suppliers', 'supplier', 'supplierName'),
  ],
  groups: [
    by('supplier', 'supplier', 'supplier', 'supplierName'),
    by('group', 'itemGroup', 'group'),
    by('item', 'item', 'item', 'name'),
    NONE,
    by('month', 'month', 'month'),
  ],
  // One row for each item on each invoice, as the person reads a bill.
  leaf: (fact) => `${str(fact.item)}|${str(fact.doc)}`,
  figures: (facts) => {
    const qty = qtySum(facts, 'qty');
    const amount = sumKnown(facts, 'amount');
    const newest = latest(facts, 'date');
    const oneItem = facts.every((fact) => fact.item === facts[0].item);
    const price = oneItem && qty && amount !== null ? amount / qty : null;
    const previous = oneItem
      ? ((newest.previous as number | null) ?? null)
      : null;
    return {
      ...head(facts),
      qty,
      price,
      amount,
      share: null,
      previous,
      change:
        price !== null && previous
          ? (price - previous) / previous
          : oneItem && previous === null
            ? Number.MAX_SAFE_INTEGER
            : null,
      number: oneItem ? str(newest.number) : null,
      date: oneItem ? str(newest.date) : null,
      docId: str(newest.doc),
    };
  },
  columns: (ctx) => {
    const group = spanTitle(ctx);
    const last = ctx.t('reportsUi.groupHead.previous');
    const docs = ctx.t('reportsUi.groupHead.documents');
    return [
      nameColumn(),
      uomColumn,
      col('qty', 'number', { group, drill: true }),
      col('price', 'money', { title: 'reportsUi.col.unitPrice', group }),
      col('amount', 'money', {
        title: 'reportsUi.col.lineAmount',
        group,
        total: true,
        bar: true,
        drill: true,
      }),
      col('share', 'percent', { group, total: true }),
      col('previous', 'money', {
        title: 'reportsUi.col.unitPrice',
        group: last,
      }),
      col('change', 'change', {
        group: last,
        tone: (l) =>
          l.v.change === Number.MAX_SAFE_INTEGER || !l.v.change
            ? 'muted'
            : num(l.v.change) > 0
              ? 'bad'
              : 'good',
        text: (l) =>
          l.v.change === Number.MAX_SAFE_INTEGER
            ? ctx.t('reportsUi.change.first')
            : undefined,
      }),
      col('number', 'doc', {
        title: 'reportsUi.col.invoice',
        group: docs,
        width: 140,
        link: (l) =>
          l.v.number
            ? { type: 'purchaseInvoice', id: str(l.v.docId) }
            : undefined,
      }),
      col('date', 'date', { group: docs }),
    ];
  },
  sort: { id: 'amount', desc: true },
  count: 'lines',
  groupCount: 'items',
  card: {
    main: 'amount',
    words: (_l, say) => [
      say.qty('qty'),
      word(say, 'price', say.cell('price')),
      say.cell('number'),
    ],
  },
};

const openLines = (
  key: string,
  path: string,
  docTitle: string,
  done: string,
  dueTitle: string,
  actionName: string,
  to: (doc: string) => string,
  withValue: boolean,
  people: 'supplier' | 'requester',
): TabSpec => ({
  key,
  path,
  filters:
    people === 'supplier'
      ? [filter('supplier', 'suppliers', 'supplier', 'supplierName')]
      : [filter('requester', 'requesters', 'requester')],
  groups: [
    NONE,
    by('doc', docTitle, 'doc', 'number'),
    ...(people === 'supplier'
      ? [by('supplier', 'supplier', 'supplier', 'supplierName')]
      : [by('requester', 'requester', 'requester')]),
    by('item', 'item', 'item', 'name'),
    by('due', 'due', 'due'),
  ],
  figures: (facts) => ({
    ...head(facts),
    qty: qtySum(facts, 'qty'),
    done: qtySum(facts, 'done'),
    left: qtySum(facts, 'left'),
    late: agreed(facts, 'late'),
    value: sumKnown(facts, 'value'),
  }),
  columns: (ctx) => [
    nameColumn(),
    uomColumn,
    docColumn(docTitle),
    ...(people === 'supplier'
      ? [
          col('supplierName', 'text', {
            title: 'reportsUi.col.supplier',
            width: 170,
            spill: true,
            link: supplierLink,
          }),
        ]
      : []),
    col('qty', 'number', {
      title: `reportsUi.col.${people === 'supplier' ? 'ordered' : 'needed'}`,
    }),
    col('done', 'number', {
      title: `reportsUi.col.${done}`,
      hidden: people === 'supplier',
    }),
    col('left', 'number', {
      title: `reportsUi.col.${people === 'supplier' ? 'left' : 'toOrder'}`,
      total: true,
    }),
    col('due', 'date', { title: `reportsUi.col.${dueTitle}`, tone: lateTone }),
    lateColumn(ctx.t),
    ...(people === 'requester'
      ? [col('requester', 'text', { width: 160 })]
      : []),
    ...(withValue && ctx.data.can.money
      ? [
          col('value', 'money', {
            title: 'reportsUi.col.valueLeft',
            total: true,
            bar: true,
          }),
        ]
      : []),
    ...action(ctx.t, actionName, ctx.data.can.create, (l) =>
      to(encodeURIComponent(str(l.first.doc))),
    ),
  ],
  sort: { id: 'due', desc: false },
  count: 'lines',
  card: {
    main: 'left',
    words: (l, say) => [
      say.cell('number'),
      say.cell(people === 'supplier' ? 'supplierName' : 'requester'),
      word(say, people === 'supplier' ? 'promised' : 'needed', say.cell('due')),
      late(l, say),
    ],
  },
});

const buyingIncoming = openLines(
  'buying-incoming',
  '/purchasing/reports/incoming',
  'order',
  'received',
  'arrivalDue',
  'receive',
  (doc) => `/purchasing/purchase-receipts/new?source=purchaseOrder:${doc}`,
  true,
  'supplier',
);
const buyingRequests = openLines(
  'buying-requests',
  '/purchasing/reports/requests',
  'request',
  'orderedSoFar',
  'needDate',
  'order',
  (doc) => `/purchasing/purchase-orders/new?source=materialRequest:${doc}`,
  false,
  'requester',
);

const buyingUnbilled: TabSpec = {
  key: 'buying-unbilled',
  path: '/purchasing/reports/unbilled',
  filters: [filter('supplier', 'suppliers', 'supplier', 'supplierName')],
  groups: [
    NONE,
    by('doc', 'receipt', 'doc', 'number'),
    by('supplier', 'supplier', 'supplier', 'supplierName'),
    by('item', 'item', 'item', 'name'),
  ],
  figures: (facts) => ({
    ...head(facts),
    qty: qtySum(facts, 'qty'),
    done: qtySum(facts, 'done'),
    left: qtySum(facts, 'left'),
    value: sumKnown(facts, 'value'),
    waited: facts.length === 1 ? num(facts[0].waited) : null,
  }),
  columns: (ctx) => [
    nameColumn(),
    uomColumn,
    docColumn('receipt'),
    col('supplierName', 'text', {
      title: 'reportsUi.col.supplier',
      width: 170,
      spill: true,
      link: supplierLink,
    }),
    col('qty', 'number', { title: 'reportsUi.col.received' }),
    col('done', 'number', { title: 'reportsUi.col.billed', hidden: true }),
    col('left', 'number', { total: true }),
    ...(ctx.data.can.money
      ? [col('value', 'money', { total: true, bar: true })]
      : []),
    col('date', 'date', { title: 'reportsUi.col.receivedDate' }),
    col('waited', 'days', {
      text: (l) =>
        l.v.waited === null
          ? ''
          : ctx.t('reportsUi.days.count', { count: num(l.v.waited) }),
    }),
    ...action(ctx.t, 'bill', ctx.data.can.create, (l) =>
      l.first.docType === 'purchaseReceipt'
        ? `/purchasing/purchase-invoices/new?receipt=${encodeURIComponent(str(l.first.doc))}`
        : undefined,
    ),
  ],
  sort: { id: 'date', desc: false },
  count: 'lines',
  card: {
    main: 'value',
    words: (_l, say) => [
      say.cell('number'),
      say.cell('supplierName'),
      word(say, 'unbilled', say.qty('left')),
      word(say, 'waited', say.cell('waited')),
    ],
  },
};

const buyingPrices: TabSpec = {
  key: 'buying-prices',
  path: '/purchasing/reports/prices',
  periodic: true,
  period: 'year',
  filters: [
    filter('item', 'items', 'item', 'name'),
    filter('supplier', 'suppliers', 'supplier', 'supplierName'),
    filter('itemGroup', 'itemGroups', 'group'),
  ],
  groups: [
    NONE,
    by('group', 'itemGroup', 'group'),
    by('supplier', 'supplier', 'supplier', 'supplierName'),
  ],
  only: (fact) => fact.purchase !== true,
  figures: (facts) => {
    const one = facts.length === 1;
    const get = (field: string): Value =>
      one ? ((facts[0][field] as Value) ?? null) : null;
    const price = get('price') as number | null;
    const previous = get('previous') as number | null;
    return {
      ...head(facts),
      price,
      previous,
      change: price !== null && previous ? (price - previous) / previous : null,
      low: get('low'),
      high: get('high'),
      average: get('average'),
      times: get('times'),
    };
  },
  columns: (ctx) => {
    const group = spanTitle(ctx);
    return [
      { ...nameColumn(), width: 200, drill: true, link: undefined },
      { ...uomColumn, width: 40 },
      col('price', 'money', { title: 'reportsUi.col.priceNow' }),
      col('previous', 'money', { title: 'reportsUi.col.priceBefore' }),
      col('change', 'change', {
        tone: (l) =>
          !l.v.change ? 'muted' : num(l.v.change) > 0 ? 'bad' : 'good',
      }),
      col('low', 'money', { group }),
      col('high', 'money', { group }),
      col('average', 'money', { group, hidden: true }),
      col('times', 'number', { group, drill: true }),
      col('supplierName', 'text', {
        title: 'reportsUi.col.lastSupplier',
        width: 140,
        link: supplierLink,
      }),
      col('date', 'date', { title: 'reportsUi.col.lastDate' }),
    ];
  },
  count: 'items',
  card: {
    main: 'price',
    words: (_l, say) => [
      word(say, 'before', say.cell('previous')),
      word(say, 'times', say.cell('times')),
      say.cell('supplierName'),
    ],
  },
};

/* --------------------------------------------------------------------------------------------------------------- Kho */

const stockValues = (facts: readonly Fact[]) => {
  const openValue = sumKnown(facts, 'openValue');
  const inValue = sumKnown(facts, 'inValue');
  const outValue = sumKnown(facts, 'outValue');
  const closeValue =
    openValue === null
      ? null
      : Math.round((openValue + num(inValue) - num(outValue)) * 100) / 100;
  const openQty = qtySum(facts, 'openQty');
  const inQty = qtySum(facts, 'inQty');
  const outQty = qtySum(facts, 'outQty');
  const closeQty =
    openQty === null
      ? null
      : Math.round((openQty + num(inQty) - num(outQty)) * 1e6) / 1e6;
  return {
    openQty,
    openValue,
    inQty,
    inValue,
    outQty,
    outValue,
    closeQty,
    closeValue,
  };
};

const stockSummary: TabSpec = {
  key: 'stock-summary',
  path: '/stock/reports/summary',
  periodic: true,
  filters: [
    {
      id: 'warehouse',
      all: 'reportsUi.all.warehouses',
      value: () => null,
      name: () => null,
      server: true,
    },
  ],
  groups: [
    by('group', 'itemGroup', 'group'),
    by('warehouse', 'warehouse', 'warehouse', 'warehouseName'),
    NONE,
  ],
  leaf: (fact) => str(fact.item),
  figures: (facts) => ({
    ...head(facts),
    ...stockValues(facts),
    low: facts.some((fact) => fact.low === true) ? 1 : 0,
  }),
  columns: (ctx) => {
    const money = ctx.data.can.money;
    const span = ctx.data.span;
    const groups = {
      open: ctx.t('reportsUi.groupHead.opening', {
        date: span ? ctx.day(span.from).slice(0, 5) : '',
      }),
      in: ctx.t('reportsUi.groupHead.in'),
      out: ctx.t('reportsUi.groupHead.out'),
      close: ctx.t('reportsUi.groupHead.closing', {
        date: span ? ctx.day(span.to).slice(0, 5) : '',
      }),
    };
    return [
      nameColumn(),
      uomColumn,
      ...(['open', 'in', 'out', 'close'] as const).flatMap((part) => {
        const drill = part !== 'open';
        return [
          col(`${part}Qty`, 'number', {
            title: 'reportsUi.col.qty',
            group: groups[part],
            drill,
            tone:
              part === 'close'
                ? (l: Line) => (l.v.low ? ('bad' as const) : undefined)
                : undefined,
          }),
          ...(money
            ? [
                col(`${part}Value`, 'money', {
                  title: 'reportsUi.col.value',
                  group: groups[part],
                  total: true,
                  drill,
                  bar: part === 'close',
                }),
              ]
            : []),
        ];
      }),
    ];
  },
  sort: { id: 'closeValue', desc: true },
  count: 'items',
  card: {
    main: 'closeValue',
    words: (_l, say) => [
      word(say, 'in', say.qty('inQty')),
      word(say, 'out', say.qty('outQty')),
      word(say, 'left', say.qty('closeQty')),
    ],
  },
};

const stockLedger: TabSpec = {
  key: 'stock-ledger',
  path: '/stock/reports/ledger',
  periodic: true,
  filters: [
    {
      id: 'item',
      all: 'reportsUi.all.items',
      value: () => null,
      name: () => null,
      server: true,
    },
    {
      id: 'warehouse',
      all: 'reportsUi.all.warehouses',
      value: () => null,
      name: () => null,
      server: true,
    },
  ],
  groups: [
    by('item', 'item', 'item', 'name'),
    NONE,
    by('warehouse', 'warehouse', 'warehouseName'),
    by('doc', 'voucher', 'doc', 'number'),
  ],
  figures: (facts) => ({
    ...head(facts),
    time:
      facts.length === 1 ? `${str(facts[0].date)} ${str(facts[0].time)}` : null,
    kind: facts.length === 1 ? str(facts[0].kind) : null,
    inQty: qtySum(facts, 'inQty'),
    outQty: qtySum(facts, 'outQty'),
    after: facts.length === 1 ? num(facts[0].after) : null,
    rate:
      facts.length === 1 ? ((facts[0].rate as number | null) ?? null) : null,
    amount: sumKnown(facts, 'amount'),
  }),
  columns: (ctx) => [
    col('time', 'date', {
      width: 130,
      pinned: true,
      text: (l) =>
        l.v.time ? `${ctx.day(str(l.first.date))} ${str(l.first.time)}` : '',
    }),
    docColumn('voucher'),
    col('name', 'name', {
      title: 'reportsUi.col.item',
      pinned: true,
      width: 220,
      link: (l) => ({ type: 'item', id: str(l.first.item) }),
    }),
    col('kind', 'text', {
      width: 150,
      text: (l) =>
        l.v.kind
          ? ctx.t(`reportsUi.kind.${str(l.v.kind)}`, {
              defaultValue: str(l.v.kind),
            })
          : '',
    }),
    col('party', 'text', { width: 200, hidden: true }),
    col('warehouseName', 'text', {
      title: 'reportsUi.col.warehouse',
      width: 160,
    }),
    uomColumn,
    col('inQty', 'number', { title: 'reportsUi.col.in', total: true }),
    col('outQty', 'number', { title: 'reportsUi.col.out', total: true }),
    col('after', 'number'),
    ...(ctx.data.can.money
      ? [
          col('rate', 'money', { title: 'reportsUi.col.unitPrice' }),
          col('amount', 'money', { title: 'reportsUi.col.value', total: true }),
        ]
      : []),
    col('batch', 'text', { width: 120, hidden: true }),
  ],
  count: 'lines',
  card: {
    main: 'after',
    words: (_l, say) => [
      say.cell('number'),
      say.cell('time'),
      word(say, 'in', say.qty('inQty')),
      word(say, 'out', say.qty('outQty')),
    ],
  },
};

const stockLots: TabSpec = {
  key: 'stock-lots',
  path: '/stock/reports/lots',
  filters: [
    filter('item', 'items', 'item', 'name'),
    {
      id: 'warehouse',
      all: 'reportsUi.all.warehouses',
      value: () => null,
      name: () => null,
      server: true,
    },
  ],
  groups: [
    NONE,
    by('item', 'item', 'item', 'name'),
    by('warehouse', 'warehouse', 'warehouseName'),
    by('group', 'itemGroup', 'group'),
  ],
  figures: (facts) => ({
    ...head(facts),
    qty: qtySum(facts, 'qty'),
    made: facts.length === 1 ? str(facts[0].made) || null : null,
    expiry: facts.length === 1 ? str(facts[0].expiry) || null : null,
    left:
      facts.length === 1 ? ((facts[0].left as number | null) ?? null) : null,
    value: sumKnown(facts, 'value'),
  }),
  columns: (ctx) => {
    const tone = (l: Line) =>
      l.v.left === null
        ? undefined
        : num(l.v.left) < 0
          ? ('bad' as const)
          : num(l.v.left) <= 30
            ? ('warn' as const)
            : undefined;
    return [
      col('batch', 'name', {
        pinned: true,
        width: 150,
        link: (l) => ({
          type: 'trace',
          id: `${str(l.first.item)}/${str(l.first.batch)}`,
        }),
      }),
      col('name', 'name', {
        title: 'reportsUi.col.item',
        pinned: true,
        width: 240,
        link: (l) => ({ type: 'item', id: str(l.first.item) }),
      }),
      col('warehouseName', 'text', {
        title: 'reportsUi.col.warehouse',
        width: 160,
      }),
      uomColumn,
      col('qty', 'number', { title: 'reportsUi.col.onHand', total: true }),
      col('made', 'date', { hidden: true }),
      col('expiry', 'date', { tone }),
      col('left', 'days', {
        title: 'reportsUi.col.daysLeft',
        tone,
        text: (l) =>
          l.v.left === null
            ? ''
            : num(l.v.left) < 0
              ? ctx.t('reportsUi.days.expired', { count: -num(l.v.left) })
              : ctx.t('reportsUi.days.left', { count: num(l.v.left) }),
      }),
      col('supplierName', 'text', {
        title: 'reportsUi.col.supplier',
        width: 200,
      }),
      ...(ctx.data.can.money
        ? [col('value', 'money', { total: true, bar: true })]
        : []),
    ];
  },
  count: 'lots',
  card: {
    main: 'qty',
    words: (l, say) => [
      say.cell('name'),
      word(say, 'expiry', say.cell('expiry')),
      num(l.v.left) < 0
        ? { text: say.cell('left').toLocaleLowerCase(), tone: 'bad' as const }
        : say.cell('left').toLocaleLowerCase(),
    ],
  },
};

const stockLow: TabSpec = {
  key: 'stock-low',
  path: '/stock/reports/low',
  filters: [
    {
      id: 'warehouse',
      all: 'reportsUi.all.warehouses',
      value: () => null,
      name: () => null,
      server: true,
    },
  ],
  groups: [
    NONE,
    by('warehouse', 'warehouse', 'warehouseName'),
    by('group', 'itemGroup', 'group'),
    by('supplier', 'supplier', 'supplierName'),
  ],
  figures: (facts) => {
    const one = facts.length === 1;
    const get = (field: string): Value =>
      one ? ((facts[0][field] as Value) ?? null) : null;
    return {
      ...head(facts),
      qty: qtySum(facts, 'qty'),
      min: get('min'),
      max: get('max'),
      coming: qtySum(facts, 'coming'),
      need: qtySum(facts, 'need'),
      cover: get('cover'),
      requestNumber: get('requestNumber'),
      draftQty: get('draftQty'),
    };
  },
  columns: (ctx) => [
    nameColumn(),
    col('warehouseName', 'text', {
      title: 'reportsUi.col.warehouse',
      width: 160,
    }),
    uomColumn,
    col('qty', 'number', {
      title: 'reportsUi.col.onHand',
      tone: () => 'bad',
      zero: true,
    }),
    col('min', 'number'),
    col('max', 'number'),
    col('coming', 'number'),
    col('need', 'number', {
      tone: (l) =>
        l.facts.length === 1 && l.first.draftQty
          ? ('draft' as const)
          : undefined,
      text: (l) =>
        l.facts.length === 1 && l.first.draftQty
          ? ctx.t('reportsUi.draftOf', {
              qty: ctx.number(num(l.first.draftQty)),
              number: str(l.first.draftNumber) || ctx.t('reportsUi.machine'),
            })
          : l.facts.length === 1 && !num(l.v.need) && l.first.requested
            ? l.v.requestNumber
              ? ctx.t('reportsUi.askedAs', { number: str(l.v.requestNumber) })
              : ctx.t('reportsUi.asked')
            : undefined,
    }),
    col('cover', 'days', {
      hidden: true,
      text: (l) =>
        l.v.cover === null
          ? ''
          : ctx.t('reportsUi.days.count', { count: num(l.v.cover) }),
    }),
    col('supplierName', 'text', {
      title: 'reportsUi.col.lastSupplier',
      width: 160,
      hidden: true,
    }),
    ...(ctx.data.can.create
      ? [
          col('actions', 'action', {
            title: 'reportsUi.col.action',
            width: 140,
            // Something already asked for is opened, never invited a second time.
            action: (l) =>
              l.first.draftDoc
                ? {
                    label: ctx.t('reportsUi.action.openDraft'),
                    to: `/purchasing/material-requests/${encodeURIComponent(str(l.first.draftDoc))}`,
                  }
                : l.first.requestDoc
                  ? {
                      label: ctx.t('reportsUi.action.openRequest'),
                      to: `/purchasing/material-requests/${encodeURIComponent(str(l.first.requestDoc))}`,
                    }
                  : !l.first.requested && num(l.v.need) > 0
                    ? {
                        label: ctx.t('reportsUi.action.request'),
                        // The form starts with this row: its item, what is still to buy and its warehouse.
                        to: `/purchasing/material-requests/new?${new URLSearchParams({ item: str(l.first.item), qty: String(num(l.v.need)), warehouse: str(l.first.warehouse ?? str(l.first.line).split('|')[1]) })}`,
                      }
                    : undefined,
          }),
        ]
      : []),
  ],
  count: 'items',
  card: {
    main: 'qty',
    words: (l, say) => [
      say.cell('warehouseName'),
      word(say, 'min', say.qty('min')),
      num(l.v.need) > 0 && !l.first.draftQty
        ? word(say, 'need', say.qty('need'))
        : null,
    ],
    // "Đã yêu cầu YCVT-2026-00039" keeps its capitals and stands beside its button (#235).
    note: (l, say) =>
      num(l.v.need) > 0 && !l.first.draftQty ? null : say.cell('need') || null,
    noteTone: (l) => (l.first.draftQty ? 'draft' : undefined),
  },
};

/* ---------------------------------------------------------------------------------------------------------- Sản xuất */

const mfgOpen: TabSpec = {
  key: 'mfg-open',
  path: '/manufacturing/reports/open',
  filters: [
    filter('station', 'stations', 'station'),
    filter('due', 'dues', 'dueBand', 'dueBandName'),
  ],
  groups: [
    by('group', 'itemGroup', 'group'),
    NONE,
    by('customer', 'customer', 'customerName'),
    by('station', 'station', 'station'),
  ],
  figures: (facts) => {
    const one = facts.length === 1;
    const get = (field: string): Value =>
      one ? ((facts[0][field] as Value) ?? null) : null;
    return {
      ...head(facts),
      qty: qtySum(facts, 'qty'),
      received: qtySum(facts, 'received'),
      percent: one ? num(facts[0].percent) / 100 : null,
      operation: get('operation'),
      left: one ? get('left') : null,
    };
  },
  columns: (ctx) => {
    const order = ctx.t('reportsUi.groupHead.order');
    const qty = ctx.t('reportsUi.groupHead.qty');
    const progress = ctx.t('reportsUi.groupHead.progress');
    const due = ctx.t('reportsUi.groupHead.due');
    // A group line and the total count the late orders, even when they hold one order.
    const whole = (l: Line) => l.key === 'total' || l.key.startsWith('g\u0001');
    const lateOnes = (l: Line) =>
      l.facts.filter((fact) => num(fact.left) < 0).length;
    const tone = (l: Line) =>
      whole(l)
        ? lateOnes(l)
          ? ('bad' as const)
          : undefined
        : l.v.left === null
          ? undefined
          : num(l.v.left) < 0
            ? ('bad' as const)
            : num(l.v.left) <= 7
              ? ('warn' as const)
              : undefined;
    return [
      { ...nameColumn(), width: 220 },
      { ...docColumn('workOrderNumber'), group: order, width: 126 },
      col('customerName', 'text', {
        title: 'reportsUi.col.forWhom',
        group: order,
        width: 130,
        text: (l) =>
          l.facts.length === 1 && !l.v.customerName
            ? ctx.t('reportsUi.forStock')
            : undefined,
      }),
      { ...uomColumn, group: qty, width: 40 },
      col('qty', 'number', { title: 'reportsUi.col.toMake', group: qty }),
      col('received', 'number', {
        title: 'reportsUi.col.stockedIn',
        group: qty,
        hidden: true,
      }),
      col('percent', 'percent', {
        title: 'reportsUi.col.done',
        group: progress,
        bar: true,
      }),
      col('operation', 'text', {
        group: progress,
        width: 140,
        text: (l) =>
          l.facts.length === 1 && l.first.paused && l.v.operation
            ? ctx.t('reportsUi.paused', { name: str(l.v.operation) })
            : undefined,
      }),
      col('due', 'date', { title: 'reportsUi.col.finishDue', group: due }),
      col('left', 'days', {
        title: 'reportsUi.col.left',
        group: due,
        total: true,
        tone,
        text: (l) =>
          whole(l)
            ? lateOnes(l)
              ? ctx.t('reportsUi.lateOrders', { count: lateOnes(l) })
              : ''
            : l.v.left === null
              ? ''
              : num(l.v.left) < 0
                ? ctx.t('reportsUi.days.late', { count: -num(l.v.left) })
                : ctx.t('reportsUi.days.count', { count: num(l.v.left) }),
      }),
    ];
  },
  sort: { id: 'left', desc: false },
  count: 'orders',
  card: {
    main: 'percent',
    words: (l, say) => [
      say.cell('number'),
      say.cell('operation'),
      word(say, 'finish', say.cell('due')),
      num(l.v.left) < 0
        ? { text: say.cell('left').toLocaleLowerCase(), tone: 'bad' as const }
        : say.cell('left'),
    ],
  },
};

const mfgOutput: TabSpec = {
  key: 'mfg-output',
  path: '/manufacturing/reports/output',
  periodic: true,
  groups: [
    by('group', 'itemGroup', 'group'),
    by('operation', 'operation', 'operation'),
    by('station', 'station', 'station'),
    by('worker', 'worker', 'worker'),
    NONE,
  ],
  leaf: (fact) => str(fact.item),
  figures: (facts) => {
    // An item passes every operation, so what it made is counted at the last one unless the rows are by operation.
    const oneStep = facts.every(
      (fact) => fact.operation === facts[0].operation,
    );
    const made = (rows: readonly Fact[]) =>
      qtySum(rows, 'made', (fact) => oneStep || fact.final === true);
    const now = facts.filter(current);
    const then = facts.filter(earlier);
    const madeNow = now.length ? made(now) : 0;
    const loss = qtySum(facts, 'loss', current);
    const madeBefore = then.length ? made(then) : 0;
    const lossBefore = qtySum(facts, 'loss', earlier);
    return {
      ...head(facts),
      made: madeNow,
      loss,
      lossRate: ratio(loss, num(madeNow) + num(loss)),
      received: qtySum(facts, 'received', current),
      beforeMade: madeBefore,
      beforeLossRate: ratio(lossBefore, num(madeBefore) + num(lossBefore)),
    };
  },
  columns: (ctx) => [
    nameColumn(),
    uomColumn,
    col('made', 'number', {
      title: 'reportsUi.col.produced',
      group: spanTitle(ctx),
      bar: true,
      drill: true,
    }),
    col('loss', 'number', {
      group: spanTitle(ctx),
      drill: true,
      tone: (l) => (num(l.v.loss) > 0 ? 'bad' : undefined),
    }),
    col('lossRate', 'percent', { group: spanTitle(ctx), total: true }),
    col('received', 'number', {
      title: 'reportsUi.col.stockedIn',
      group: spanTitle(ctx),
      drill: true,
    }),
    col('beforeMade', 'number', {
      title: 'reportsUi.col.produced',
      group: beforeTitle(ctx),
      drill: true,
    }),
    col('beforeLossRate', 'percent', {
      title: 'reportsUi.col.lossRate',
      group: beforeTitle(ctx),
      total: true,
    }),
  ],
  sort: { id: 'made', desc: true },
  count: 'items',
  card: {
    main: 'made',
    words: (_l, say) => [
      word(say, 'loss', say.qty('loss')),
      word(say, 'lossRate', say.cell('lossRate')),
      word(say, 'received', say.qty('received')),
    ],
  },
};

const mfgMaterial: TabSpec = {
  key: 'mfg-material',
  path: '/manufacturing/reports/material',
  periodic: true,
  groups: [
    by('item', 'material', 'item', 'name'),
    by('doc', 'workOrder', 'doc', 'number'),
    by('product', 'product', 'product'),
  ],
  leaf: (fact, group) =>
    group === 'item' ? str(fact.doc) + str(fact.line) : str(fact.item),
  figures: (facts) => {
    const standard = qtySum(facts, 'standard');
    const actual = qtySum(facts, 'actual');
    const diff =
      standard === null || actual === null
        ? null
        : Math.round((actual - standard) * 1e3) / 1e3;
    return {
      ...head(facts),
      product: facts.every((fact) => fact.product === facts[0].product)
        ? str(facts[0].product)
        : null,
      standard,
      actual,
      diff,
      diffRate: ratio(diff, standard),
      diffAmount: sumKnown(facts, 'diffAmount'),
    };
  },
  columns: (ctx) => {
    const tone = (field: string) => (l: Line) =>
      num(l.v[field]) > 0 ? ('bad' as const) : undefined;
    return [
      nameColumn('material'),
      uomColumn,
      docColumn('workOrder'),
      col('product', 'text', { width: 220 }),
      // Added up on a group line only where one unit runs through it (`qtySum` answers nothing otherwise).
      col('standard', 'number', { total: true }),
      col('actual', 'number', { total: true }),
      col('diff', 'number', { total: true, tone: tone('diff') }),
      col('diffRate', 'percent', { total: true, tone: tone('diff') }),
      ...(ctx.data.can.money
        ? [
            col('diffAmount', 'money', {
              total: true,
              tone: tone('diffAmount'),
            }),
          ]
        : []),
    ];
  },
  count: 'lines',
  card: {
    main: 'diff',
    words: (_l, say) => [
      word(say, 'standard', say.qty('standard')),
      word(say, 'actual', say.qty('actual')),
      say.cell('number'),
    ],
  },
};

const mfgMachine: TabSpec = {
  key: 'mfg-machine',
  path: '/manufacturing/reports/machine',
  periodic: true,
  groups: [
    NONE,
    by('station', 'station', 'station'),
    by('operation', 'operation', 'operation'),
  ],
  leaf: (fact, group) =>
    str(group === 'station' ? fact.operation : fact.station),
  figures: (facts) => {
    const minutes = sum(facts, 'minutes');
    const standard = sum(facts, 'standard');
    return {
      ...head(facts),
      name: facts.every((fact) => fact.station === facts[0].station)
        ? str(facts[0].station) || '—'
        : str(facts[0].operation),
      cards: new Set(facts.map((fact) => fact.doc)).size,
      hours: Math.round((minutes / 60) * 100) / 100,
      standardHours: Math.round((standard / 60) * 100) / 100,
      diff: Math.round(((minutes - standard) / 60) * 100) / 100,
      made: qtySum(facts, 'made'),
      loss: qtySum(facts, 'loss'),
    };
  },
  columns: () => [
    col('name', 'name', {
      title: 'reportsUi.col.station',
      pinned: true,
      width: 240,
    }),
    col('cards', 'number', { total: true, drill: true }),
    col('hours', 'number', { total: true, bar: true, drill: true }),
    col('standardHours', 'number', { total: true }),
    col('diff', 'number', {
      total: true,
      tone: (l) => (num(l.v.diff) > 0 ? 'bad' : undefined),
    }),
    uomColumn,
    col('made', 'number', { title: 'reportsUi.col.produced' }),
    col('loss', 'number', {
      tone: (l) => (num(l.v.loss) > 0 ? 'bad' : undefined),
    }),
  ],
  sort: { id: 'hours', desc: true },
  count: 'stations',
  card: {
    main: 'hours',
    words: (_l, say) => [
      word(say, 'cards', say.cell('cards')),
      word(say, 'standardHours', say.cell('standardHours')),
      word(say, 'made', say.qty('made')),
    ],
  },
};

/* ------------------------------------------------------------------------------------------------------------ Tài sản */

const assetsPlace: TabSpec = {
  key: 'assets-place',
  path: '/fixed-assets/reports/equipment',
  filters: [
    filter('holder', 'holders', 'holder'),
    filter('status', 'statuses', 'status', 'statusName'),
  ],
  groups: [
    by('place', 'place', 'place'),
    by('holder', 'holder', 'holder'),
    by('category', 'category', 'category'),
    by('status', 'status', 'status', 'statusName'),
    NONE,
  ],
  figures: (facts) => {
    const one = facts.length === 1;
    const get = (field: string): Value =>
      one ? ((facts[0][field] as Value) ?? null) : null;
    return {
      name: get('name'),
      number: get('number'),
      serial: get('serial'),
      holder: get('holder'),
      station: get('station'),
      status: get('status'),
      bought: get('bought'),
      age: get('age'),
    };
  },
  columns: (ctx) => {
    const who = ctx.t('reportsUi.groupHead.identity');
    const use = ctx.t('reportsUi.groupHead.use');
    const age = ctx.t('reportsUi.groupHead.age');
    return [
      nameColumn('equipment', (l) => ({ type: 'asset', id: str(l.first.doc) })),
      { ...docColumn('code'), group: who },
      col('serial', 'text', { group: who, width: 120 }),
      col('holder', 'text', { group: use, width: 160 }),
      col('station', 'text', { group: use, width: 200 }),
      col('status', 'status', {
        group: use,
        width: 110,
        text: (l) =>
          l.v.status
            ? ctx.t(`reportsUi.assetStatus.${str(l.v.status)}`, {
                defaultValue: str(l.v.status),
              })
            : '',
        tone: (l) =>
          l.v.status === 'submitted'
            ? 'good'
            : l.v.status === 'outOfOrder'
              ? 'bad'
              : 'muted',
      }),
      col('bought', 'date', { group: age }),
      col('age', 'number', {
        group: age,
        bar: true,
        text: (l) =>
          l.v.age === null
            ? ''
            : ctx.t('reportsUi.years', {
                count: num(l.v.age),
                n: ctx.years(num(l.v.age)),
              }),
      }),
    ];
  },
  count: 'equipment',
  card: {
    main: 'status',
    words: (_l, say) => [
      say.cell('number'),
      say.cell('holder'),
      say.cell('station'),
    ],
  },
};

export const SPECS: Readonly<Record<string, TabSpec>> = Object.fromEntries(
  [
    salesProfit,
    salesOrders,
    salesDebt,
    buyingMoney,
    buyingIncoming,
    buyingRequests,
    buyingUnbilled,
    buyingPrices,
    stockSummary,
    stockLedger,
    stockLots,
    stockLow,
    mfgOpen,
    mfgOutput,
    mfgMaterial,
    mfgMachine,
    assetsPlace,
  ].map((spec) => [spec.key, spec]),
);
