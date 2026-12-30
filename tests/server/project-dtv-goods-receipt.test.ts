// @vitest-environment node
import type { Application } from '@nocobase/app-server/application';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { createAppTest } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect, vi } from 'vitest';

import { readCompany } from '../../server/accounting/company.js';
import { approvalServiceToken } from '../../server/approval/service.js';
import { documentServiceToken } from '../../server/documents/service.js';
import { featuresServiceToken } from '../../server/features/service.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { requestTelemetryStore } from '../../server/telemetry/request-store.js';
import {
  call,
  connectionOf,
  create,
  send,
  step,
  TODAY,
  until,
  type Reply,
  type Row,
} from './accounting-fx-world.js';
import {
  cancelBehind,
  draft,
  DTV_CONFIG,
  dtvWorld,
  figuresOf,
  named,
  newItem,
  newSupplier,
  ok,
  ordered,
  personWith,
  RECEIPT,
  received,
  slipRow,
  traces,
  type DtvWorld,
} from './project-dtv-world.js';

/**
 * Phiếu nhập kho (docs/superpowers/specs/2026-12-28-dtvina-design.md, 3.3): the person sees one slip; the server writes the
 * core's purchase invoice in the same transaction, so stock, the order's progress and the debt are the core's own figures.
 */
vi.setConfig({ testTimeout: 300_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: DTV_CONFIG,
});

let built: Promise<DtvWorld> | undefined;
const world = (
  app: Application,
  testApp: Parameters<typeof dtvWorld>[1],
): Promise<DtvWorld> => (built ??= dtvWorld(app, testApp));

test('nhập từng phần: tồn, đang về, nợ, trạng thái đơn đúng sau mỗi lần', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const order = await ordered(app, w, supplier, [
    { itemCode: item, qty: 100, rate: 1000 },
  ]);
  const x = { item, supplier, purchaseOrder: order.id };
  expect(await figuresOf(app, w, x)).toMatchObject({
    stock: 0,
    incoming: 100,
    received: 0,
    payable: 0,
  });

  await received(w, [{ itemId: item, qty: 40 }], order);
  const first = await figuresOf(app, w, x);
  expect(first).toMatchObject({
    stock: 40,
    incoming: 60,
    received: 40,
    payable: 44_000,
    averageRate: 1000,
  });
  expect(first.orderStatus).not.toBe('completed');

  await received(w, [{ itemId: item, qty: 60 }], order);
  expect(await figuresOf(app, w, x)).toMatchObject({
    stock: 100,
    incoming: 0,
    received: 100,
    payable: 110_000,
    averageRate: 1000,
    orderStatus: 'completed',
  });
});

test('hỏng ở bước duyệt phiếu ngầm: không còn gì trong purchase_invoices, stock_ledger_entries', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const order = await ordered(app, w, supplier, [
    { itemCode: item, qty: 10, rate: 1000 },
  ]);
  const x = { item, supplier, purchaseOrder: order.id };
  const id = ok(
    await draft(w.admin, w, [{ itemId: item, qty: 4 }], order),
    201,
  );
  const before = {
    rows: await traces(app),
    figures: await figuresOf(app, w, x),
  };

  // The hidden invoice is written by then and about to be approved: the failure comes after the first write.
  let reached = false;
  const release = app.container
    .resolve(documentServiceToken)
    .useBeforeApproval('purchaseInvoice', async () => {
      reached = true;
      expect((await traces(app)).purchase_invoices).toBe(
        before.rows.purchase_invoices + 1,
      );
      throw new Error('hỏng giữa chừng');
    });
  try {
    const failed = await step(w.admin, RECEIPT, id, 'submit');
    expect(failed.status).toBeGreaterThanOrEqual(400);
  } finally {
    release();
  }
  expect(reached).toBe(true);
  expect(await traces(app)).toEqual(before.rows);
  expect(await figuresOf(app, w, x)).toEqual(before.figures);
  expect(await slipRow(app, id)).toMatchObject({
    status: 'draft',
    hidden_id: null,
  });

  // Nothing is stuck: the same slip goes through once the cause is gone.
  ok(await step(w.admin, RECEIPT, id, 'submit'), 200);
  expect((await figuresOf(app, w, x)).stock).toBe(4);
});

const cancelled = async (w: DtvWorld, id: string): Promise<void> => {
  ok(await step(w.admin, RECEIPT, id, 'cancel'), 200);
};

test('giá bình quân: 10 × 1.000 rồi 10 × 2.000 cho averageRate 1.500', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  for (const rate of [1000, 2000]) {
    const order = await ordered(app, w, supplier, [
      { itemCode: item, qty: 10, rate },
    ]);
    await received(w, [{ itemId: item, qty: 10 }], order);
  }
  expect(await figuresOf(app, w, { item, supplier })).toMatchObject({
    stock: 20,
    averageRate: 1500,
    payable: 33_000,
  });
  // Counted at once, not by the job that recounts after a back-dated voucher.
  const knex = await connectionOf(app).client<Knex>();
  expect(
    await knex('repost_item_valuations').where({ item_code: item }),
  ).toEqual([]);
});

test('hủy phiếu nhập cuối: mọi số trở lại như trước, đơn mở lại', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const order = await ordered(app, w, supplier, [
    { itemCode: item, qty: 10, rate: 1000 },
  ]);
  const x = { item, supplier, purchaseOrder: order.id };
  const untouched = await figuresOf(app, w, x);
  const first = await received(w, [{ itemId: item, qty: 4 }], order);
  const before = await figuresOf(app, w, x);
  const last = await received(w, [{ itemId: item, qty: 6 }], order);
  expect((await figuresOf(app, w, x)).orderStatus).toBe('completed');

  await cancelled(w, last);
  expect(await figuresOf(app, w, x)).toEqual(before);
  expect((await slipRow(app, last)).status).toBe('cancelled');
  // What was given back can come in again.
  await cancelled(w, await received(w, [{ itemId: item, qty: 6 }], order));

  await cancelled(w, first);
  const after = await figuresOf(app, w, x);
  expect({ ...after, averageRate: 0 }).toEqual({
    ...untouched,
    averageRate: 0,
  });
});

test('nhập vượt đơn bị từ chối và không để lại hóa đơn, dòng kho hay phiếu đã duyệt', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const order = await ordered(app, w, supplier, [
    { itemCode: item, qty: 10, rate: 1000 },
  ]);
  const x = { item, supplier, purchaseOrder: order.id };
  await received(w, [{ itemId: item, qty: 7 }], order);
  const before = {
    rows: await traces(app),
    figures: await figuresOf(app, w, x),
  };

  const id = ok(
    await draft(w.admin, w, [{ itemId: item, qty: 4 }], order),
    201,
  );
  const refused = await step(w.admin, RECEIPT, id, 'submit');
  expect(refused.status).toBe(400);
  // The person is told about the slip and its order, not about an invoice they never see.
  expect(refused.body.error).toMatchObject({
    reason: 'QUANTITY_EXCEEDED',
    fieldViolations: [{ field: 'lines.items.0.qty' }],
    // 7 of 10 are in, and the setup lets 5 % more come.
    metadata: { left: 3.5 },
  });
  expect(await traces(app)).toEqual(before.rows);
  expect(await figuresOf(app, w, x)).toEqual(before.figures);
  expect((await slipRow(app, id)).status).toBe('draft');

  // Two lines of one slip that pass the order only together are refused as well.
  const both = ok(
    await draft(
      w.admin,
      w,
      [
        { itemId: item, qty: 2 },
        { itemId: item, qty: 2 },
      ],
      order,
    ),
    201,
  );
  expect((await step(w.admin, RECEIPT, both, 'submit')).status).toBe(400);
  expect(await traces(app)).toEqual(before.rows);
});

test('nhập không qua đơn: có nhà cung cấp thì payable tăng, không có thì payable bằng 0', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const owed = await received(
    w,
    [{ itemId: item, qty: 10, rate: 1000, vatPercent: 8 }],
    undefined,
    { supplierId: supplier },
  );
  expect(await figuresOf(app, w, { item, supplier })).toMatchObject({
    stock: 10,
    averageRate: 1000,
    payable: 10_800,
  });
  expect(Number((await slipRow(app, owed)).total_amount)).toBe(10_800);

  const before = await traces(app);
  const free = await received(w, [{ itemId: item, qty: 10, rate: 3000 }]);
  const after = await traces(app);
  expect(after.purchase_invoices).toBe(before.purchase_invoices);
  expect(after.payment_ledger_entries).toBe(before.payment_ledger_entries);
  // Goods of today go in after what is there. A slip taken for a back-dated one leaves its value to a job, and the average
  // price is wrong until the job has run.
  const knex = await connectionOf(app).client<Knex>();
  expect(
    await knex('repost_item_valuations').where({ item_code: item }),
  ).toEqual([]);
  expect(await figuresOf(app, w, { item, supplier })).toMatchObject({
    stock: 20,
    averageRate: 2000,
    payable: 10_800,
  });
  await cancelled(w, free);
  expect((await figuresOf(app, w, { item })).stock).toBe(10);
});

test('nhập không qua đơn, hai mức VAT trên một phiếu: nợ cộng đúng từng mức', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  await received(
    w,
    [
      { itemId: item, qty: 10, rate: 1000, vatPercent: 8 },
      { itemId: item, qty: 10, rate: 2000, vatPercent: 10 },
      { itemId: item, qty: 10, rate: 3000 },
    ],
    undefined,
    { supplierId: supplier },
  );
  // 10.800 + 22.000 + 30.000; the tax is not part of what the goods cost.
  expect(await figuresOf(app, w, { item, supplier })).toMatchObject({
    stock: 30,
    averageRate: 2000,
    payable: 62_800,
  });
});

test('đơn vị đặt khác đơn vị kho: PO 5 cây, 1 cây = 6 kg → stock 30, nợ theo 5 cây', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const bar = await create(w.admin, 'uom', { name: named('Cây') });
  const item = await newItem(w, {
    lines: { uoms: [{ values: { uom: bar, conversionFactor: 6 } }] },
  });
  const supplier = await newSupplier(w);
  const order = await ordered(app, w, supplier, [
    { itemCode: item, qty: 5, rate: 60_000, uom: bar },
  ]);
  const x = { item, supplier, purchaseOrder: order.id };
  await received(w, [{ itemId: item, qty: 2 }], order);
  expect(await figuresOf(app, w, x)).toMatchObject({
    stock: 12,
    incoming: 18,
    received: 2,
    payable: 132_000,
  });
  await received(w, [{ itemId: item, qty: 3 }], order);
  expect(await figuresOf(app, w, x)).toMatchObject({
    stock: 30,
    incoming: 0,
    received: 5,
    averageRate: 10_000,
    payable: 330_000,
    orderStatus: 'completed',
  });
});

test('hai dòng cùng mã khác giá: nhập dòng hai chỉ tăng received của dòng hai', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const order = await ordered(app, w, supplier, [
    { itemCode: item, qty: 10, rate: 1000 },
    { itemCode: item, qty: 10, rate: 2000 },
  ]);
  await received(w, [{ itemId: item, qty: 3, from: 1 }], order);
  const knex = await connectionOf(app).client<Knex>();
  const lines = (await knex('purchase_order_items')
    .where({ document_id: order.id })
    .orderBy('sort')) as Row[];
  expect(
    lines.map((line) => [
      Number(line.received_qty ?? 0),
      Number(line.invoiced_qty ?? 0),
    ]),
  ).toEqual([
    [0, 0],
    [3, 3],
  ]);
  expect(await figuresOf(app, w, { item, supplier })).toMatchObject({
    averageRate: 2000,
    payable: 6600,
  });
});

test('số lẻ 2.375 giữ nguyên; số 0 và số âm bị từ chối', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const order = await ordered(app, w, supplier, [
    { itemCode: item, qty: 5, rate: 100_000 },
  ]);
  const id = await received(w, [{ itemId: item, qty: 2.375 }], order);
  expect(
    await figuresOf(app, w, { item, supplier, purchaseOrder: order.id }),
  ).toMatchObject({
    stock: 2.375,
    incoming: 2.625,
    received: 2.375,
    payable: 261_250,
  });
  const knex = await connectionOf(app).client<Knex>();
  const line = (await knex('dtv_goods_receipt_items')
    .where({ document_id: id })
    .first()) as Row;
  expect(Number(line.qty)).toBe(2.375);

  const slips = async () =>
    Number(
      ((await knex('dtv_goods_receipts').count({ n: '*' }).first()) as Row).n,
    );
  const before = await slips();
  for (const qty of [0, -1])
    for (const from of [order, undefined]) {
      const refused = await draft(
        w.admin,
        w,
        [{ itemId: item, qty, rate: 1000 }],
        from,
      );
      expect([qty, refused.status, refused.body.error?.reason]).toEqual([
        qty,
        400,
        'INVALID_VALUE',
      ]);
    }
  expect(await slips()).toBe(before);
});

test('người chỉ có quyền phiếu nhập kho nhập được, không có quyền purchaseInvoice; người không có quyền nhận 403', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const order = await ordered(app, w, supplier, [
    { itemCode: item, qty: 10, rate: 1000 },
  ]);
  const clerk = await personWith(app, testApp, w, {
    [RECEIPT]: ['view', 'create', 'update', 'submit', 'cancel'],
    purchaseOrder: ['view'],
  });
  const rows = [{ itemId: item, qty: 4 }];
  const id = ok(await draft(clerk, w, rows, order), 201);
  ok(await step(clerk, RECEIPT, id, 'submit'), 200);
  // They hold no right on prices: the order's are used all the same.
  expect(
    await figuresOf(app, w, { item, supplier, purchaseOrder: order.id }),
  ).toMatchObject({ stock: 4, received: 4, payable: 4400 });
  const seen = await call(clerk, `/documents/${RECEIPT}/records/${id}`);
  expect(seen.status).toBe(200);
  expect(JSON.stringify(seen.body)).not.toMatch(
    /totalAmount|"rate"|vatPercent|hidden/u,
  );
  // Confirming the slip opened nothing else to them.
  const { hidden_id: hidden } = await slipRow(app, id);
  expect(
    (await call(clerk, `/documents/purchaseInvoice/records/${String(hidden)}`))
      .status,
  ).toBeGreaterThanOrEqual(403);
  ok(await step(clerk, RECEIPT, id, 'cancel'), 200);
  expect((await figuresOf(app, w, { item })).stock).toBe(0);

  const stranger = await personWith(app, testApp, w, {
    purchaseOrder: ['view'],
  });
  expect((await draft(stranger, w, rows, order)).status).toBe(403);
  const waiting = ok(await draft(clerk, w, rows, order), 201);
  const reader = await personWith(app, testApp, w, {
    [RECEIPT]: ['view', 'create'],
    purchaseOrder: ['view'],
  });
  expect((await step(reader, RECEIPT, waiting, 'submit')).status).toBe(403);
  expect((await figuresOf(app, w, { item })).stock).toBe(0);
});

test('nhật ký phiếu nhập ghi đúng người bấm', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const order = await ordered(app, w, supplier, [
    { itemCode: item, qty: 10, rate: 1000 },
  ]);
  const clerk = await personWith(app, testApp, w, {
    [RECEIPT]: ['view', 'submit', 'cancel'],
  });
  // One person writes it, another confirms and cancels it.
  const id = ok(
    await draft(w.admin, w, [{ itemId: item, qty: 4 }], order),
    201,
  );
  ok(await step(clerk, RECEIPT, id, 'submit'), 200);
  ok(await step(clerk, RECEIPT, id, 'cancel'), 200);
  const hidden = String((await slipRow(app, id)).hidden_id);
  const knex = await connectionOf(app).client<Knex>();
  const trail = (objectId: string) =>
    until(
      async () =>
        (await knex('audit_events')
          .where({ object_id: objectId })
          .whereIn('action', ['record.transition', 'record.cancel'])
          .orderBy('occurred_at')) as Row[],
      (rows) => rows.length >= 2,
    );
  const who = (rows: Row[]) =>
    rows.map((row) => [row.action, row.actor_type, row.actor_id]);
  const both = [
    ['record.transition', 'user', clerk.userId],
    ['record.cancel', 'user', clerk.userId],
  ];
  expect(who(await trail(id))).toEqual(both);
  // The voucher behind it names them too, not "the system".
  expect(who(await trail(hidden))).toEqual(both);
});

test('chiết khấu cả đơn chia theo từng lần nhập, cộng lại đúng tổng đơn', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  // Off the goods, before the tax: (7 × 1.000 less 1.000) and 10 %, whose sevenths do not come out even.
  const order = await ordered(
    app,
    w,
    supplier,
    [{ itemCode: item, qty: 7, rate: 1000 }],
    { discountAmount: 1000, applyDiscountOn: 'netTotal' },
  );
  const knex = await connectionOf(app).client<Knex>();
  const head = (await knex('purchase_orders')
    .where({ id: order.id })
    .first()) as Row;
  expect(Number(head.grand_total)).toBe(6600);
  const x = { item, supplier, purchaseOrder: order.id };
  await received(w, [{ itemId: item, qty: 3 }], order);
  // 3.000 less 3/7 of 1.000, and 10 %.
  expect((await figuresOf(app, w, x)).payable).toBe(2828);
  await received(w, [{ itemId: item, qty: 2 }], order);
  await received(w, [{ itemId: item, qty: 2 }], order);
  const all = await figuresOf(app, w, x);
  expect(all).toMatchObject({ stock: 7, orderStatus: 'completed' });
  expect(all.payable).toBe(6600);
  const parts = (await knex('purchase_invoices')
    .where({ supplier })
    .sum({ total: 'discount_amount' })
    .first()) as Row;
  expect(Number(parts.total)).toBe(1000);
});

test('loại hóa đơn mua đang đóng: vẫn nhập và hủy được, không ai đọc được hóa đơn', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const order = await ordered(app, w, supplier, [
    { itemCode: item, qty: 10, rate: 1000 },
  ]);
  const x = { item, supplier, purchaseOrder: order.id };
  // What the key of a later task does (`dtvPapers`), on the answer every part of the server reads.
  const features = app.container.resolve(featuresServiceToken);
  const closed = features.closed.bind(features);
  const spy = vi
    .spyOn(features, 'closed')
    .mockImplementation(async (connection) => {
      const now = await closed(connection);
      return { ...now, types: new Set([...now.types, 'purchaseInvoice']) };
    });
  try {
    const id = await received(w, [{ itemId: item, qty: 10 }], order);
    expect(await figuresOf(app, w, x)).toMatchObject({
      stock: 10,
      payable: 11_000,
      orderStatus: 'completed',
    });
    const hidden = String((await slipRow(app, id)).hidden_id);
    expect(
      (await call(w.admin, `/documents/purchaseInvoice/records/${hidden}`))
        .status,
    ).toBe(404);
    await cancelled(w, id);
    expect(await figuresOf(app, w, x)).toMatchObject({
      stock: 0,
      incoming: 10,
      payable: 0,
    });
  } finally {
    spy.mockRestore();
  }
});

test('quy trình duyệt gắn vào hóa đơn mua: phiếu bị từ chối trọn, không treo', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const order = await ordered(app, w, supplier, [
    { itemCode: item, qty: 10, rate: 1000 },
  ]);
  const boss = await personWith(app, testApp, w, {});
  await app.container.resolve(approvalServiceToken).createFlow(boss.userId, {
    type: 'purchaseInvoice',
    title: named('Duyệt hóa đơn'),
    definition: {
      conditions: [{ field: 'supplier', op: 'eq', value: supplier }],
      levels: [
        {
          title: 'Sếp',
          groups: [{ sources: [{ kind: 'user', userIds: [boss.userId] }] }],
        },
      ],
    },
  });
  const id = ok(
    await draft(w.admin, w, [{ itemId: item, qty: 4 }], order),
    201,
  );
  const before = await traces(app);
  const refused = await step(w.admin, RECEIPT, id, 'submit');
  expect([refused.status, refused.body.error?.reason]).toEqual([
    400,
    'RULE_REJECTED',
  ]);
  expect(await traces(app)).toEqual(before);
  expect((await slipRow(app, id)).status).toBe('draft');
});

test('việc nhận hàng và lập hóa đơn của đơn giao cho người khác: thủ kho vẫn nhập được', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const head = await personWith(app, testApp, w, {});
  const unit = `u${head.userId.slice(0, 6).toLowerCase()}`;
  ok(
    await call(
      w.admin,
      '/org/units',
      send({ id: unit, title: 'Phòng khác', headId: head.userId }),
    ),
    201,
  );
  for (const id of ['purchaseOrder.receive', 'purchaseOrder.invoice'])
    ok(
      await call(
        w.admin,
        `/work/steps/${id}`,
        send(
          {
            enabled: true,
            targetRule: 'fixed',
            targetUnitId: unit,
            dispatchDueHours: 2,
            workDueHours: 4,
            expectedVersion: 0,
          },
          'PUT',
        ),
      ),
      200,
    );
  for (const docType of ['purchaseReceipt', 'purchaseInvoice'])
    await connectionOf(app)
      .query.insertInto('workReceivers')
      .values({
        docType,
        roleKey: 'phongkhac',
        mode: 'dispatch',
        assigneeId: null,
        version: 1,
        updatedById: 'test',
        updatedAt: new Date(),
      })
      .execute();
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const order = await ordered(app, w, supplier, [
    { itemCode: item, qty: 10, rate: 1000 },
  ]);
  const knex = await connectionOf(app).client<Knex>();
  const work = async () =>
    (await knex('work_items').where({ source_id: order.id })) as Row[];
  // The work of the order is somebody else's by now, or this proves nothing.
  expect((await work()).map((one) => one.status)).toEqual(['queued']);

  const clerk = await personWith(app, testApp, w, {
    [RECEIPT]: ['view', 'create', 'submit'],
    purchaseOrder: ['view'],
  });
  const id = ok(await draft(clerk, w, [{ itemId: item, qty: 10 }], order), 201);
  ok(await step(clerk, RECEIPT, id, 'submit'), 200);
  expect((await figuresOf(app, w, { item })).stock).toBe(10);
  // And it is done, since the goods are in.
  expect((await work()).map((one) => one.status)).toEqual(['done']);
});

test('phiếu chỉ nhận hàng của một đơn: ghi tên đơn mà không lấy dòng của đơn thì bị từ chối', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const other = await newItem(w);
  const supplier = await newSupplier(w);
  const order = await ordered(app, w, supplier, [
    { itemCode: item, qty: 10, rate: 1000 },
  ]);
  const loose = await draft(w.admin, w, [{ itemId: item, qty: 1 }], undefined, {
    purchaseOrderId: order.id,
  });
  expect([loose.status, loose.body.error?.reason]).toEqual([
    400,
    'LINE_NOT_ALLOWED',
  ]);
  const wrong = await draft(w.admin, w, [{ itemId: other, qty: 1 }], order);
  expect([wrong.status, wrong.body.error?.reason]).toEqual([
    400,
    'LINE_NOT_ALLOWED',
  ]);
  const saved = ok(
    await draft(w.admin, w, [{ itemId: item, qty: 1 }], order),
    201,
  );
  const slip = await slipRow(app, saved);
  expect(slip.number).toMatch(/^PN-\d{4}-\d{5}$/u);
  expect(slip).toMatchObject({
    purchase_order_id: order.id,
    supplier_id: supplier,
  });
});

test('sửa phiếu của đơn, xóa hoặc đổi nhà cung cấp: vẫn ghi vào đơn và nợ đúng nhà cung cấp của đơn', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const other = await newSupplier(w);
  const order = await ordered(app, w, supplier, [
    { itemCode: item, qty: 10, rate: 1000 },
  ]);
  for (const supplierId of [null, other]) {
    const id = ok(
      await draft(w.admin, w, [{ itemId: item, qty: 5 }], order),
      201,
    );
    ok(
      await call(
        w.admin,
        `/documents/${RECEIPT}/records/${id}`,
        send({ values: { supplierId } }, 'PATCH'),
      ),
      200,
    );
    const cut = await call(
      w.admin,
      `/documents/${RECEIPT}/records/${id}`,
      send({ values: { purchaseOrderId: null } }, 'PATCH'),
    );
    expect([cut.status, cut.body.error?.reason]).toEqual([
      400,
      'LINE_NOT_ALLOWED',
    ]);
    expect(await slipRow(app, id)).toMatchObject({
      supplier_id: supplier,
      purchase_order_id: order.id,
    });
    ok(await step(w.admin, RECEIPT, id, 'submit'), 200);
  }
  expect(
    await figuresOf(app, w, { item, supplier, purchaseOrder: order.id }),
  ).toMatchObject({ stock: 10, received: 10, incoming: 0, payable: 11_000 });
});

/** The debt of an order received in full, in parts, beside the total of the order. */
async function owedInParts(
  app: Application,
  w: DtvWorld,
  line: { readonly rate: number; readonly parts: readonly number[] },
  values: Row,
) {
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const qty = Number(
    line.parts.reduce((sum, part) => sum + part, 0).toFixed(3),
  );
  const order = await ordered(
    app,
    w,
    supplier,
    [{ itemCode: item, qty, rate: line.rate }],
    values,
  );
  const slips: string[] = [];
  for (const part of line.parts)
    slips.push(await received(w, [{ itemId: item, qty: part }], order));
  const knex = await connectionOf(app).client<Knex>();
  const head = (await knex('purchase_orders')
    .where({ id: order.id })
    .first()) as Row;
  const x = { item, supplier, purchaseOrder: order.id };
  return { item, order, slips, total: Number(head.grand_total), x };
}

test('lần nhập cuối bù phần làm tròn: nợ bằng đúng tổng đơn, cả khi hủy một lần giữa rồi nhập lại', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  // 10 % of 1.005 is 100,5: three slips round it three times, the order once.
  const vat = await owedInParts(app, w, { rate: 1005, parts: [1, 1, 1] }, {});
  expect(await figuresOf(app, w, vat.x)).toMatchObject({
    payable: vat.total,
    orderStatus: 'completed',
    averageRate: 1005,
  });
  // The difference is no VAT: a row of its own, on the company's round-off account.
  const knex = await connectionOf(app).client<Knex>();
  const rows = (await knex('purchase_invoice_taxes as t')
    .join('purchase_invoices as i', 'i.id', 't.document_id')
    .where({ 'i.supplier': vat.x.supplier, 't.charge_type': 'actual' })
    .select('t.*')) as Row[];
  const { roundOffAccount } = await readCompany(connectionOf(app));
  expect(roundOffAccount).toBeTruthy();
  expect(
    rows.map((row) => [
      row.account_head,
      row.add_deduct_tax,
      Number(row.tax_amount),
      Boolean(row.vat_deductible),
    ]),
  ).toEqual([[roundOffAccount, 'add', 2, false]]);
  await cancelled(w, vat.slips[1]);
  await received(w, [{ itemId: vat.item, qty: 1 }], vat.order);
  expect((await figuresOf(app, w, vat.x)).payable).toBe(vat.total);

  // Without VAT it is the goods that round: 40,8 up three times, 40,4 down three times.
  for (const rate of [102, 101]) {
    const loose = await owedInParts(
      app,
      w,
      { rate, parts: [0.4, 0.4, 0.4] },
      { taxesAndCharges: null },
    );
    expect([rate, (await figuresOf(app, w, loose.x)).payable]).toEqual([
      rate,
      loose.total,
    ]);
  }

  // A discount off the total, tax included.
  const off = await owedInParts(
    app,
    w,
    { rate: 1005, parts: [1, 1, 1] },
    { discountAmount: 100, applyDiscountOn: 'grandTotal' },
  );
  expect((await figuresOf(app, w, off.x)).payable).toBe(off.total);
});

test('giá đã gồm VAT, có chiết khấu trước hoặc sau thuế: nhập được, nợ bằng đúng tổng đơn', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const taxesAndCharges = await create(
    w.admin,
    'purchaseTaxesAndChargesTemplate',
    { name: named('Giá gồm VAT 10') },
    {
      lines: {
        taxes: [
          {
            values: {
              chargeType: 'onNetTotal',
              rate: 10,
              category: 'total',
              addDeductTax: 'add',
              includedInPrintRate: true,
            },
          },
        ],
      },
    },
  );
  for (const discount of [
    {},
    { discountAmount: 50, applyDiscountOn: 'netTotal' },
    { discountAmount: 100_000, applyDiscountOn: 'netTotal' },
    { discountAmount: 50, applyDiscountOn: 'grandTotal' },
  ]) {
    const owed = await owedInParts(
      app,
      w,
      { rate: 100_500, parts: [1, 1, 1] },
      { taxesAndCharges, ...discount },
    );
    expect([discount, (await figuresOf(app, w, owed.x)).payable]).toEqual([
      discount,
      owed.total,
    ]);
  }
  // A draft shows the price once: the VAT is in it already.
  const item = await newItem(w);
  const order = await ordered(
    app,
    w,
    await newSupplier(w),
    [{ itemCode: item, qty: 2, rate: 1100 }],
    { taxesAndCharges },
  );
  const id = ok(
    await draft(w.admin, w, [{ itemId: item, qty: 2 }], order),
    201,
  );
  expect(Number((await slipRow(app, id)).total_amount)).toBe(2200);
});

const refusalOf = (reply: Reply) => {
  const error = reply.body.error as
    | {
        reason?: string;
        fieldViolations?: readonly { field?: string }[];
        metadata?: Row;
      }
    | undefined;
  return {
    status: reply.status,
    reason: error?.reason,
    field: error?.fieldViolations?.[0]?.field,
    metadata: error?.metadata,
  };
};

/** "Sửa đơn": the whole new list of lines of an approved order. */
const corrected = async (
  w: DtvWorld,
  order: string,
  lines: readonly Row[],
): Promise<void> => {
  const reply = await call(
    w.admin,
    `/purchasing/orders/${order}/updateItems`,
    send({ lines }),
  );
  expect({ status: reply.status, error: reply.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
};

test('sửa đơn bỏ dòng khi còn phiếu nháp: phiếu bị từ chối đúng dòng, không mất công nợ', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const a = await newItem(w);
  const b = await newItem(w);
  const supplier = await newSupplier(w);
  const order = await ordered(app, w, supplier, [
    { itemCode: a, qty: 10, rate: 1000 },
    { itemCode: b, qty: 10, rate: 1000 },
  ]);
  const rows = [
    { itemId: a, qty: 5 },
    { itemId: b, qty: 10, from: 1 },
  ];
  const waiting = ok(await draft(w.admin, w, rows, order), 201);
  await received(w, [{ itemId: a, qty: 5 }], order);
  await corrected(w, order.id, [{ id: order.lines[0] }]);

  const before = await traces(app);
  const refused = await step(w.admin, RECEIPT, waiting, 'submit');
  expect(refusalOf(refused)).toMatchObject({
    status: 400,
    reason: 'LINE_NOT_ALLOWED',
    field: 'lines.items.1.itemId',
  });
  expect(await traces(app)).toEqual(before);
  expect(
    await figuresOf(app, w, { item: a, supplier, purchaseOrder: order.id }),
  ).toMatchObject({ stock: 5, payable: 5500 });
  expect((await figuresOf(app, w, { item: b })).stock).toBe(0);
  // Nor is it saved again as it stands.
  const again = await call(
    w.admin,
    `/documents/${RECEIPT}/records/${waiting}`,
    send(
      {
        values: { remarks: 'x' },
        lines: {
          items: rows.map(({ from, ...values }) => ({
            values: {
              ...values,
              purchaseOrderId: order.id,
              purchaseOrderItemId: order.lines[from ?? 0],
            },
          })),
        },
      },
      'PATCH',
    ),
  );
  expect(again.status).toBeGreaterThanOrEqual(400);
});

test('tổng đơn lệch không phải do làm tròn: không duyệt, không ghi vào dòng làm tròn', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const order = await ordered(app, w, supplier, [
    { itemCode: item, qty: 10, rate: 1000 },
  ]);
  await received(w, [{ itemId: item, qty: 5 }], order);
  const knex = await connectionOf(app).client<Knex>();
  await knex('purchase_orders')
    .where({ id: order.id })
    .update({ grand_total: 10_000 });
  const id = ok(
    await draft(w.admin, w, [{ itemId: item, qty: 5 }], order),
    201,
  );
  const before = await traces(app);
  expect(refusalOf(await step(w.admin, RECEIPT, id, 'submit'))).toMatchObject({
    status: 400,
    reason: 'ACCOUNTING_DTV_NOT_ROUNDING',
    metadata: { difference: 1000 },
  });
  expect(await traces(app)).toEqual(before);
});

test('chứng từ ngầm không hủy thẳng được, chỉ hủy qua phiếu', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  for (const [type, values] of [
    ['purchaseInvoice', { supplierId: supplier }],
    ['stockEntry', {}],
  ] as const) {
    const id = await received(
      w,
      [{ itemId: item, qty: 4, rate: 1000 }],
      undefined,
      values,
    );
    const slip = await slipRow(app, id);
    expect(slip.hidden_type).toBe(type);
    const before = await figuresOf(app, w, { item, supplier });
    const hidden = String(slip.hidden_id);
    const guarded = {
      reason: 'ACCOUNTING_DTV_HIDDEN_VOUCHER',
      metadata: { number: slip.number },
    };
    // The type of an invoice is closed; that of a stock entry is open, so there the guard itself answers the person.
    expect(
      refusalOf(await step(w.admin, type, hidden, 'cancel')),
    ).toMatchObject(
      type === 'stockEntry'
        ? { status: 400, ...guarded }
        : { status: 404, reason: 'FEATURE_OFF' },
    );
    expect(refusalOf(await cancelBehind(app, type, hidden))).toMatchObject(
      guarded,
    );
    expect(await figuresOf(app, w, { item, supplier })).toEqual(before);
    await cancelled(w, id);
    expect((await figuresOf(app, w, { item })).stock).toBe(0);
  }
});

test('phiếu của đơn luôn lấy giá của đơn lúc duyệt', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const order = await ordered(app, w, supplier, [
    { itemCode: item, qty: 10, rate: 1000 },
  ]);
  const id = ok(
    await draft(w.admin, w, [{ itemId: item, qty: 10, rate: 1 }], order),
    201,
  );
  expect(Number((await slipRow(app, id)).total_amount)).toBe(11_000);
  // The price is corrected on the order while the slip waits.
  await corrected(w, order.id, [{ id: order.lines[0], rate: 1200 }]);
  ok(await step(w.admin, RECEIPT, id, 'submit'), 200);
  expect(await figuresOf(app, w, { item, supplier })).toMatchObject({
    averageRate: 1200,
    payable: 13_200,
  });
  const knex = await connectionOf(app).client<Knex>();
  const line = (await knex('dtv_goods_receipt_items')
    .where({ document_id: id })
    .first()) as Row;
  expect(Number(line.rate)).toBe(1200);
  expect(Number((await slipRow(app, id)).total_amount)).toBe(13_200);
});

test('chiết khấu của đơn đã sửa dòng giữa hai lần nhập: nợ vẫn bằng tổng đơn', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const order = await ordered(
    app,
    w,
    supplier,
    [{ itemCode: item, qty: 10, rate: 1000 }],
    { discountAmount: 1000, applyDiscountOn: 'netTotal' },
  );
  // Half of 1.000 comes off here; of 20 it would have been a quarter.
  await received(w, [{ itemId: item, qty: 5 }], order);
  await corrected(w, order.id, [{ id: order.lines[0], qty: 20 }]);
  await received(w, [{ itemId: item, qty: 5 }], order);
  await received(w, [{ itemId: item, qty: 10 }], order);
  const knex = await connectionOf(app).client<Knex>();
  const head = (await knex('purchase_orders')
    .where({ id: order.id })
    .first()) as Row;
  expect(Number(head.grand_total)).toBe(20_900);
  expect((await figuresOf(app, w, { item, supplier })).payable).toBe(20_900);
});

test('hóa đơn ngầm mang theo khấu trừ thuế, trung tâm chi phí và dự án của đơn', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const order = await ordered(app, w, supplier, [
    { itemCode: item, qty: 10, rate: 1000 },
  ]);
  const knex = await connectionOf(app).client<Knex>();
  const company = await readCompany(connectionOf(app));
  const centre = {
    ...((await knex('cost_centers')
      .where({ id: company.costCenter })
      .first()) as Row),
    id: 'dtv-centre',
    code: 'DTV-CC',
    name: 'Xưởng 2',
  };
  await knex('cost_centers').insert(centre);
  const now = new Date();
  const project = 'dtv-project';
  await knex('projects').insert({
    id: project,
    code: 'DTV-DA',
    name: named('Dự án'),
    created_at: now,
    updated_at: now,
  });
  await knex('purchase_order_items').where({ document_id: order.id }).update({
    cost_center: centre.id,
    project,
  });
  await knex('purchase_order_taxes').where({ document_id: order.id }).update({
    cost_center: centre.id,
    vat_deductible: false,
  });
  const id = await received(w, [{ itemId: item, qty: 10 }], order);
  const { hidden_id: hidden } = await slipRow(app, id);
  const of = async (table: string) =>
    (await knex(table).where({ document_id: hidden }).first()) as Row;
  // The account of goods kept in stock is the warehouse's, whatever the order says: the core sees to it.
  expect(await of('purchase_invoice_items')).toMatchObject({
    cost_center: centre.id,
    project,
  });
  const tax = await of('purchase_invoice_taxes');
  expect([tax.cost_center, Boolean(tax.vat_deductible)]).toEqual([
    centre.id,
    false,
  ]);
});

test('vật tư có mẫu thuế riêng: thuế là số của đơn, hoặc số người dùng gõ khi không qua đơn', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const knex = await connectionOf(app).client<Knex>();
  const five = (await knex('item_tax_templates')
    .where({ name: 'Thuế GTGT 5%' })
    .first()) as Row;
  // Written in the table: with Kế toán off nobody gives an item one, but a row from before or from an import still counts.
  const taxed = async () => {
    const item = await newItem(w);
    await knex('item_tax_rows').insert({
      id: `tax-${item}`.slice(0, 64),
      document_id: item,
      sort: 0,
      item_tax_template: five.id,
    });
    return item;
  };
  for (const [vatPercent, payable] of [
    [10, 1100],
    [0, 1000],
    [5, 1050],
  ] as const) {
    const item = await taxed();
    const supplier = await newSupplier(w);
    await received(
      w,
      [{ itemId: item, qty: 1, rate: 1000, vatPercent }],
      undefined,
      { supplierId: supplier },
    );
    expect([
      vatPercent,
      (await figuresOf(app, w, { item, supplier })).payable,
    ]).toEqual([vatPercent, payable]);
  }
  // An order that says 10 % for all of it.
  const item = await taxed();
  const supplier = await newSupplier(w);
  const order = await ordered(app, w, supplier, [
    { itemCode: item, qty: 2, rate: 1000 },
  ]);
  await received(w, [{ itemId: item, qty: 1 }], order);
  expect((await figuresOf(app, w, { item, supplier })).payable).toBe(1100);
});

test('tổng của phiếu nháp là số sẽ ghi nợ', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const totals = async (id: string) => {
    const drafted = Number((await slipRow(app, id)).total_amount);
    ok(await step(w.admin, RECEIPT, id, 'submit'), 200);
    return [drafted, Number((await slipRow(app, id)).total_amount)];
  };
  const order = await ordered(
    app,
    w,
    supplier,
    [{ itemCode: item, qty: 3, rate: 1005 }],
    { discountAmount: 100, applyDiscountOn: 'netTotal' },
  );
  for (let part = 0; part < 3; part += 1) {
    const [drafted, owed] = await totals(
      ok(await draft(w.admin, w, [{ itemId: item, qty: 1 }], order), 201),
    );
    expect([part, drafted]).toEqual([part, owed]);
  }
  // Goods that come with no order: VAT is owed to a supplier only, and choosing one later counts it.
  const row = { itemId: item, qty: 1, rate: 1000, vatPercent: 10 };
  const free = ok(await draft(w.admin, w, [row]), 201);
  expect(Number((await slipRow(app, free)).total_amount)).toBe(1000);
  ok(
    await call(
      w.admin,
      `/documents/${RECEIPT}/records/${free}`,
      send({ values: { supplierId: supplier } }, 'PATCH'),
    ),
    200,
  );
  expect(await totals(free)).toEqual([1100, 1100]);
});

test('không qua đơn, có nhà cung cấp mà bỏ trống giá: bị từ chối, không ghi nợ 0 đồng', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const id = ok(
    await draft(
      w.admin,
      w,
      [
        { itemId: item, qty: 1, rate: 1000 },
        { itemId: item, qty: 1 },
      ],
      undefined,
      { supplierId: supplier },
    ),
    201,
  );
  const before = await traces(app);
  expect(refusalOf(await step(w.admin, RECEIPT, id, 'submit'))).toMatchObject({
    status: 400,
    // The core's own words: "Chưa nhập đơn giá cho …", with the name of the goods.
    reason: 'DOCUMENT_PRICE_ZERO',
  });
  expect(await traces(app)).toEqual(before);
});

test('công ty chưa khai tài khoản làm tròn: lời lỗi nói cần khai tài khoản nào', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const order = await ordered(app, w, await newSupplier(w), [
    { itemCode: item, qty: 3, rate: 1005 },
  ]);
  for (let part = 0; part < 2; part += 1)
    await received(w, [{ itemId: item, qty: 1 }], order);
  const id = ok(
    await draft(w.admin, w, [{ itemId: item, qty: 1 }], order),
    201,
  );
  const knex = await connectionOf(app).client<Knex>();
  const { round_off_account: account } = (await knex('companies')
    .where({ id: 'main' })
    .first()) as Row;
  const set = (value: unknown) =>
    knex('companies')
      .where({ id: 'main' })
      .update({ round_off_account: value });
  await set(null);
  try {
    expect(refusalOf(await step(w.admin, RECEIPT, id, 'submit'))).toMatchObject(
      {
        status: 400,
        reason: 'ACCOUNTING_DTV_ROUND_OFF_ACCOUNT',
      },
    );
  } finally {
    await set(account);
  }
  ok(await step(w.admin, RECEIPT, id, 'submit'), 200);
});

test('duyệt phiếu không để lại quyền của máy chủ trong phần còn lại của yêu cầu', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const order = await ordered(app, w, await newSupplier(w), [
    { itemCode: item, qty: 10, rate: 1000 },
  ]);
  const clerk = await personWith(app, testApp, w, {
    [RECEIPT]: ['view', 'submit', 'cancel'],
  });
  const id = ok(
    await draft(w.admin, w, [{ itemId: item, qty: 4 }], order),
    201,
  );
  const caller = {
    userId: clerk.userId,
    authz: app.container
      .resolve(authorizationToken)
      .for({ principal: { type: 'user' as const, id: clerk.userId } }),
  };
  const documents = app.container.resolve(documentServiceToken);
  const remembered = async (memo: Map<string, unknown>) =>
    Object.fromEntries(
      await Promise.all(
        [...memo]
          .filter(([key]) => key.startsWith(`doc.scope:${clerk.userId}:`))
          .map(async ([key, value]) => [key, await value]),
      ),
    ) as Record<string, unknown>;
  const memo = new Map<string, unknown>();
  await requestTelemetryStore.run({ memo }, async () => {
    await documents.transition(caller, RECEIPT, id, 'submit');
    // What one request believes of this person is what a new one finds.
    for (const [key, value] of Object.entries(await remembered(memo))) {
      const [, , type, action] = key.split(':');
      const fresh = await caller.authz.authorize({
        resource: { type: 'composite', id: `doc.${type}` },
        action,
      });
      expect([key, Boolean(value)]).toEqual([key, fresh.effect !== 'deny']);
    }
  });
  expect((await figuresOf(app, w, { item })).stock).toBe(4);
});

test('phí cố định của đơn đã sửa dòng giữa hai lần nhập: phiếu cuối nhận phần còn lại', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const id = ok(
    await call(
      w.admin,
      '/documents/purchaseOrder/records',
      send({
        values: {
          supplier,
          transactionDate: TODAY,
          scheduleDate: TODAY,
          setWarehouse: w.warehouse,
        },
        lines: {
          items: [{ values: { itemCode: item, qty: 10, rate: 1000 } }],
          taxes: [
            {
              values: {
                chargeType: 'actual',
                taxAmount: 1000,
                description: 'Phí vận chuyển',
                category: 'total',
                addDeductTax: 'add',
              },
            },
          ],
        },
      }),
    ),
    201,
  );
  ok(await step(w.admin, 'purchaseOrder', id, 'submit'), 200);
  const knex = await connectionOf(app).client<Knex>();
  const line = (await knex('purchase_order_items')
    .where({ document_id: id })
    .first()) as Row;
  const order = { id, lines: [String(line.id)] };
  const payable = async () =>
    (await figuresOf(app, w, { item, supplier })).payable;
  await received(w, [{ itemId: item, qty: 5 }], order);
  expect(await payable()).toBe(5500);
  await corrected(w, id, [{ id: line.id, qty: 20 }]);
  await received(w, [{ itemId: item, qty: 5 }], order);
  // A third of what is left of the charge: 500 for 15.
  expect(await payable()).toBe(10_667);
  const middle = await received(w, [{ itemId: item, qty: 10 }], order);
  expect(await payable()).toBe(21_000);
  // Cancelled and written again, it takes the same.
  await cancelled(w, middle);
  await received(w, [{ itemId: item, qty: 10 }], order);
  expect(await payable()).toBe(21_000);
});

test('một dòng đơn tách nhiều dòng phiếu số lẻ: phần làm tròn vẫn được bù', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  // 0,1 of 1.004 is 100,4: each of the twenty lines loses 0,4.
  const order = await ordered(
    app,
    w,
    supplier,
    [{ itemCode: item, qty: 2, rate: 1004 }],
    { taxesAndCharges: null },
  );
  await received(
    w,
    Array.from({ length: 20 }, () => ({ itemId: item, qty: 0.1 })),
    order,
  );
  expect((await figuresOf(app, w, { item, supplier })).payable).toBe(2008);
});

test('mức VAT không có mẫu thuế khớp trên vật tư có mẫu riêng: lời lỗi nói đúng nguyên nhân', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const knex = await connectionOf(app).client<Knex>();
  const five = (await knex('item_tax_templates')
    .where({ name: 'Thuế GTGT 5%' })
    .first()) as Row;
  await knex('item_tax_rows').insert({
    id: `tax-${item}`.slice(0, 64),
    document_id: item,
    sort: 0,
    item_tax_template: five.id,
  });
  const refused = await draft(
    w.admin,
    w,
    [{ itemId: item, qty: 1, rate: 1000, vatPercent: 7 }],
    undefined,
    { supplierId: supplier },
  );
  expect(refusalOf(refused)).toMatchObject({
    status: 400,
    reason: 'ACCOUNTING_DTV_NO_VAT_TEMPLATE',
    field: 'lines.items.0.vatPercent',
    metadata: { rate: 7 },
  });
});

/** Money for a supplier: for one order when it is named, else ahead of any. */
const paid = async (
  w: DtvWorld,
  supplier: string,
  amount: number,
  order?: string,
): Promise<string> =>
  ok(
    await call(
      w.admin,
      '/purchasing/pay',
      send({
        supplier,
        source: 'cash',
        date: TODAY,
        amount,
        allocations: order
          ? [{ type: 'purchaseOrder', id: order, amount }]
          : [],
      }),
    ),
    200,
  );

test('trả trước theo đơn mua: tự trừ khi nhập kho, từng phần; không trừ vào đơn khác', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const rows = [{ itemCode: item, qty: 10, rate: 100_000 }];
  const values = { taxesAndCharges: null };
  const a = await ordered(app, w, supplier, rows, values);
  const b = await ordered(app, w, supplier, rows, values);
  const x = { item, supplier };
  await paid(w, supplier, 300_000, a.id);
  expect(await figuresOf(app, w, x)).toMatchObject({
    payable: 0,
    prepaid: 300_000,
  });
  await received(w, [{ itemId: item, qty: 10 }], b);
  expect(await figuresOf(app, w, x)).toMatchObject({
    payable: 1_000_000,
    prepaid: 300_000,
  });
  await received(w, [{ itemId: item, qty: 2 }], a);
  expect(await figuresOf(app, w, x)).toMatchObject({
    payable: 1_000_000,
    prepaid: 100_000,
  });
  await received(w, [{ itemId: item, qty: 8 }], a);
  expect(await figuresOf(app, w, x)).toMatchObject({
    payable: 1_700_000,
    prepaid: 0,
  });
});

test('trả trước không ghi cho đơn mua nào: trừ vào lần nhập kế tiếp', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const order = await ordered(app, w, supplier, [
    { itemCode: item, qty: 10, rate: 100_000 },
  ]);
  await paid(w, supplier, 250_000);
  await received(w, [{ itemId: item, qty: 10 }], order);
  expect(await figuresOf(app, w, { item, supplier })).toMatchObject({
    payable: 850_000,
    prepaid: 0,
  });
});

test('hủy phiếu nhập của đơn mua A: tiền trả trước về lại đơn A, không trừ vào đơn B', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const rows = [{ itemCode: item, qty: 10, rate: 100_000 }];
  const values = { taxesAndCharges: null };
  const a = await ordered(app, w, supplier, rows, values);
  const b = await ordered(app, w, supplier, rows, values);
  const x = { item, supplier };
  const knex = await connectionOf(app).client<Knex>();
  const ahead = async () =>
    Number(
      ((await knex('purchase_orders').where({ id: a.id }).first()) as Row)
        .advance_paid,
    );
  await paid(w, supplier, 300_000, a.id);
  await paid(w, supplier, 50_000);
  const first = await received(w, [{ itemId: item, qty: 2 }], a);
  const second = await received(w, [{ itemId: item, qty: 8 }], a);
  expect(await ahead()).toBe(0);
  await cancelled(w, second);
  await cancelled(w, first);
  expect(await ahead()).toBe(300_000);
  expect((await figuresOf(app, w, x)).prepaid).toBe(350_000);
  await received(w, [{ itemId: item, qty: 10 }], b);
  expect(await figuresOf(app, w, x)).toMatchObject({
    payable: 950_000,
    prepaid: 300_000,
  });
  await received(w, [{ itemId: item, qty: 10 }], a);
  expect(await figuresOf(app, w, x)).toMatchObject({
    payable: 1_650_000,
    prepaid: 0,
  });
});

test('hàng tặng trên đơn mua: nhập được, không nợ dòng đó', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const gift = await newItem(w);
  const supplier = await newSupplier(w);
  const order = await ordered(app, w, supplier, [
    { itemCode: item, qty: 10, rate: 1000 },
    { itemCode: gift, qty: 2, priceListRate: 1000, discountPercentage: 100 },
  ]);
  // The gift by itself, then the rest with a second gift.
  await received(w, [{ itemId: gift, qty: 1, from: 1 }], order);
  expect(await figuresOf(app, w, { item: gift, supplier })).toMatchObject({
    stock: 1,
    payable: 0,
  });
  await received(
    w,
    [
      { itemId: item, qty: 10 },
      { itemId: gift, qty: 1, from: 1 },
    ],
    order,
  );
  expect(
    await figuresOf(app, w, { item: gift, supplier, purchaseOrder: order.id }),
  ).toMatchObject({ stock: 2, payable: 11_000, orderStatus: 'completed' });
});

test('tiền tự do có trước, tiền của đơn mua có sau: vẫn trừ tiền của đơn trước', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const order = await ordered(
    app,
    w,
    supplier,
    [{ itemCode: item, qty: 10, rate: 100_000 }],
    { taxesAndCharges: null },
  );
  const free = await paid(w, supplier, 1_000_000);
  await paid(w, supplier, 300_000, order.id);
  const knex = await connectionOf(app).client<Knex>();
  const dayBefore = new Date(`${TODAY}T00:00:00Z`);
  dayBefore.setUTCDate(dayBefore.getUTCDate() - 1);
  await knex('payment_entries')
    .where({ id: free })
    .update({ posting_date: dayBefore.toISOString().slice(0, 10) });
  await received(w, [{ itemId: item, qty: 10 }], order);
  const head = (await knex('purchase_orders')
    .where({ id: order.id })
    .first()) as Row;
  expect(Number(head.advance_paid)).toBe(0);
  expect(await figuresOf(app, w, { item, supplier })).toMatchObject({
    payable: 0,
    prepaid: 300_000,
  });
});
