// @vitest-environment node
import type { Application } from '@nocobase/app-server/application';
import { createAppTest } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect, vi } from 'vitest';

import { readCompany } from '../../server/accounting/company.js';
import { approvalServiceToken } from '../../server/approval/service.js';
import { documentServiceToken } from '../../server/documents/service.js';
import { featuresServiceToken } from '../../server/features/service.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  send,
  step,
  until,
  type Row,
} from './accounting-fx-world.js';
import {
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

test('giá đổi trên một lần nhập là giá thật: lần cuối không bù mất phần chênh', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const order = await ordered(app, w, supplier, [
    { itemCode: item, qty: 2, rate: 1000 },
  ]);
  await received(w, [{ itemId: item, qty: 1, rate: 1010 }], order);
  await received(w, [{ itemId: item, qty: 1 }], order);
  expect(
    await figuresOf(app, w, { item, supplier, purchaseOrder: order.id }),
  ).toMatchObject({ payable: 2211, orderStatus: 'completed' });
});
