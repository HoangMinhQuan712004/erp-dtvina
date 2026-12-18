// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { createAppTest } from '@nocobase/app-testing/server';
import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { documentRegistryToken } from '../../server/documents/registry.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  send,
  step,
  type Row,
} from './accounting-fx-world.js';
import {
  approve,
  buildWorld,
  makeOrder,
  makeReceipt,
  newItem,
  orderLines,
  strangerOf,
  today,
  type World,
} from './purchasing-cases.js';
import { makeQuotation, newSupplier } from './purchasing-quotes-cases.js';
import {
  invoiceReturn,
  received,
  returnOf,
  stocked,
} from './purchasing-returns-cases.js';
import { makeRequest, orderFrom, viewOf } from './purchasing-requests-cases.js';

/** The buying reports against numbers worked out by hand on a small set of documents (dot-4 4). */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const report = async (
  session: Pick<World['admin'], 'fetch'>,
  name: string,
  query = '',
) => {
  const reply = await call(session, `/purchasing/reports/${name}${query}`);
  expect({ name, status: reply.status, error: reply.body.error }).toEqual({
    name,
    status: 200,
    error: undefined,
  });
  return reply.body.data as unknown as {
    rows: Row[];
    total: number;
    capped: boolean;
    nextCursor: string | null;
    totals: Record<string, number | null>;
    columns: unknown;
  };
};

/** A person who may view the types named and the reports, with or without the price group of them. */
async function viewer(
  app: Application,
  testApp: Parameters<typeof strangerOf>[0],
  w: World,
  types: readonly string[],
  prices: boolean,
) {
  const person = await strangerOf(testApp, w);
  const registry = app.container.resolve(documentRegistryToken);
  const authz = app.container.resolve(authorizationToken);
  const key = `rep${randomUUID().slice(0, 8)}`;
  await authz.permissionSets.create({
    key,
    grants: [
      ...types.map((type) => ({
        resource: { type: 'composite', id: registry.get(type)!.compositeId },
        actions: [
          {
            action: 'view',
            policy: { type: 'composite', scopes: { records: 'erp.all' } },
          },
          ...(prices
            ? [
                {
                  action: 'group.price.view',
                  policy: { type: 'composite', scopes: { records: 'erp.all' } },
                },
              ]
            : []),
        ],
      })),
      {
        resource: { type: 'settings', id: 'purchasing.reports' },
        actions: [{ action: 'view' }],
      },
    ],
  } as never);
  await authz.permissionSets.assign({
    permissionSet: key,
    subject: { type: 'user', id: person.userId },
  });
  return person;
}

let built: Promise<World> | undefined;

test('open orders, open requests, unbilled receipts, item history, analysis and quotation comparison', async ({
  app,
  testApp,
}) => {
  const w = await (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));
  const x = await newItem(w);
  const y = await newItem(w);

  // O1: X 10 at 100,000 and Y 5 at 200,000, each worth 1,000,000. Four X received.
  const o1 = await makeOrder(w, [
    { itemCode: x, qty: 10, rate: 100_000 },
    { itemCode: y, qty: 5, rate: 200_000 },
  ]);
  await approve(w, 'purchaseOrder', o1);
  const r1 = await makeReceipt(app, w, o1, [{ qty: 4 }]);
  await approve(w, 'purchaseReceipt', r1);
  // A cancelled order and a closed one are not open.
  const o2 = await makeOrder(w, [{ itemCode: x, qty: 3, rate: 100_000 }]);
  await approve(w, 'purchaseOrder', o2);
  expect(
    (await step(w.admin, 'purchaseOrder', o2, 'cancel')).body.error,
  ).toBeUndefined();
  const o3 = await makeOrder(w, [{ itemCode: y, qty: 3, rate: 200_000 }]);
  await approve(w, 'purchaseOrder', o3);
  const closed = await call(
    w.admin,
    `/documents/purchaseOrder/records/${o3}/transitions/close`,
    send({ reason: 'test' }),
  );
  expect(closed.body.error).toBeUndefined();
  // A draft order is not open either.
  await makeOrder(w, [{ itemCode: x, qty: 1, rate: 100_000 }]);

  const orders = await report(w.admin, 'openOrders');
  const byItem = new Map(orders.rows.map((row) => [row.itemCode, row]));
  expect(orders.rows).toHaveLength(2);
  expect(byItem.get(x)).toMatchObject({
    qty: 10,
    receivedQty: 4,
    toReceiveQty: 6,
    toInvoiceQty: 10,
    openValue: 1_000_000,
  });
  expect(byItem.get(y)).toMatchObject({
    toReceiveQty: 5,
    toInvoiceQty: 5,
    openValue: 1_000_000,
  });
  expect(orders.totals.openValue).toBe(2_000_000);
  expect(orders.total).toBe(2);
  expect(orders.capped).toBe(false);

  // Cursor: one row a page, the second page holds the other row, and no third.
  const first = await report(w.admin, 'openOrders', '?limit=1');
  expect(first.rows).toHaveLength(1);
  expect(first.nextCursor).toBeTruthy();
  const second = await report(
    w.admin,
    'openOrders',
    `?limit=1&cursor=${first.nextCursor}`,
  );
  expect(second.rows).toHaveLength(1);
  expect(second.nextCursor).toBeNull();
  expect(second.rows[0]?.id).not.toBe(first.rows[0]?.id);

  // Unbilled receipts: 4 X at 100,000 = 400,000, the same as the provisional payable.
  const unbilled = await report(w.admin, 'unbilledReceipts');
  expect(unbilled.totals.amount).toBe(400_000);
  expect(unbilled.rows).toHaveLength(1);
  expect(unbilled.rows[0]).toMatchObject({
    itemCode: x,
    waitingQty: 4,
    amount: 400_000,
  });
  const payables = (await call(w.admin, '/purchasing/payables')).body
    .data as unknown as { rows: Row[] };
  expect(
    payables.rows.reduce((sum, row) => sum + Number(row.unbilled), 0),
  ).toBe(unbilled.totals.amount);

  // Requests: the purchase one is in, a transfer is not, a draft is not.
  const request = await makeRequest(w, [{ itemCode: x, qty: 20 }]);
  await approve(w, 'materialRequest', request);
  const transfer = await makeRequest(w, [{ itemCode: y, qty: 7 }], {
    purpose: 'transfer',
    setFromWarehouse: await create(w.admin, 'warehouse', {
      name: `Kho nguồn ${randomUUID().slice(0, 5)}`,
    }),
  });
  void transfer;
  await makeRequest(w, [{ itemCode: y, qty: 9 }]);
  const requests = await report(w.admin, 'openRequests');
  const asked = requests.rows.filter((row) => row.itemCode === x);
  expect(asked).toHaveLength(1);
  // ERPNext's way: to order = quantity - ordered, to receive = quantity - received (nothing is ordered or received yet).
  expect(asked[0]).toMatchObject({
    qty: 20,
    stockQty: 20,
    orderedQty: 0,
    receivedQty: 0,
    toOrderQty: 20,
    toReceiveQty: 20,
    purpose: 'purchase',
  });
  expect(requests.rows.some((row) => row.itemCode === y)).toBe(false);

  // Item history and analysis: X invoiced 2 at 110,000, Y invoiced 1 at 200,000.
  const bill = async (item: string, qty: number, rate: number) => {
    const id = await create(
      w.admin,
      'purchaseInvoice',
      {
        supplier: w.supplier,
        postingDate: today,
        billDate: today,
        billNo: `HD-${randomUUID().slice(0, 6)}`,
        dueDate: today,
      },
      {
        lines: {
          items: [{ values: { itemCode: item, qty, rate } }],
          taxes: [],
        },
      },
    );
    await approve(w, 'purchaseInvoice', id);
    return id;
  };
  await bill(x, 2, 110_000);
  await bill(y, 1, 200_000);
  const history = await report(
    w.admin,
    'itemHistory',
    `?item=${x}&detail=true`,
  );
  const invoiced = history.rows.find((row) => row.type === 'purchaseInvoice');
  expect(invoiced).toMatchObject({
    qty: 2,
    rate: 110_000,
    amount: 220_000,
    rateByStockUnit: 110_000,
  });
  expect(history.rows.some((row) => row.type === 'purchaseReceipt')).toBe(true);
  // One row an item: the invoice (2 at 110,000) and the receipt not yet invoiced (4 at 100,000) of one day.
  const summary = await report(w.admin, 'itemHistory', `?item=${x}`);
  expect(summary.rows).toHaveLength(1);
  expect(summary.rows[0]).toMatchObject({
    itemCode: x,
    times: 2,
    lastDate: today,
    changePercent: null,
  });
  // The last price is the price on the line of the last purchase of the day (the invoice, made after the receipt), not the
  // average of the day's lines (620,000 over 6 = 103,333.33).
  expect(Number(summary.rows[0]?.lastRate)).toBe(110_000);
  const byItems = await report(w.admin, 'analysis', '?by=item&period=year');
  const totals = new Map(byItems.rows.map((row) => [row.key, row.total]));
  expect(totals.get(x)).toBe(220_000);
  expect(totals.get(y)).toBe(200_000);
  expect(byItems.totals.total).toBe(420_000);
  expect(byItems.columns).toEqual([today.slice(0, 4)]);
  const bySupplier = await report(w.admin, 'analysis');
  expect(bySupplier.rows).toHaveLength(1);
  expect(bySupplier.rows[0]?.total).toBe(420_000);

  // Two quotes for X: the cheaper one is marked.
  const other = await newSupplier(w, `Nhà thấu ${randomUUID().slice(0, 5)}`);
  await makeQuotation(w, w.supplier, null, [
    { itemCode: x, qty: 10, rate: 100_000 },
  ]);
  await makeQuotation(w, other, null, [{ itemCode: x, qty: 10, rate: 90_000 }]);
  const quotes = await report(w.admin, 'quotationComparison', `?item=${x}`);
  expect(quotes.rows).toHaveLength(2);
  expect(quotes.rows.find((row) => row.supplier === other)).toMatchObject({
    rate: 90_000,
    lowest: true,
  });
  expect(quotes.rows.find((row) => row.supplier === w.supplier)).toMatchObject({
    rate: 100_000,
    lowest: false,
  });

  // Without the price group a price is null and a sum of prices is null; the quantities stay.
  const blind = await viewer(
    app,
    testApp,
    w,
    [
      'purchaseOrder',
      'purchaseReceipt',
      'purchaseInvoice',
      'supplierQuotation',
      'materialRequest',
      'landedCostVoucher',
    ],
    false,
  );
  const hidden = await report(blind, 'openOrders');
  expect(hidden.rows).toHaveLength(2);
  expect(
    hidden.rows.every((row) => row.openValue === null && row.amount === null),
  ).toBe(true);
  expect(hidden.rows.find((row) => row.itemCode === x)?.toReceiveQty).toBe(6);
  expect(hidden.totals.openValue).toBeNull();
  expect((await report(blind, 'unbilledReceipts')).totals.amount).toBeNull();
  expect(
    (await report(blind, 'analysis', '?by=item')).rows.every(
      (row) => row.total === null,
    ),
  ).toBe(true);
  expect(
    (await report(blind, 'quotationComparison')).rows.every(
      (row) => row.rate === null,
    ),
  ).toBe(true);
  const seeing = await viewer(app, testApp, w, ['purchaseOrder'], true);
  expect((await report(seeing, 'openOrders')).totals.openValue).toBe(2_000_000);
  // Seeing orders only: a report of another type finds nothing for them.
  expect((await report(seeing, 'quotationComparison')).rows).toHaveLength(0);

  // Without the right to the reports, or signed out, nothing.
  const stranger = await strangerOf(testApp, w);
  expect((await call(stranger, '/purchasing/reports/openOrders')).status).toBe(
    403,
  );
  const out = await testApp.fetch(
    new Request(
      `http://localhost${testApp.publicBasePath}/api/purchasing/reports/openOrders`,
    ),
  );
  expect(out.status).toBe(401);

  // Excel: a background task that finishes with the rows.
  const exported = await call(
    w.admin,
    '/purchasing/reports/openOrders/export',
    send({ language: 'vi-VN' }),
  );
  expect({ status: exported.status, error: exported.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  expect(exported.body.data?.id).toBeTruthy();
});

const year = Number(today.slice(0, 4));
const daysBetween = (from: string, to: string) =>
  Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86_400_000,
  );

test('open orders by warehouse and days late; item history rows with their small line, change and the cheaper elsewhere', async ({
  app,
  testApp,
}) => {
  const w = await (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));
  void app;
  void testApp;
  // An order due on 2 January, 3 of 4 still to come, in another warehouse than the rest of the world.
  const store = await create(w.admin, 'warehouse', {
    name: `Kho trễ ${randomUUID().slice(0, 5)}`,
  });
  const late = await newItem(w);
  const due = `${year}-01-02`;
  const o = await makeOrder(
    w,
    [{ itemCode: late, qty: 4, rate: 50_000, warehouse: store }],
    { transactionDate: `${year}-01-01`, scheduleDate: due },
  );
  await approve(w, 'purchaseOrder', o);
  const r = await makeReceipt(app, w, o, [{ qty: 1 }]);
  await approve(w, 'purchaseReceipt', r);
  const onTime = await newItem(w);
  const o2 = await makeOrder(w, [{ itemCode: onTime, qty: 2, rate: 10_000 }], {
    scheduleDate: `${year}-12-31`,
  });
  await approve(w, 'purchaseOrder', o2);

  const here = await report(w.admin, 'openOrders', `?warehouse=${store}`);
  expect(here.rows).toHaveLength(1);
  expect(here.rows[0]).toMatchObject({
    itemCode: late,
    warehouse: store,
    qty: 4,
    receivedQty: 1,
    toReceiveQty: 3,
    late: true,
    daysLate: daysBetween(due, today),
  });
  expect(here.rows[0]?.warehouseName).toContain('Kho trễ');
  // The value still waiting is the money ordered less the money invoiced (ERPNext's pending amount): 4 at 50,000, 3 invoiced.
  expect(here.rows[0]?.openValue).toBe(200_000);
  const knexLate = await connectionOf(app).client<Knex>();
  await knexLate('purchase_order_items')
    .where({ document_id: o })
    .update({ invoiced_qty: 3 });
  const part = await report(w.admin, 'openOrders', `?warehouse=${store}`);
  expect(part.rows[0]).toMatchObject({ toInvoiceQty: 1, openValue: 50_000 });
  expect(
    (
      await report(
        w.admin,
        'openOrders',
        `?warehouse=${w.warehouse}&item=${late}`,
      )
    ).rows,
  ).toHaveLength(0);
  // Only what is late: the one due on 31 December is not (before that day).
  const lateOnly = await report(w.admin, 'openOrders', '?onlyLate=true');
  expect(lateOnly.rows.some((row) => row.itemCode === late)).toBe(true);
  expect(lateOnly.rows.some((row) => row.itemCode === onTime)).toBe(
    today >= `${year}-12-31`,
  );
  expect(lateOnly.rows.every((row) => row.late === true)).toBe(true);
  // The ?onlyLate=false of a query string is false, not a truthy word.
  expect(
    (await report(w.admin, 'openOrders', `?onlyLate=false&item=${onTime}`))
      .rows,
  ).toHaveLength(1);

  // Prices of an item: 10 at 100,000 from this supplier in January, 5 at 90,000 from another in February, 4 at 120,000 in March.
  const item = await newItem(w);
  const other = await newSupplier(w, `Nhà rẻ ${randomUUID().slice(0, 5)}`);
  const bill = async (
    supplier: string,
    day: string,
    qty: number,
    rate: number,
  ) => {
    const id = await create(
      w.admin,
      'purchaseInvoice',
      {
        supplier,
        postingDate: day,
        billDate: day,
        billNo: `HD-${randomUUID().slice(0, 6)}`,
        dueDate: day,
      },
      {
        lines: {
          items: [{ values: { itemCode: item, qty, rate } }],
          taxes: [],
        },
      },
    );
    await approve(w, 'purchaseInvoice', id);
  };
  await bill(w.supplier, `${year}-01-10`, 10, 100_000);
  await bill(other, `${year}-02-10`, 5, 90_000);
  await bill(w.supplier, `${year}-03-10`, 4, 120_000);
  // Six months ending 30 April: November, December, then January to April.
  const asOf = `to=${year}-04-30&item=${item}`;
  const row = (await report(w.admin, 'itemHistory', `?${asOf}`)).rows[0]!;
  expect(row).toMatchObject({
    itemCode: item,
    times: 3,
    lastDate: `${year}-03-10`,
    lastRate: 120_000,
    changePercent: 33.33,
    cheaperRate: 90_000,
    cheaperDate: `${year}-02-10`,
  });
  expect(row.cheaperSupplier).toContain('Nhà rẻ');
  expect(row.series).toEqual([null, null, 100_000, 90_000, 120_000, null]);
  // The row that opens: the three purchases, newest last.
  const opened = await report(w.admin, 'itemHistory', `?${asOf}&detail=true`);
  expect(opened.rows.map((one) => [one.date, one.rate])).toEqual([
    [`${year}-01-10`, 100_000],
    [`${year}-02-10`, 90_000],
    [`${year}-03-10`, 120_000],
  ]);
  // The change is against the purchase just before, however long ago; the small line holds only the six months.
  const old = await report(
    w.admin,
    'itemHistory',
    `?item=${item}&to=${year + 1}-12-31`,
  );
  expect(old.rows[0]).toMatchObject({
    lastRate: 120_000,
    changePercent: 33.33,
    cheaperSupplier: null,
  });
  expect((old.rows[0]?.series as unknown[]).every((one) => one === null)).toBe(
    true,
  );
  // Without the price group the prices stay out.
  const blind = await viewer(
    app,
    testApp,
    w,
    ['purchaseInvoice', 'purchaseReceipt'],
    false,
  );
  const hidden = (await report(blind, 'itemHistory', `?${asOf}`)).rows[0]!;
  expect(hidden).toMatchObject({
    times: 3,
    lastDate: `${year}-03-10`,
    lastRate: null,
    series: null,
    cheaperRate: null,
  });
});

test('analysis by document, supplier group, quantity or value; the chain of return, closed and cancelled', async ({
  app,
  testApp,
}) => {
  const w = await (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));
  // A received order, then 3 returned: 10 at 100,000.
  const { item, orderId, receipt } = await received(app, w, 10, 100_000);
  await returnOf(app, w, receipt, item, 3);
  // A closed order (6), a cancelled one (2) and a draft one (1) of the same item.
  const closedOrder = await makeOrder(w, [
    { itemCode: item, qty: 6, rate: 100_000 },
  ]);
  await approve(w, 'purchaseOrder', closedOrder);
  expect(
    (
      await call(
        w.admin,
        `/documents/purchaseOrder/records/${closedOrder}/transitions/close`,
        send({ reason: 'test' }),
      )
    ).body.error,
  ).toBeUndefined();
  const cancelled = await makeOrder(w, [
    { itemCode: item, qty: 2, rate: 100_000 },
  ]);
  await approve(w, 'purchaseOrder', cancelled);
  expect(
    (await step(w.admin, 'purchaseOrder', cancelled, 'cancel')).body.error,
  ).toBeUndefined();
  await makeOrder(w, [{ itemCode: item, qty: 1, rate: 100_000 }]);
  // An invoice of 4 and a return of 1 of it.
  const { id: billed } = await stocked(app, w, 4, 100_000, {}, item);
  await invoiceReturn(app, w, billed, 1);

  // Open orders: the closed one, the cancelled one and the draft are not in it; the received one still waits to be invoiced.
  const open = await report(w.admin, 'openOrders', `?item=${item}`);
  expect(open.rows).toHaveLength(1);
  expect(open.rows[0]).toMatchObject({ orderId, qty: 10, toInvoiceQty: 10 });
  // The goods that came back are to be received again, as ERPNext's pending quantity of the order.
  expect(Number(open.rows[0]?.toReceiveQty)).toBe(
    Number(open.rows[0]?.qty) - Number(open.rows[0]?.receivedQty),
  );

  // Unbilled receipts: 10 received, 3 returned, 7 (700,000) still to be invoiced; the invoice above is not linked to it.
  const unbilled = await report(w.admin, 'unbilledReceipts', `?item=${item}`);
  expect(unbilled.rows).toHaveLength(1);
  expect(unbilled.rows[0]).toMatchObject({
    qty: 10,
    returnedQty: 3,
    invoicedQty: 0,
    waitingQty: 7,
    amount: 700_000,
  });

  // History: the invoice (not its return) and the receipt not yet invoiced; the return of the receipt is not a purchase.
  const history = await report(
    w.admin,
    'itemHistory',
    `?item=${item}&detail=true`,
  );
  expect(history.rows.map((row) => row.type).sort()).toEqual([
    'purchaseInvoice',
    'purchaseReceipt',
  ]);

  // Analysis of each document, by item: a return takes away from what it returns.
  const total = async (docType: string, extra = '') =>
    (
      await report(
        w.admin,
        'analysis',
        `?by=item&docType=${docType}&item=${item}${extra}`,
      )
    ).rows[0];
  expect(await total('purchaseOrder')).toMatchObject({
    total: 1_600_000,
    documents: 2,
  });
  expect(await total('purchaseReceipt')).toMatchObject({
    total: 700_000,
    documents: 2,
  });
  expect(await total('purchaseInvoice')).toMatchObject({
    total: 300_000,
    documents: 2,
  });
  // The quantity in the stock unit rather than the money.
  expect(await total('purchaseOrder', '&measure=qty')).toMatchObject({
    total: 16,
    documents: 2,
  });
  expect(await total('purchaseReceipt', '&measure=qty')).toMatchObject({
    total: 7,
  });
  expect(await total('purchaseInvoice', '&measure=qty')).toMatchObject({
    total: 3,
  });
  expect(
    (
      await report(
        w.admin,
        'analysis',
        `?by=item&docType=purchaseInvoice&item=${item}&period=quarter`,
      )
    ).columns,
  ).toEqual([
    `${today.slice(0, 4)}-Q${Math.ceil(Number(today.slice(5, 7)) / 3)}`,
  ]);

  // By item group, and by supplier group.
  const byGroup = await report(
    w.admin,
    'analysis',
    `?by=itemGroup&docType=purchaseInvoice&item=${item}`,
  );
  expect(byGroup.rows).toHaveLength(1);
  expect(byGroup.rows[0]).toMatchObject({ id: w.itemGroup, total: 300_000 });
  expect(String(byGroup.rows[0]?.label)).toContain('Nhóm');
  const group = await create(w.admin, 'supplierGroup', {
    name: `Nhóm NCC ${randomUUID().slice(0, 5)}`,
  });
  const grouped = await create(w.admin, 'supplier', {
    name: `Có nhóm ${randomUUID().slice(0, 5)}`,
    supplierGroup: group,
  });
  const groupedBill = await create(
    w.admin,
    'purchaseInvoice',
    {
      supplier: grouped,
      postingDate: today,
      billDate: today,
      billNo: `HD-${randomUUID().slice(0, 6)}`,
      dueDate: today,
    },
    {
      lines: {
        items: [{ values: { itemCode: item, qty: 2, rate: 100_000 } }],
        taxes: [],
      },
    },
  );
  await approve(w, 'purchaseInvoice', groupedBill);
  const bySupplierGroup = await report(
    w.admin,
    'analysis',
    `?by=supplierGroup&docType=purchaseInvoice&item=${item}`,
  );
  expect(bySupplierGroup.rows.find((row) => row.id === group)).toMatchObject({
    total: 200_000,
    documents: 1,
  });
  expect(
    String(bySupplierGroup.rows.find((row) => row.id === group)?.label),
  ).toContain('Nhóm NCC');

  // Quantities need no price group; the money does.
  const reader = await viewer(app, testApp, w, ['purchaseInvoice'], false);
  const quantities = await report(
    reader,
    'analysis',
    `?by=item&docType=purchaseInvoice&item=${item}&measure=qty`,
  );
  expect(quantities.rows[0]).toMatchObject({ total: 5 });
  expect(
    (
      await report(
        reader,
        'analysis',
        `?by=item&docType=purchaseInvoice&item=${item}`,
      )
    ).rows[0]?.total,
  ).toBeNull();

  // Requests: ordered by an order, then received; a cancelled request and a draft one are not open.
  const request = await makeRequest(w, [
    { itemCode: item, qty: 20, supplier: w.supplier },
  ]);
  await approve(w, 'materialRequest', request);
  const [line] = (await viewOf(w, request)).lines;
  const made = await orderFrom(w, request, [{ lineId: line!.id }]);
  const fromRequest = (made.body.data as unknown as { id: string }[])[0]!.id;
  const knex = await connectionOf(app).client<Knex>();
  const draftLines = await orderLines(app, fromRequest);
  await knex('purchase_order_items')
    .where({ id: String(draftLines[0]!.id) })
    .update({ rate: 100_000 });
  await approve(w, 'purchaseOrder', fromRequest);
  const part = await makeReceipt(app, w, fromRequest, [{ qty: 5 }]);
  await approve(w, 'purchaseReceipt', part);
  const dropped = await makeRequest(w, [{ itemCode: item, qty: 9 }]);
  await approve(w, 'materialRequest', dropped);
  expect(
    (await step(w.admin, 'materialRequest', dropped, 'cancel')).body.error,
  ).toBeUndefined();
  await makeRequest(w, [{ itemCode: item, qty: 4 }]);
  const requests = await report(w.admin, 'openRequests', `?item=${item}`);
  expect(requests.rows).toHaveLength(1);
  expect(requests.rows[0]).toMatchObject({
    qty: 20,
    orderedQty: 20,
    receivedQty: 5,
    toOrderQty: 0,
    toReceiveQty: 15,
  });
  expect(
    (
      await report(
        w.admin,
        'openRequests',
        `?item=${item}&warehouse=${w.warehouse}`,
      )
    ).rows,
  ).toHaveLength(1);
  expect(
    (await report(w.admin, 'openRequests', `?item=${item}&purpose=transfer`))
      .rows,
  ).toHaveLength(0);
});
