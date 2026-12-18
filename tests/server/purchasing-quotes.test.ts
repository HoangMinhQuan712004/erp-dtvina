// @vitest-environment node
import { randomUUID } from 'node:crypto';

import type { Application } from '@nocobase/app-server/application';
import { notificationServiceToken } from '@nocobase/app-plugin-notification/server';
import { createAppTest } from '@nocobase/app-testing/server';
import { afterEach, expect, vi } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  rowOf,
  send,
  step,
  type Row,
} from './accounting-fx-world.js';
import {
  approve,
  books,
  buildWorld,
  newItem,
  orderLines,
  strangerOf,
  type World,
} from './purchasing-cases.js';
import { made, makeRequest, viewOf } from './purchasing-requests-cases.js';
import {
  addDays,
  comparisonOf,
  makeQuotation,
  makeRfq,
  newSupplier,
  okay,
  orderPicks,
  orderQuotation,
  personWith,
  quotationDraft,
  rfqDraft,
} from './purchasing-quotes-cases.js';

type TestApp = Parameters<typeof strangerOf>[0];

/** Hỏi giá, Báo giá nhà cung cấp, So sánh báo giá (dot-3, mục 3 to 5). */

const shared = {
  app: { publicOrigin: 'http://localhost' },
  auth: { secret: 'test-auth-secret-at-least-32-characters' },
};

/** No email channel is configured: the letters are printed and sent by hand. */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: shared,
});

/** An email channel over a host never reached: `send` is spied. */
const mailing = createAppTest({
  createServer: createStandaloneServer,
  config: {
    ...shared,
    mailers: {
      default: 'synthetic',
      synthetic: {
        provider: 'smtp',
        host: '127.0.0.1',
        port: 9,
        auth: { user: 'synthetic', pass: 'synthetic-private-password' },
      },
    },
    notification: {
      channels: {
        inbox: { type: 'in-app' },
        mail: { type: 'email', mailer: 'synthetic' },
      },
    },
  },
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** The example of mục 5: four materials, three suppliers. */
async function example(w: World) {
  const items = {
    cement: await newItem(w),
    sand: await newItem(w),
    stone: await newItem(w),
    brick: await newItem(w),
  };
  const quantity = { cement: 1600, sand: 60, stone: 60, brick: 20_000 };
  const suppliers = {
    mp: await newSupplier(w, 'Minh Phát'),
    dt: await newSupplier(w, 'Đại Thành'),
    pt: await newSupplier(w, 'Phương Tín'),
  };
  const request = await makeRequest(
    w,
    Object.entries(items).map(([name, itemCode]) => ({
      itemCode,
      qty: quantity[name as keyof typeof quantity],
    })),
  );
  await approve(w, 'materialRequest', request);
  const created = await okay<{ id: string }>(
    call(
      w.admin,
      `/purchasing/requests/${request}/createRfq`,
      send({ suppliers: Object.values(suppliers) }),
    ),
  );
  const rfq = created.id;
  await approve(w, 'requestForQuotation', rfq);

  const quote = (
    supplier: string,
    prices: Partial<Record<keyof typeof items, number>>,
    days: number,
    validDays: number,
  ) =>
    makeQuotation(
      w,
      supplier,
      rfq,
      (Object.keys(prices) as (keyof typeof items)[]).map((name) => ({
        itemCode: items[name],
        qty: quantity[name],
        rate: prices[name],
      })),
      { deliveryDays: days, validTill: addDays(validDays) },
    );
  const quotations = {
    mp: await quote(
      suppliers.mp,
      { cement: 80_000, sand: 420_000, stone: 380_000, brick: 1250 },
      3,
      5,
    ),
    dt: await quote(
      suppliers.dt,
      { cement: 79_000, sand: 405_000, stone: 372_000, brick: 1280 },
      5,
      8,
    ),
    pt: await quote(
      suppliers.pt,
      { cement: 81_000, sand: 410_000, brick: 1220 },
      4,
      3,
    ),
  };
  return { items, suppliers, quotations, request, rfq };
}

async function compareAndOrder(app: Application, w: World) {
  const e = await example(w);
  const request = await rowOf(app, 'requestForQuotations', e.rfq);
  expect(String(request.number)).toMatch(/^YCBG-\d{4}-\d{5}$/u);
  expect(Number(request.progressQuoted)).toBe(100);
  // "Đã gửi" stays: the answers show in the percent, not in the state.
  expect(request.status).toBe('approved');
  expect(
    String((await rowOf(app, 'supplierQuotations', e.quotations.mp)).number),
  ).toMatch(/^BGNCC-\d{4}-\d{5}$/u);

  let comparison = await comparisonOf(w, e.rfq);
  expect(comparison.chosen.total).toBe(197_420_000);
  expect(
    Object.fromEntries(
      comparison.chosen.bySupplier.map((one) => [one.supplier.id, one.total]),
    ),
  ).toEqual({ [e.suppliers.dt]: 173_020_000, [e.suppliers.pt]: 24_400_000 });
  expect(comparison.chosen.orderCount).toBe(2);
  const single = (supplier: string) =>
    comparison.singles.find((one) => one.supplier.id === supplier)!;
  expect(single(e.suppliers.dt)).toMatchObject({
    total: 198_620_000,
    difference: 1_200_000,
    ordersSaved: 1,
    complete: true,
  });
  expect(single(e.suppliers.mp)).toMatchObject({
    total: 201_000_000,
    difference: 3_580_000,
    complete: true,
  });
  expect(single(e.suppliers.pt)).toMatchObject({
    complete: false,
    difference: null,
  });
  expect(single(e.suppliers.pt).missing).toHaveLength(1);
  expect(comparison.rows[2].cells[2]).toMatchObject({ quoted: false });
  expect(comparison.waiting).toEqual([]);

  // One line first, then the rest.
  const [cement] = comparison.chosen.picks;
  const first = await okay<{ id: string; supplier: string }[]>(
    orderPicks(w, e.rfq, [cement]),
  );
  expect(first).toHaveLength(1);
  expect(first[0].supplier).toBe(e.suppliers.dt);
  // A draft counts as ordered, so a second click makes nothing.
  const again = await orderPicks(w, e.rfq, [cement]);
  expect(again.body.error?.reason).toBe('PURCHASING_SQ_ORDERED');

  comparison = await comparisonOf(w, e.rfq);
  expect(comparison.rows[0]).toMatchObject({ remainingQty: 0 });
  const rest = await okay<{ id: string; supplier: string }[]>(
    orderPicks(w, e.rfq, comparison.chosen.picks),
  );
  expect(rest).toHaveLength(2);
  const lines = await orderLines(app, first[0].id);
  expect(lines[0]).toMatchObject({ supplier_quotation: e.quotations.dt });
  expect(Number(lines[0].rate)).toBe(79_000);
  expect(lines[0].material_request).toBe(e.request);

  const orders = [...first, ...rest];
  for (const one of orders) await approve(w, 'purchaseOrder', one.id);
  const dt = await rowOf(app, 'supplierQuotations', e.quotations.dt);
  // By value: cement, sand and stone of the four lines quoted.
  expect(Number(dt.progressOrdered)).toBe(87.11);
  expect((await viewOf(w, e.request)).progressOrdered).toBe(100);
  const view = await okay<{ stage: string; orders: unknown[] }>(
    call(w.admin, `/purchasing/quotations/${e.quotations.dt}`),
  );
  expect(view).toMatchObject({ stage: 'partly' });

  // Neither the request nor a quotation is cancelled while something stands on it.
  expect(
    (await step(w.admin, 'supplierQuotation', e.quotations.dt, 'cancel')).body
      .error?.reason,
  ).toBe('PURCHASING_SQ_HAS_ORDERS');
  expect(
    (await step(w.admin, 'requestForQuotation', e.rfq, 'cancel')).body.error
      ?.reason,
  ).toBe('PURCHASING_RFQ_HAS_QUOTATIONS');
  expect(
    (await step(w.admin, 'materialRequest', e.request, 'cancel')).body.error
      ?.reason,
  ).toBe('PURCHASING_MR_HAS_DOCUMENTS');

  for (const one of orders)
    expect(
      (await step(w.admin, 'purchaseOrder', one.id, 'cancel')).status,
    ).toBe(200);
  expect(
    Number(
      (await rowOf(app, 'supplierQuotations', e.quotations.dt)).progressOrdered,
    ),
  ).toBe(0);
  comparison = await comparisonOf(w, e.rfq);
  expect(comparison.chosen.total).toBe(197_420_000);

  // A cancelled quotation takes its supplier back to "not answered".
  expect(
    (await step(w.admin, 'supplierQuotation', e.quotations.pt, 'cancel'))
      .status,
  ).toBe(200);
  const back = await rowOf(app, 'requestForQuotations', e.rfq);
  expect(Number(back.progressQuoted)).toBeCloseTo(66.67, 1);
  expect(back.status).toBe('approved');
  expect((await comparisonOf(w, e.rfq)).waiting.map((one) => one.id)).toEqual([
    e.suppliers.pt,
  ]);
}

/** Checks of a save, expiry, versions, other units, dollars, a tie, and the lists. */
async function rules(app: Application, w: World) {
  const item = await newItem(w);
  const supplier = await newSupplier(w, 'An Bình');
  const other = await newSupplier(w, 'Bình Minh');
  const outsider = await newSupplier(w, 'Ngoài');
  const reason = async (reply: ReturnType<typeof call>) =>
    (await reply).body.error?.reason;

  expect(await reason(rfqDraft(w, [], [supplier]))).toBe(
    'PURCHASING_RFQ_NO_ITEMS',
  );
  expect(await reason(rfqDraft(w, [{ itemCode: item, qty: 1 }], []))).toBe(
    'PURCHASING_RFQ_NO_SUPPLIER',
  );
  expect(
    await reason(
      rfqDraft(w, [{ itemCode: item, qty: 1 }], [supplier, supplier]),
    ),
  ).toBe('PURCHASING_RFQ_DUPLICATE_SUPPLIER');

  // Another unit: a box of ten.
  const box = await create(w.admin, 'uom', { name: `Thùng ${Date.now()}` });
  const knex = await connectionOf(app).client<import('knex').Knex>();
  await knex('item_uoms').insert({
    id: `u-${Date.now()}`,
    document_id: item,
    uom: box,
    conversion_factor: 10,
  });
  const rfq = await makeRfq(
    w,
    [{ itemCode: item, qty: 100 }],
    [supplier, other],
  );

  expect(
    await reason(
      quotationDraft(w, outsider, rfq, [{ itemCode: item, qty: 1, rate: 1 }]),
    ),
  ).toBe('PURCHASING_SQ_RFQ_SUPPLIER');
  expect(
    await reason(
      quotationDraft(w, supplier, rfq, [{ itemCode: item, qty: 1, rate: 1 }], {
        validTill: addDays(-1),
      }),
    ),
  ).toBe('PURCHASING_SQ_VALID_TILL');
  expect(await reason(quotationDraft(w, supplier, rfq, []))).toBe(
    'PURCHASING_SQ_NO_ITEMS',
  );

  // Two versions of one supplier: the later one is compared.
  const older = await makeQuotation(
    w,
    supplier,
    rfq,
    [{ itemCode: item, qty: 100, rate: 900 }],
    { transactionDate: addDays(-3), deliveryDays: 9 },
  );
  const newer = await makeQuotation(
    w,
    supplier,
    rfq,
    [{ itemCode: item, qty: 10, uom: box, rate: 10_000 }],
    { deliveryDays: 9 },
  );
  // The same price a unit, delivered sooner.
  const quick = await makeQuotation(
    w,
    other,
    rfq,
    [{ itemCode: item, qty: 100, rate: 1000 }],
    { deliveryDays: 2 },
  );
  let comparison = await comparisonOf(w, rfq);
  expect(comparison.quotations.map((one) => one.id).sort()).toEqual(
    [newer, quick].sort(),
  );
  expect(comparison.rows[0].cells.map((cell) => cell.price)).toEqual([
    1000, 1000,
  ]);
  expect(comparison.rows[0].cells.map((cell) => cell.lowest)).toEqual([
    false,
    true,
  ]);

  // Past its last day: shown, never picked.
  await knex('supplier_quotations')
    .where({ id: quick })
    .update({ valid_till: addDays(-1), valid_through: addDays(-1) });
  comparison = await comparisonOf(w, rfq);
  expect(comparison.quotations.find((one) => one.id === quick)).toMatchObject({
    expired: true,
  });
  expect(comparison.rows[0].cells[0]).toMatchObject({ lowest: true });
  expect(
    await reason(
      orderPicks(w, rfq, [
        {
          requestItemId: comparison.rows[0].requestItemId,
          quotationItemId: comparison.rows[0].cells[1].quotationItemId!,
        },
      ]),
    ),
  ).toBe('PURCHASING_SQ_EXPIRED');
  expect(await reason(orderPicks(w, rfq, []))).toBe(
    'PURCHASING_CMP_NOTHING_PICKED',
  );

  const counts = async (tab: string) =>
    okay<{ total: number; rows: { id: string; stage: string }[] }>(
      call(w.admin, `/purchasing/quotations?tab=${tab}&pageSize=100`),
    );
  const expired = await counts('expired');
  expect(expired.rows.map((row) => row.id)).toContain(quick);
  expect(expired.rows.every((row) => row.stage === 'expired')).toBe(true);
  const valid = await counts('valid');
  expect(valid.rows.map((row) => row.id)).not.toContain(quick);
  expect(valid.rows.map((row) => row.id)).toEqual(
    expect.arrayContaining([older, newer]),
  );
  const rfqs = await okay<{ counts: Record<string, number> }>(
    call(w.admin, '/purchasing/rfqs?tab=waiting'),
  );
  expect(rfqs.counts.all).toBeGreaterThan(0);

  // The box of ten is ordered in boxes.
  const orders = await okay<{ id: string }[]>(
    orderPicks(w, rfq, comparison.chosen.picks),
  );
  const [line] = await orderLines(app, orders[0].id);
  expect([Number(line.qty), line.uom, Number(line.rate)]).toEqual([
    10,
    box,
    10_000,
  ]);

  // Dollars: compared in the company's currency, ordered in dollars.
  await connectionOf(app)
    .query.updateTable('currencies')
    .set({ active: true })
    .where('name', '=', 'USD')
    .execute();
  const dollars = await newSupplier(w, 'Overseas', { defaultCurrency: 'USD' });
  const abroad = await makeRfq(
    w,
    [{ itemCode: item, qty: 10 }],
    [dollars, supplier],
  );
  await makeQuotation(
    w,
    dollars,
    abroad,
    [{ itemCode: item, qty: 10, rate: 2 }],
    { conversionRate: 25_000 },
  );
  await makeQuotation(w, supplier, abroad, [
    { itemCode: item, qty: 10, rate: 60_000 },
  ]);
  comparison = await comparisonOf(w, abroad);
  expect(comparison.rows[0].cells.map((cell) => cell.price)).toEqual([
    50_000, 60_000,
  ]);
  expect(comparison.footnotes).toEqual([
    expect.objectContaining({ currency: 'USD', conversionRate: 25_000 }),
  ]);
}

/** "Lập đơn mua" of one quotation: what is left of each line, with or without a request for quotation. */
async function fromQuotation(app: Application, testApp: TestApp, w: World) {
  const [first, second] = [await newItem(w), await newItem(w)];
  const supplier = await newSupplier(w, 'Lẻ');
  const quotation = await makeQuotation(w, supplier, null, [
    { itemCode: first, qty: 10, rate: 500 },
    { itemCode: second, qty: 4, rate: 900 },
  ]);
  const button = () =>
    okay<{
      actions: {
        createOrders: { enabled: boolean; reason: string | null };
      };
    }>(call(w.admin, `/purchasing/quotations/${quotation}`)).then(
      (view) => view.actions.createOrders,
    );
  expect(await button()).toMatchObject({ enabled: true, reason: null });

  // The items name no warehouse and there is no request for quotation: the person is asked for one.
  expect(await button()).toMatchObject({ needsWarehouse: true });
  expect((await orderQuotation(w, quotation)).body.error?.reason).toBe(
    'PURCHASING_PO_WAREHOUSE',
  );
  const [order] = await okay<{ id: string }[]>(
    orderQuotation(w, quotation, w.admin, w.warehouse),
  );
  const lines = await orderLines(app, order.id);
  expect(lines.map((line) => [Number(line.qty), Number(line.rate)])).toEqual([
    [10, 500],
    [4, 900],
  ]);
  expect(lines[0]).toMatchObject({ supplier_quotation: quotation });
  // The draft counts: nothing is left.
  expect(await button()).toMatchObject({
    enabled: false,
    reason: 'nothingLeft',
  });
  expect((await orderQuotation(w, quotation)).body.error?.reason).toBe(
    'PURCHASING_SQ_ALL_ORDERED',
  );

  await approve(w, 'purchaseOrder', order.id);
  expect(
    Number((await rowOf(app, 'supplierQuotations', quotation)).progressOrdered),
  ).toBe(100);

  // Past its last day, or not confirmed: refused.
  const old = await makeQuotation(w, supplier, null, [
    { itemCode: first, qty: 1, rate: 1 },
  ]);
  const knex = await connectionOf(app).client<import('knex').Knex>();
  await knex('supplier_quotations')
    .where({ id: old })
    .update({ valid_till: addDays(-1), valid_through: addDays(-1) });
  expect((await orderQuotation(w, old)).body.error?.reason).toBe(
    'PURCHASING_SQ_EXPIRED',
  );
  const draft = await made(
    quotationDraft(w, supplier, null, [{ itemCode: first, qty: 1, rate: 1 }]),
  );
  expect((await orderQuotation(w, draft)).body.error?.reason).toBe(
    'PURCHASING_SQ_CLOSED',
  );

  const blind = await personWith(app, testApp, w, {
    supplierQuotation: ['view'],
    purchaseOrder: ['view', 'create'],
  });
  const open = await makeQuotation(w, supplier, null, [
    { itemCode: first, qty: 1, rate: 1 },
  ]);
  expect((await orderQuotation(w, open, blind)).status).toBe(403);
  const stranger = await strangerOf(testApp, w);
  expect([403, 404]).toContain(
    (await orderQuotation(w, open, stranger)).status,
  );
}

/** Without the books, without the item, without foreign currencies, and who may. */
async function switchedOffAndRights(
  app: Application,
  testApp: TestApp,
  w: World,
) {
  const item = await newItem(w);
  const supplier = await newSupplier(w, 'Tân Lập');
  const toggle = async (disabled: string[]) => {
    const state = (await call(w.admin, '/features/settings')).body
      .data as unknown as { version: number };
    await okay(
      call(
        w.admin,
        '/features/settings',
        send({ version: state.version, disabled }, 'PUT'),
      ),
    );
  };

  await books(app, true, w.admin);
  const rfq = await makeRfq(w, [{ itemCode: item, qty: 5 }], [supplier]);
  await makeQuotation(w, supplier, rfq, [{ itemCode: item, qty: 5, rate: 7 }]);
  const comparison = await comparisonOf(w, rfq);
  const [order] = await okay<{ id: string }[]>(
    orderPicks(w, rfq, comparison.chosen.picks),
  );
  await approve(w, 'purchaseOrder', order.id);
  await books(app, false, w.admin);

  await toggle(['foreignCurrency']);
  const local = await made(
    quotationDraft(w, supplier, null, [{ itemCode: item, qty: 1, rate: 1 }]),
  );
  expect((await rowOf(app, 'supplierQuotations', local)).currency).toBe('VND');
  expect(
    (
      await quotationDraft(
        w,
        supplier,
        null,
        [{ itemCode: item, qty: 1, rate: 1 }],
        { currency: 'USD', conversionRate: 25_000 },
      )
    ).status,
  ).not.toBe(201);

  await toggle(['quotations']);
  for (const url of [
    '/purchasing/rfqs',
    '/purchasing/quotations',
    `/purchasing/rfqs/${rfq}/comparison`,
    `/documents/requestForQuotation/records/${rfq}`,
  ])
    expect({ url, status: (await call(w.admin, url)).status }).not.toEqual({
      url,
      status: 200,
    });
  // Orders and material requests go on as before, without the link to a quotation.
  const request = await makeRequest(w, [{ itemCode: item, qty: 2, supplier }]);
  await approve(w, 'materialRequest', request);
  expect((await viewOf(w, request)).actions).toMatchObject({
    createRfq: { shown: false },
    createOrders: { enabled: true },
  });
  const plain = await okay<{ items?: unknown; lines: { items: Row[] } }>(
    call(w.admin, `/documents/purchaseOrder/records/${order.id}`),
  );
  expect(plain.lines.items[0]).not.toHaveProperty('supplierQuotation');
  await toggle([]);

  const anonymous = await testApp.fetch(
    new Request(
      `http://localhost${testApp.publicBasePath}/api/purchasing/rfqs`,
    ),
  );
  expect(anonymous.status).toBe(401);
  const stranger = await strangerOf(testApp, w);
  for (const url of ['/purchasing/rfqs', '/purchasing/quotations']) {
    const reply = await call(stranger, url);
    expect({
      url,
      closed: reply.status === 403 || reply.body.data !== undefined,
    }).toEqual({ url, closed: true });
  }
  const rows = (await connectionOf(app)
    .query.selectFrom('requestForQuotationSuppliers')
    .select(['id'])
    .where('documentId', '=', rfq)
    .execute()) as { id: string }[];
  for (const [url, init] of [
    [`/purchasing/rfqs/${rfq}`],
    [`/purchasing/rfqs/${rfq}/comparison`],
    [`/purchasing/rfqs/${rfq}/suppliers/${rows[0].id}/pdf`],
    [`/purchasing/rfqs/${rfq}/createQuotation`, send({ supplier })],
    [
      `/purchasing/rfqs/${rfq}/comparison/createOrders`,
      send({ picks: comparison.chosen.picks }),
    ],
  ] as const) {
    const reply = await call(stranger, url, init);
    expect([
      { url, status: 403 },
      { url, status: 404 },
    ]).toContainEqual({ url, status: reply.status });
  }

  // Sees quotations without their prices.
  const blind = await personWith(app, testApp, w, {
    requestForQuotation: ['view', 'submit'],
    supplierQuotation: ['view'],
    purchaseOrder: ['view', 'create'],
  });
  const hidden = await comparisonOf(w, rfq, blind);
  const text = JSON.stringify(hidden);
  expect(hidden.chosen.total).toBeNull();
  expect(hidden.rows[0].cells[0]).toMatchObject({
    price: null,
    amount: null,
  });
  expect(text).not.toMatch(/"(price|amount|rate|total|difference)":\d/u);
  expect(hidden.actions.createOrders).toMatchObject({
    enabled: false,
    reason: 'noPrice',
  });
  expect(
    (
      await call(
        blind,
        `/purchasing/rfqs/${rfq}/comparison/createOrders`,
        send({ picks: comparison.chosen.picks }),
      )
    ).status,
  ).toBe(403);
  const quotations = await okay<{ rows: Row[] }>(
    call(blind, '/purchasing/quotations'),
  );
  expect(quotations.rows.length).toBeGreaterThan(0);
  for (const row of quotations.rows) {
    expect(row).not.toHaveProperty('grandTotal');
    expect(row).not.toHaveProperty('total');
    expect(row).not.toHaveProperty('baseGrandTotal');
  }
}

/** The supplier's file, with no mail set up. */
async function printed(app: Application, w: World) {
  const item = await newItem(w);
  const mine = await newSupplier(w, 'Sông Hồng', {
    email: 'ban@example.test',
    address: 'Số 1 đường Mẫu',
  });
  const theirs = await newSupplier(w, 'Cửu Long');
  const rfq = await makeRfq(w, [{ itemCode: item, qty: 3 }], [mine, theirs], {
    remarks: 'ghi chú nội bộ riêng',
  });
  const view = await okay<{
    subject: string;
    suppliers: { rowId: string; supplier: { id: string; name: string } }[];
    actions: Record<string, { enabled: boolean; reason: string | null }>;
  }>(call(w.admin, `/purchasing/rfqs/${rfq}`));
  expect(view.subject).toMatch(
    /^(Đề nghị báo giá|Request for quotation) YCBG-/u,
  );
  expect(view.actions.send).toMatchObject({
    enabled: false,
    reason: 'mailNotConfigured',
  });
  expect(view.actions.pdf).toMatchObject({ enabled: true });
  const row = view.suppliers.find((one) => one.supplier.id === mine)!;
  const other = view.suppliers.find((one) => one.supplier.id === theirs)!;
  const refused = await call(
    w.admin,
    `/purchasing/rfqs/${rfq}/send`,
    send({ supplierRows: [row.rowId] }),
  );
  expect(refused.body.error?.reason).toBe('PURCHASING_MAIL_NOT_CONFIGURED');

  const response = await w.admin.fetch(
    `/purchasing/rfqs/${rfq}/suppliers/${row.rowId}/pdf`,
  );
  expect(response.status).toBe(200);
  expect(response.headers.get('content-type')).toBe('application/pdf');
  const { execFileSync } = await import('node:child_process');
  const words = execFileSync('pdftotext', ['-layout', '-', '-'], {
    input: Buffer.from(await response.arrayBuffer()),
  }).toString();
  expect(words).toMatch(/ĐỀ NGHỊ BÁO GIÁ|REQUEST FOR QUOTATION/u);
  expect(words).toContain(row.supplier.name);
  expect(words).toContain('Số 1 đường Mẫu');
  expect(words).not.toContain(other.supplier.name);
  expect(words).not.toContain('nội bộ riêng');
}

// One installed application for the file: the chart is loaded once.
test('quotes from asking to ordering', async ({ app, testApp }) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  await compareAndOrder(app, w);
  await rules(app, w);
  await fromQuotation(app, testApp, w);
  await switchedOffAndRights(app, testApp, w);
  await printed(app, w);
}, 900_000);

/* eslint-disable vitest/no-standalone-expect -- `mailing` is `test` with a mail server set up; the rule does not know it. */
mailing(
  'one letter a supplier, sent once',
  async ({ app, testApp }) => {
    const w = await buildWorld(app, testApp, 'vn_tt99_2025');
    const item = await newItem(w);
    const first = await newSupplier(w, 'Hải Đăng', {
      email: 'haidang@example.test',
    });
    const second = await newSupplier(w, 'Kim Long', {
      email: 'kimlong@example.test',
    });
    const silent = await newSupplier(w, 'Không Thư');
    const spied = vi
      .spyOn(app.container.resolve(notificationServiceToken), 'send')
      .mockImplementation(async () => ({}) as never);
    const rfq = await made(
      rfqDraft(w, [{ itemCode: item, qty: 3 }], [first, second, silent]),
    );
    const view = () =>
      okay<{
        suppliers: {
          rowId: string;
          supplier: { id: string; name: string };
          emailSentAt: string | null;
        }[];
        actions: Record<string, { enabled: boolean; reason: string | null }>;
      }>(call(w.admin, `/purchasing/rfqs/${rfq}`));
    const rows = (await view()).suppliers;
    const rowOfSupplier = (id: string) =>
      rows.find((one) => one.supplier.id === id)!.rowId;
    const operation = () => `${Date.now()}.${randomUUID()}`;
    const [k0, k1, k2] = [operation(), operation(), operation()];
    const post = (supplierRows: string[], key: string) => {
      const init = send({ supplierRows });
      return w.admin.fetch(`/purchasing/rfqs/${rfq}/send`, {
        ...init,
        headers: { ...(init?.headers as object), 'Idempotency-Key': key },
      });
    };
    const early = await post([rowOfSupplier(first)], operation());
    expect({ status: early.status, body: await early.json() }).toMatchObject({
      status: 400,
    });
    await approve(w, 'requestForQuotation', rfq);
    expect((await view()).actions.send).toMatchObject({ enabled: true });

    const missing = await post(
      [rowOfSupplier(first), rowOfSupplier(silent)],
      k0,
    );
    expect(missing.status).toBe(400);
    expect(spied).not.toHaveBeenCalled();

    const chosen = [rowOfSupplier(first), rowOfSupplier(second)];
    const done = await post(chosen, k1);
    expect({ status: done.status, body: await done.json() }).toMatchObject({
      status: 200,
    });
    expect(spied).toHaveBeenCalledTimes(2);
    const letters = spied.mock.calls.map(
      ([input]) =>
        input as unknown as {
          messages: {
            mail: {
              to: string;
              subject: string;
              text: string;
              attachments: { filename: string; file: { key: string } }[];
            };
          };
        },
    );
    expect(letters.map((letter) => letter.messages.mail.to).sort()).toEqual([
      'haidang@example.test',
      'kimlong@example.test',
    ]);
    expect(letters[0].messages.mail.subject).toContain('YCBG-');
    expect(letters[0].messages.mail.attachments).toHaveLength(1);
    expect(letters[0].messages.mail.attachments[0].file.key).not.toBe(
      letters[1].messages.mail.attachments[0].file.key,
    );
    expect((await view()).suppliers[0].emailSentAt).toBeTruthy();

    // The same request again sends nothing; a new one does.
    expect((await post(chosen, k1)).status).toBe(200);
    expect(spied).toHaveBeenCalledTimes(2);
    expect((await post([chosen[0]], k2)).status).toBe(200);
    expect(spied).toHaveBeenCalledTimes(3);
  },
  900_000,
);
