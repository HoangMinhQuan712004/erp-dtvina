/** What DT Vina adds to the forms of the core: what is filled in for the person, and what the screens say. */
import { describe, expect, it } from 'vitest';

import type { DocumentTypeDescription } from '../../client/components/document-list.js';
import enUS from '../../client/locales/en-US.js';
import viVN from '../../client/locales/vi-VN.js';
import zhCN from '../../client/locales/zh-CN.js';
import {
  activitiesShown,
  customerFigures,
  minutesIn,
  minutesOf,
  nextKind,
  outcomeInput,
  outcomeProblem,
  usualNextDay,
  weekDays,
} from '../../client/project/dtvina/activity/model.js';
import { withAmount } from '../../client/project/dtvina/cash/follow-amount.js';
import { typedCells } from '../../client/project/dtvina/contract/model.js';
import { contractSheet } from '../../client/project/dtvina/contract/excel.js';
import {
  contractsShown,
  sumOf,
  type ContractRow,
} from '../../client/project/dtvina/contract/money.js';
import { REFUSALS } from '../../client/project/dtvina/locales/plain-errors.js';
import { plainWords } from '../../client/project/dtvina/locales/plain-words.js';
import {
  quotationsOf,
  type OpenQuotation,
} from '../../client/project/dtvina/order/quotations.js';
import {
  byMonth,
  pareto,
  picked,
  SEVERAL,
  sumOf as piecesIn,
  tally,
  totalsOf,
  type ReportedDefect,
} from '../../client/project/dtvina/quality/report-model.js';
import {
  filtered,
  type OnHand,
} from '../../client/project/dtvina/stock/model.js';
import { pickedFirst } from '../../client/project/dtvina/work-order/first-picks.js';
import type { Activity } from '../../server/project/dtvina/activity/kinds.js';

describe('the calendar', () => {
  const work = (id: string, values: Partial<Activity>): Activity => ({
    id,
    code: `LH-${id}`,
    customerId: 'c',
    customerName: 'Cơ khí Hòa Bình',
    salesUserId: 'u',
    salesUserName: 'Lan',
    kind: 'meeting',
    day: '2026-12-20',
    time: '09:00',
    minutes: 30,
    place: null,
    content: 'Gặp phòng mua hàng',
    status: 'done',
    result: null,
    nextStep: null,
    nextDay: null,
    papers: { quotation: null, salesOrder: null, contract: null },
    files: [],
    canEdit: true,
    canPlan: true,
    ...values,
  });
  const today = '2026-12-31';

  it('has weeks from Monday, over the end of a year too', () => {
    expect(weekDays('2026-12-31')).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ]);
    // A Sunday belongs to the week before it.
    expect(weekDays('2027-01-03')[0]).toBe('2026-12-28');
    expect(usualNextDay('2026-12-27')).toBe('2027-01-04');
    expect(usualNextDay('2026-12-31')).toBe('2027-01-07');
  });

  it('reads the kind of the next appointment from the next step', () => {
    expect(nextKind('Gọi lại hỏi về báo giá', 'meeting')).toBe('call');
    expect(nextKind('Gửi báo giá điều chỉnh', 'meeting')).toBe('quote');
    expect(nextKind('Gửi hồ sơ năng lực', 'call')).toBe('email');
    expect(nextKind('Chờ khách trả lời', 'quote')).toBe('call');
    expect(nextKind('Chờ khách trả lời', 'survey')).toBe('survey');
  });

  it('makes the next appointment only from a step and a day still to come', () => {
    const draft = {
      result: 'Xong',
      nextStep: ' Gọi lại ',
      nextDay: '2027-01-07',
      follow: true,
    };
    const held = { kind: 'meeting', time: '09:00' } as const;
    expect(outcomeInput(draft, held, true)).toEqual({
      nextStep: 'Gọi lại',
      nextDay: '2027-01-07',
      next: { kind: 'call', day: '2027-01-07', time: '09:00' },
    });
    expect(outcomeInput(draft, held, false).next).toBeNull();
    expect(
      outcomeInput({ ...draft, follow: false }, held, true).next,
    ).toBeNull();
    expect(outcomeInput({ ...draft, nextDay: '' }, held, true).next).toBeNull();
    expect(outcomeProblem(draft, true, today)).toBeUndefined();
    expect(outcomeProblem({ ...draft, nextStep: ' ' }, true, today)).toBe(
      'step',
    );
    expect(
      outcomeProblem({ ...draft, nextDay: '2026-12-30' }, true, today),
    ).toBe('past');
    expect(
      outcomeProblem({ ...draft, nextStep: '', follow: false }, true, today),
    ).toBeUndefined();
  });

  it('takes whole minutes or none', () => {
    expect(['', '45', '4', '1441', '7,5', 'x'].map(minutesOf)).toEqual([
      null,
      45,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('says how often a customer was dealt with, last met and is met next', () => {
    const rows = [
      work('1', { day: '2026-11-30' }),
      work('2', { day: '2026-12-01', kind: 'call' }),
      work('3', { day: '2026-12-30', kind: 'email' }),
      work('4', { day: '2026-12-29', status: 'cancelled' }),
      work('5', { day: '2027-01-09', status: 'planned' }),
      work('6', { day: '2027-01-05', status: 'planned' }),
      work('7', { day: '2026-12-15', status: 'planned' }),
    ];
    expect(customerFigures(rows, today)).toMatchObject({
      times: 2,
      met: '2026-11-30',
      longAgo: true,
      next: { id: '6' },
    });
    expect(
      customerFigures([work('8', { day: '2026-12-01' })], today).longAgo,
    ).toBe(false);
    expect(customerFigures([], today)).toEqual({
      times: 0,
      met: null,
      longAgo: true,
      next: null,
    });
  });

  it('finds without accents, and a plan nobody updated is no plan to come', () => {
    const rows = [
      work('1', { status: 'planned', day: '2026-12-30' }),
      work('2', { status: 'planned', day: '2027-01-02' }),
      work('3', { content: 'Khảo sát máy cắt', minutes: 90 }),
      work('4', { status: 'cancelled', minutes: 60 }),
    ];
    const none = { kind: '', person: '', standing: '', q: '' };
    const found = (filter: Partial<typeof none>): string[] =>
      activitiesShown(rows, { ...none, ...filter }, today).map(({ id }) => id);
    expect(found({})).toEqual(['1', '2', '3', '4']);
    expect(found({ standing: 'late' })).toEqual(['1']);
    expect(found({ standing: 'planned' })).toEqual(['2']);
    expect(found({ q: 'khao sat' })).toEqual(['3']);
    expect(found({ q: 'lh-2' })).toEqual(['2']);
    expect(minutesIn(rows)).toBe(150);
  });
});

describe('the report of defects', () => {
  const defect = (
    id: string,
    values: Partial<ReportedDefect>,
  ): ReportedDefect => ({
    id,
    inspectionId: `i${id}`,
    inspectionNumber: `KCS-${id}`,
    inspectedOn: '2026-12-10',
    workOrderId: 'w',
    workOrderNumber: 'LSX-1',
    itemId: 'gear',
    itemName: 'Bánh răng',
    operationId: null,
    operationName: '',
    kind: 'spec',
    qty: 1,
    note: '',
    waiting: false,
    customers: [],
    ...values,
  });
  const HOA = { id: 'h', name: 'Hòa Bình' };
  const defects = [
    defect('1', { qty: 70, waiting: true, customers: [HOA] }),
    defect('2', { qty: 15, kind: 'broken', inspectedOn: '2026-10-02' }),
    defect('3', { qty: 15, kind: 'dirty', itemId: 'axle', itemName: 'Trục' }),
    // Days, not pieces; of the first inspection.
    defect('4', {
      qty: 40,
      kind: 'overdue',
      inspectionId: 'i1',
      waiting: true,
    }),
    defect('5', {
      qty: 10,
      customers: [HOA, { id: 'l', name: 'Long' }],
    }),
  ];
  const report = {
    defects,
    withCustomers: true,
    more: false,
    made: 890,
    blocked: [],
  };

  it('never adds the days of a late one to the pieces', () => {
    expect(piecesIn(defects)).toBe(110);
    expect(totalsOf(report)).toEqual({
      cases: 4,
      waiting: 1,
      pieces: 110,
      rate: 0.11,
      late: 1,
    });
    // Everything found bad and nothing good came in: all of it, never more.
    expect(totalsOf({ ...report, made: 0 }).rate).toBe(1);
    expect(totalsOf({ ...report, defects: [], made: 0 }).rate).toBeNull();
    expect(totalsOf({ ...report, defects: [] }).rate).toBe(0);
    expect(totalsOf({ ...report, made: null }).rate).toBeNull();
  });

  it('marks the kinds that make up the first 80 percent', () => {
    expect(
      pareto(defects).map(({ id, qty, first }) => [id, qty, first]),
    ).toEqual([
      ['spec', 80, true],
      ['broken', 15, true],
      ['dirty', 15, false],
    ]);
    expect(pareto(defects)[2].upTo).toBe(1);
    expect(pareto([])).toEqual([]);
  });

  it('shows under a chart exactly the defects the part of it stands for', () => {
    expect(tally(defects, 'customer')).toEqual([
      { id: 'h', name: 'Hòa Bình', qty: 70 },
      { id: '', name: '', qty: 30 },
      { id: SEVERAL, name: '', qty: 10 },
    ]);
    for (const by of ['kind', 'item', 'operation', 'customer'] as const)
      for (const { id, qty } of tally(defects, by))
        expect(piecesIn(picked(defects, { by, id }))).toBe(qty);
    expect(
      picked(defects, { by: 'kind', id: 'overdue' }).map(({ id }) => id),
    ).toEqual(['4']);
    expect(
      byMonth(defects, { from: '2026-10-01', to: '2026-12-31' }).map(
        ({ name, qty }) => [name, qty],
      ),
    ).toEqual([
      ['10/2026', 15],
      ['11/2026', 0],
      ['12/2026', 95],
    ]);
  });
});

describe('a new contract', () => {
  const start = { values: { customerId: '', place: '' }, lines: {} };
  const typed = (values: Record<string, string>, byHand = true) =>
    typedCells(
      start,
      { ...start, values: { ...start.values, ...values } },
      byHand,
    );

  it('loses nothing when only the customer was chosen before the quotation', () => {
    expect(typed({ customerId: 'c1' })).toBe(0);
    expect(typed({ customerId: 'c1', place: 'Hà Nội' })).toBe(1);
    expect(typed({ customerId: 'c1' }, false)).toBe(1);
  });
});

describe('the list of contracts', () => {
  const row = (id: string, values: Partial<ContractRow>): ContractRow => ({
    id,
    number: id,
    title: 'Khuôn dập',
    customerId: 'c1',
    customerName: 'Hanwool',
    signDate: null,
    endDate: null,
    status: 'approved',
    orders: 0,
    ...values,
  });
  const rows = [
    row('owing', { money: { total: 100, paid: 30, owed: 70 } }),
    row('paid', { money: { total: 50, paid: 50, owed: 0 } }),
    row('draft', {
      status: 'draft',
      money: { total: 10, paid: 0, owed: null },
    }),
    row('gone', {
      status: 'cancelled',
      money: { total: 5, paid: 0, owed: null },
    }),
  ];
  const none = { q: '', customer: '', status: '', money: '' };
  const ids = (filter: Partial<typeof none>) =>
    contractsShown(rows, { ...none, ...filter }).map(({ id }) => id);

  it('leaves out the cancelled unless asked, and only a signed one owes', () => {
    expect(ids({})).toEqual(['owing', 'paid', 'draft']);
    expect(ids({ status: 'cancelled' })).toEqual(['gone']);
    expect(ids({ money: 'owing' })).toEqual(['owing']);
    expect(ids({ money: 'paid' })).toEqual(['paid']);
    expect(ids({ q: 'khuon' })).toHaveLength(3);
  });

  it('sums the signed ones shown, and nothing for who sees no money', () => {
    expect(sumOf(contractsShown(rows, none))).toEqual({
      total: 150,
      paid: 80,
      owed: 70,
    });
    // Drafts alone: nothing is owed, which is not a debt of nought.
    expect(sumOf(contractsShown(rows, { ...none, status: 'draft' }))).toEqual({
      total: 0,
      paid: 0,
      owed: null,
    });
    expect(sumOf([row('a', {})])).toBeUndefined();
  });

  it('goes to Excel as shown, with the money only for who sees it', () => {
    const words = {
      title: 'Hợp đồng',
      subtitle: '31/12/2026',
      number: 'Số',
      name: 'Tên',
      customer: 'Khách',
      signed: 'Ngày ký',
      ends: 'Hết hạn',
      total: 'Giá trị',
      paid: 'Đã thu',
      owed: 'Còn phải thu',
      status: 'Trạng thái',
      sum: 'Tổng',
      statusOf: (status: string) => `[${status}]`,
      day: (day: string) => day,
    };
    const base: ContractRow = {
      id: 'a',
      number: 'HD-1',
      title: 'Bánh răng',
      customerId: 'c',
      customerName: 'Hòa Bình',
      signDate: '2026-12-01',
      endDate: null,
      status: 'approved',
      orders: 1,
    };
    const priced = [{ ...base, money: { total: 10, paid: 3, owed: 7 } }];
    const sheet = contractSheet(priced, sumOf(priced), words);
    expect(sheet.columns.map(({ title }) => title)).toEqual([
      'Số',
      'Tên',
      'Khách',
      'Ngày ký',
      'Hết hạn',
      'Giá trị',
      'Đã thu',
      'Còn phải thu',
      'Trạng thái',
    ]);
    expect(sheet.rows.map(({ cells }) => cells)).toEqual([
      [
        'HD-1',
        'Bánh răng',
        'Hòa Bình',
        '2026-12-01',
        '',
        10,
        3,
        7,
        '[approved]',
      ],
      ['Tổng', null, null, null, null, 10, 3, 7, null],
    ]);
    const drafted = [
      {
        ...base,
        status: 'draft',
        money: { total: 500, paid: 0, owed: null },
      },
      ...priced,
    ];
    expect(
      contractSheet(drafted, sumOf(drafted), words).rows.map(({ cells }) =>
        cells.slice(5, 8),
      ),
    ).toEqual([
      [500, 0, '–'],
      [10, 3, 7],
      [10, 3, 7],
    ]);
    const plain = contractSheet([base], sumOf([base]), words);
    expect(plain.columns.map(({ title }) => title)).toEqual([
      'Số',
      'Tên',
      'Khách',
      'Ngày ký',
      'Hết hạn',
      'Trạng thái',
    ]);
    expect(plain.rows.map(({ cells }) => cells)).toEqual([
      ['HD-1', 'Bánh răng', 'Hòa Bình', '2026-12-01', '', '[approved]'],
    ]);
  });
});

describe('the stock of one warehouse', () => {
  const at = (
    item: string,
    warehouse: string | null,
    values: Partial<OnHand> = {},
  ): OnHand => ({
    item,
    name: item,
    code: null,
    group: '',
    uom: 'Cái',
    warehouse,
    warehouseName: warehouse,
    qty: 0,
    held: 0,
    holders: [],
    coming: 0,
    making: 0,
    min: null,
    low: false,
    ...values,
  });
  it('keeps what an order without a warehouse waits for', () => {
    const rows = [
      at('thép', 'A', { qty: 10 }),
      at('thép', 'B', { qty: 3 }),
      at('thép', null, { held: 4 }),
      at('ốc', null, { coming: 5 }),
    ];
    const shown = filtered(rows, {
      q: '',
      warehouse: 'A',
      group: '',
      low: false,
    });
    expect(shown.map((row) => [row.item, row.warehouse, row.held])).toEqual([
      ['thép', 'A', 0],
      ['thép', null, 4],
    ]);
  });
});

describe('an issue of material', () => {
  const description = {
    fields: [],
    lines: [
      {
        key: 'items',
        fields: ['itemId', 'qty', 'conversionFactor', 'picked'].map((name) => ({
          name,
        })),
      },
    ],
  } as unknown as DocumentTypeDescription;
  const initial = {
    lines: {
      items: [
        { id: 'a', itemId: 'steel', qty: 5 },
        { id: 'b', itemId: 'cutter', qty: 100 },
        { id: 'c', itemId: 'steel', qty: 4 },
      ],
    },
  };
  const picked = (steel: number) =>
    pickedFirst(description, initial, [
      { itemId: 'steel', onHand: steel },
      { itemId: 'cutter', onHand: 60 },
    ]).initialDraft?.lines.items.map(({ values }) => [
      values.picked,
      Number(values.qty),
    ]);

  it('opens with the lines the warehouse holds in full ticked', () => {
    // Of the cutters, 60 of 100 are there: a tick sends those ahead.
    expect(picked(9)).toEqual([
      ['1', 5],
      ['', 60],
      ['1', 4],
    ]);
    // Two lines of one item share what there is.
    expect(picked(8)).toEqual([
      ['', 5],
      ['', 60],
      ['', 3],
    ]);
    expect(pickedFirst(description, initial, undefined).initial).toBe(
      undefined,
    );
  });
});

describe('an amount of money', () => {
  const form = {
    amount: '500',
    exchangeRate: '',
    invoices: {},
    orders: { o1: '1000' },
  };

  it('typed over one order is that of the order', () => {
    expect(withAmount(form, 'orders')?.orders).toEqual({ o1: '500' });
    expect(
      withAmount({ ...form, exchangeRate: '25' }, 'orders')?.orders,
    ).toEqual({ o1: '20' });
  });

  it('is left to the core with several orders, or with slips', () => {
    const several = { ...form, orders: { o1: '1000', o2: '1' } };
    expect(withAmount(several, 'orders')).toBeUndefined();
    expect(withAmount({ ...form, orders: {} }, 'orders')).toBeUndefined();
    expect(withAmount(form, 'invoices')).toBeUndefined();
  });
});

describe('the quotations of an order', () => {
  const one = (values: Partial<OpenQuotation>): OpenQuotation => ({
    id: 'q1',
    number: 'BG-1',
    date: null,
    validTill: null,
    left: [],
    orders: [],
    ...values,
  });
  const row = (values: Record<string, string>) => ({ key: 'k', values });

  it('are offered while a line is left that the order does not hold', () => {
    const all = [
      one({ left: ['l1', 'l2'] }),
      one({ id: 'q2', orders: [{ id: 'o9', number: 'DBH-9' }] }),
      one({ id: 'q3' }),
    ];
    const ids = (rows: Parameters<typeof quotationsOf>[1]) => {
      const { offered, taken, spent } = quotationsOf(all, rows);
      return [offered, taken, spent].map((list) => list.map(({ id }) => id));
    };
    expect(ids([])).toEqual([['q1'], [], ['q2']]);
    const first = row({ quotation: 'q1', quotationItem: 'l1' });
    const second = row({ quotation: 'q1', quotationItem: 'l2' });
    expect(ids([first])).toEqual([['q1'], ['q1'], ['q2']]);
    expect(ids([first, second])).toEqual([[], ['q1'], ['q2']]);
  });
});

describe('the refusals written anew', () => {
  const flat = (
    value: object,
    path = '',
    found = new Map<string, string>(),
  ): Map<string, string> => {
    for (const [key, inner] of Object.entries(value)) {
      const at = path ? `${path}.${key}` : key;
      if (typeof inner === 'string') found.set(at, inner);
      else if (inner && typeof inner === 'object')
        flat(inner as object, at, found);
    }
    return found;
  };
  const filled = (text = ''): string[] =>
    [...text.matchAll(/\{\{\s*(\w+)/gu)].map(([, name]) => name).sort();

  it('each stand for one of the core, and fill in what it fills in', () => {
    for (const [resource, language, at] of [
      [viVN, 'vi-VN', 0],
      [enUS, 'en-US', 1],
      [zhCN, 'zh-CN', 2],
    ] as const) {
      const was = flat(resource);
      const now = flat(plainWords(resource, language));
      for (const [code, words] of Object.entries(REFUSALS)) {
        const path = `docs.errors.${code}`;
        // Under its path, so that a failure names the sentence.
        expect({ [path]: now.get(path) }).toEqual({ [path]: words[at] });
        expect({ [path]: filled(words[at]) }).toEqual({
          [path]: was.has(path) ? filled(was.get(path)) : 'no such refusal',
        });
      }
    }
  });

  it('call the day a work order is due by one name, for its plan says when it ends', () => {
    const now = flat(plainWords(viVN, 'vi-VN'));
    for (const path of [
      'manufacturingShort.view.end',
      'manufacturingShort.wo.end',
      'manufacturing.workOrder.fields.expectedEndDate',
      'manufacturingScreens.workOrder.list.expectedEnd',
    ])
      expect({ [path]: now.get(path) }).toEqual({ [path]: 'Hạn' });
  });

  it('keep the beginning the forms look for when stock is short', () => {
    const begin = (text: string) => text.split('{{detail}}')[0];
    expect(begin(REFUSALS.ACCOUNTING_STOCK_NEGATIVE[0])).toBe(
      begin(viVN.docs.errors.ACCOUNTING_STOCK_NEGATIVE),
    );
  });
});
