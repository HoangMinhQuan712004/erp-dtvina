// @vitest-environment node
import type { Application } from '@nocobase/app-server/application';
import { createAppTest } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect, vi } from 'vitest';

import { approvalServiceToken } from '../../server/approval/service.js';
import { documentServiceToken } from '../../server/documents/service.js';
import { createStandaloneServer } from '../../server/standalone.js';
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
  DTV_CONFIG,
  dtvWorld,
  figuresOf,
  ISSUE,
  issued,
  issueDraft,
  lineVat,
  named,
  newCustomer,
  newItem,
  ok,
  personWith,
  received,
  salesVat,
  slipRow,
  sold,
  traces,
  type DtvWorld,
} from './project-dtv-world.js';

/**
 * Phiếu xuất kho (docs/superpowers/specs/2026-12-28-dtvina-design.md, 3.3 and 5): the person sees one slip; the server writes
 * the core's sales invoice that takes the goods out in the same transaction, so stock, the order's progress and the debt of the
 * customer are the core's own figures.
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

/** An item with goods in the warehouse. */
async function stocked(w: DtvWorld, qty: number, rate = 1000): Promise<string> {
  const item = await newItem(w);
  await received(w, [{ itemId: item, qty, rate }]);
  return item;
}

const cancelled = async (w: DtvWorld, id: string): Promise<void> => {
  ok(await step(w.admin, ISSUE, id, 'cancel'), 200);
};

/** Money of a customer: for one order when it is named, else ahead of any. */
async function paid(
  w: DtvWorld,
  customer: string,
  amount: number,
  order?: string,
): Promise<string> {
  return ok(
    await call(
      w.admin,
      '/sales/collect',
      send({
        customer,
        source: 'cash',
        date: TODAY,
        amount,
        allocations: order ? [{ type: 'salesOrder', id: order, amount }] : [],
      }),
    ),
    200,
  );
}

const reasonOf = (reply: Reply): unknown => ({
  reason: (reply.body.error as { reason?: string } | undefined)?.reason,
  field: (
    reply.body.error as
      { fieldViolations?: readonly { field?: string }[] } | undefined
  )?.fieldViolations?.[0]?.field,
});

test('xuất từng phần: 4/10 rồi 6/10, giá 200.000, VAT 8%', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await stocked(w, 10);
  const customer = await newCustomer(w);
  const order = await sold(app, w, customer, [
    {
      itemCode: item,
      qty: 10,
      rate: 200_000,
      itemTaxTemplate: await lineVat(app, 8),
    },
  ]);
  const x = { item, customer, salesOrder: order.id };
  expect(await figuresOf(app, w, x)).toMatchObject({
    stock: 10,
    promised: 10,
    delivered: 0,
    receivable: 0,
  });

  const first = await issued(w, [{ itemId: item, qty: 4 }], order);
  const partly = await figuresOf(app, w, x);
  expect(partly).toMatchObject({
    stock: 6,
    promised: 6,
    delivered: 4,
    receivable: 864_000,
  });
  expect(partly.orderStatus).not.toBe('completed');
  const slip = await slipRow(app, first, ISSUE);
  expect(slip).toMatchObject({
    status: 'approved',
    hidden_type: 'salesInvoice',
    customer_id: customer,
    sales_order_id: order.id,
  });
  expect(Number(slip.total_amount)).toBe(864_000);
  expect(slip.number).toMatch(/^PX-\d{4}-\d{5}$/u);

  await issued(w, [{ itemId: item, qty: 6 }], order);
  expect(await figuresOf(app, w, x)).toMatchObject({
    stock: 0,
    promised: 0,
    delivered: 10,
    receivable: 2_160_000,
    orderStatus: 'completed',
  });
  // Counted at once, not by the job that recounts after a back-dated voucher.
  const knex = await connectionOf(app).client<Knex>();
  expect(
    await knex('repost_item_valuations').where({ item_code: item }),
  ).toEqual([]);
});

test('hỏng ở bước duyệt phiếu ngầm: không còn gì trong sales_invoices, stock_ledger_entries', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await stocked(w, 10);
  const customer = await newCustomer(w);
  const order = await sold(app, w, customer, [
    { itemCode: item, qty: 10, rate: 2000 },
  ]);
  const x = { item, customer, salesOrder: order.id };
  const id = ok(
    await issueDraft(w.admin, w, [{ itemId: item, qty: 4 }], order),
    201,
  );
  const before = {
    rows: await traces(app),
    figures: await figuresOf(app, w, x),
  };
  let reached = false;
  const release = app.container
    .resolve(documentServiceToken)
    .useBeforeApproval('salesInvoice', async () => {
      reached = true;
      expect((await traces(app)).sales_invoices).toBe(
        before.rows.sales_invoices + 1,
      );
      throw new Error('hỏng giữa chừng');
    });
  try {
    const failed = await step(w.admin, ISSUE, id, 'submit');
    expect(failed.status).toBeGreaterThanOrEqual(400);
  } finally {
    release();
  }
  expect(reached).toBe(true);
  expect(await traces(app)).toEqual(before.rows);
  expect(await figuresOf(app, w, x)).toEqual(before.figures);
  expect(await slipRow(app, id, ISSUE)).toMatchObject({
    status: 'draft',
    hidden_id: null,
  });

  ok(await step(w.admin, ISSUE, id, 'submit'), 200);
  expect((await figuresOf(app, w, x)).stock).toBe(6);
});

test('thu trước 30% theo đơn rồi xuất đủ: receivable còn 70%, prepaid 0', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await stocked(w, 10);
  const customer = await newCustomer(w);
  const order = await sold(app, w, customer, [
    { itemCode: item, qty: 10, rate: 100_000 },
  ]);
  const x = { item, customer, salesOrder: order.id };
  await paid(w, customer, 300_000, order.id);
  expect(await figuresOf(app, w, x)).toMatchObject({
    receivable: 0,
    prepaid: 300_000,
  });
  // In two parts: the first takes the money there is, the second what is left of it.
  await issued(w, [{ itemId: item, qty: 2 }], order);
  expect(await figuresOf(app, w, x)).toMatchObject({
    receivable: 0,
    prepaid: 100_000,
  });
  await issued(w, [{ itemId: item, qty: 8 }], order);
  expect(await figuresOf(app, w, x)).toMatchObject({
    stock: 0,
    receivable: 700_000,
    prepaid: 0,
    orderStatus: 'completed',
  });
});

test('hai đơn cùng khách: tiền trả trước ghi cho đơn A không trừ vào đơn B', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await stocked(w, 20);
  const customer = await newCustomer(w);
  const rows = [{ itemCode: item, qty: 10, rate: 100_000 }];
  const a = await sold(app, w, customer, rows);
  const b = await sold(app, w, customer, rows);
  const x = { item, customer };
  await paid(w, customer, 300_000, a.id);
  await issued(w, [{ itemId: item, qty: 10 }], b);
  expect(await figuresOf(app, w, x)).toMatchObject({
    receivable: 1_000_000,
    prepaid: 300_000,
  });
  await issued(w, [{ itemId: item, qty: 10 }], a);
  expect(await figuresOf(app, w, x)).toMatchObject({
    receivable: 1_700_000,
    prepaid: 0,
  });
});

test('tiền trả trước không ghi cho đơn nào: trừ vào lần xuất kế tiếp', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await stocked(w, 10);
  const customer = await newCustomer(w);
  const order = await sold(app, w, customer, [
    { itemCode: item, qty: 10, rate: 100_000 },
  ]);
  const x = { item, customer };
  await paid(w, customer, 250_000);
  await issued(w, [{ itemId: item, qty: 10 }], order);
  expect(await figuresOf(app, w, x)).toMatchObject({
    receivable: 750_000,
    prepaid: 0,
  });
});

test('hủy phiếu xuất đã được trừ tiền trước: tồn, delivered trở lại; tiền trở thành prepaid, không mất', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await stocked(w, 10);
  const customer = await newCustomer(w);
  const order = await sold(app, w, customer, [
    { itemCode: item, qty: 10, rate: 100_000 },
  ]);
  const x = { item, customer, salesOrder: order.id };
  await paid(w, customer, 300_000, order.id);
  const before = await figuresOf(app, w, x);
  const slip = await issued(w, [{ itemId: item, qty: 10 }], order);
  expect((await figuresOf(app, w, x)).receivable).toBe(700_000);
  await cancelled(w, slip);
  expect(await figuresOf(app, w, x)).toEqual(before);
  expect((await slipRow(app, slip, ISSUE)).status).toBe('cancelled');
  // The money is there for the next slip of the order.
  await issued(w, [{ itemId: item, qty: 10 }], order);
  expect(await figuresOf(app, w, x)).toMatchObject({
    stock: 0,
    receivable: 700_000,
    prepaid: 0,
  });
});

test('không đủ tồn ở một trong hai dòng: từ chối trọn phiếu, stock không đổi', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const enough = await stocked(w, 10);
  const short = await stocked(w, 3);
  const customer = await newCustomer(w);
  const order = await sold(app, w, customer, [
    { itemCode: enough, qty: 5, rate: 1000 },
    { itemCode: short, qty: 5, rate: 1000 },
  ]);
  const id = ok(
    await issueDraft(
      w.admin,
      w,
      [
        { itemId: enough, qty: 5 },
        { itemId: short, qty: 5, from: 1 },
      ],
      order,
    ),
    201,
  );
  const before = await traces(app);
  const refused = await step(w.admin, ISSUE, id, 'submit');
  expect(reasonOf(refused)).toEqual({
    reason: 'ACCOUNTING_STOCK_NEGATIVE',
    field: 'lines.items.1.qty',
  });
  // Which goods and how many: 3 there, 5 asked.
  expect(JSON.stringify(refused.body.error)).toMatch(/3 \/ 5/u);
  expect(await traces(app)).toEqual(before);
  expect((await figuresOf(app, w, { item: enough })).stock).toBe(10);
  expect((await figuresOf(app, w, { item: short })).stock).toBe(3);
  expect((await slipRow(app, id, ISSUE)).status).toBe('draft');
});

test('xuất vượt số đặt bị từ chối, lời lẽ của phiếu xuất', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await stocked(w, 20);
  const customer = await newCustomer(w);
  const order = await sold(app, w, customer, [
    { itemCode: item, qty: 10, rate: 1000 },
  ]);
  await issued(w, [{ itemId: item, qty: 7 }], order);
  // Two lines of the slip that together pass what is left.
  const id = ok(
    await issueDraft(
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
  const before = await traces(app);
  const refused = await step(w.admin, ISSUE, id, 'submit');
  expect(reasonOf(refused)).toEqual({
    reason: 'QUANTITY_EXCEEDED',
    field: 'lines.items.1.qty',
  });
  // 7 of 10 are out and 2 on the line before; the setup lets 5 % more go.
  expect(refused.body.error).toMatchObject({ metadata: { left: 1.5 } });
  expect(await traces(app)).toEqual(before);
  expect((await figuresOf(app, w, { item })).stock).toBe(13);
});

test('hạn nợ = ngày xuất + số ngày nợ của khách (30)', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await stocked(w, 10);
  const term = await create(w.admin, 'paymentTerm', {
    name: named('Nợ 30 ngày'),
    invoicePortion: 100,
    dueDateBasedOn: 'daysAfterInvoiceDate',
    creditDays: 30,
  });
  const terms = await create(
    w.admin,
    'paymentTermsTemplate',
    { name: named('30 ngày') },
    {
      lines: {
        terms: [
          {
            values: {
              paymentTerm: term,
              invoicePortion: 100,
              dueDateBasedOn: 'daysAfterInvoiceDate',
              creditDays: 30,
            },
          },
        ],
      },
    },
  );
  // Written in the table: the short form of DT Vina has no box for the terms of a customer.
  const customer = await newCustomer(w);
  const knex = await connectionOf(app).client<Knex>();
  await knex('customers')
    .where({ id: customer })
    .update({ payment_terms: terms });
  const order = await sold(app, w, customer, [
    { itemCode: item, qty: 10, rate: 1000 },
  ]);
  const slip = await issued(w, [{ itemId: item, qty: 10 }], order);
  const debt = (await knex('payment_ledger_entries')
    .where({ voucher_no: (await slipRow(app, slip, ISSUE)).hidden_id })
    .first()) as Row;
  const day = (value: unknown) =>
    value instanceof Date
      ? value.toLocaleDateString('sv-SE')
      : String(value).slice(0, 10);
  const due = new Date(`${TODAY}T00:00:00Z`);
  due.setUTCDate(due.getUTCDate() + 30);
  expect(day(debt.due_date)).toBe(due.toISOString().slice(0, 10));
});

test('hai dòng cùng mã khác giá: xuất đúng dòng', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const item = await stocked(w, 20);
  const customer = await newCustomer(w);
  const order = await sold(app, w, customer, [
    { itemCode: item, qty: 10, rate: 1000 },
    { itemCode: item, qty: 10, rate: 2000 },
  ]);
  await issued(w, [{ itemId: item, qty: 3, from: 1 }], order);
  const knex = await connectionOf(app).client<Knex>();
  const lines = (await knex('sales_order_items')
    .where({ document_id: order.id })
    .orderBy('sort')) as Row[];
  expect(
    lines.map((line) => [
      Number(line.delivered_qty ?? 0),
      Number(line.invoiced_qty ?? 0),
    ]),
  ).toEqual([
    [0, 0],
    [3, 3],
  ]);
  expect((await figuresOf(app, w, { item, customer })).receivable).toBe(6000);
});

test('giá là giá của đơn: số gõ trên phiếu bị thay', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await stocked(w, 10);
  const customer = await newCustomer(w);
  const order = await sold(app, w, customer, [
    { itemCode: item, qty: 10, rate: 1000 },
  ]);
  await issued(w, [{ itemId: item, qty: 10, rate: 1 }], order);
  expect((await figuresOf(app, w, { item, customer })).receivable).toBe(10_000);
});

test('hạn mức nợ: người không được vượt thì phiếu xuất không vượt hộ', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await stocked(w, 20);
  const customer = await newCustomer(
    w,
    {},
    { lines: { creditLimits: [{ values: { creditLimit: 1_000_000 } }] } },
  );
  const clerk = await personWith(app, testApp, w, {
    [ISSUE]: ['view', 'create', 'update', 'submit', 'cancel'],
    salesOrder: ['view'],
  });
  const free = (qty: number) =>
    issueDraft(w.admin, w, [{ itemId: item, qty, rate: 100_000 }], undefined, {
      customerId: customer,
    });
  // Goods that go out with no order: nothing was asked of the limit before, so the slip is where it is asked.
  const over = ok(await free(11), 201);
  const before = await traces(app);
  expect(reasonOf(await step(clerk, ISSUE, over, 'submit'))).toMatchObject({
    reason: 'ACCOUNTING_CREDIT_LIMIT_EXCEEDED',
  });
  expect(await traces(app)).toEqual(before);
  ok(await step(clerk, ISSUE, ok(await free(4), 201), 'submit'), 200);
  // The administrator holds the level "Quản lý" of Bán hàng.
  ok(await step(w.admin, ISSUE, over, 'submit'), 200);
  expect((await figuresOf(app, w, { item, customer })).receivable).toBe(
    1_500_000,
  );

  // With an order the limit was asked when the order was confirmed: whoever delivers it needs nothing more.
  const other = await newCustomer(
    w,
    {},
    { lines: { creditLimits: [{ values: { creditLimit: 100_000 } }] } },
  );
  const order = await sold(app, w, other, [
    { itemCode: item, qty: 2, rate: 100_000 },
  ]);
  ok(
    await step(
      clerk,
      ISSUE,
      ok(await issueDraft(w.admin, w, [{ itemId: item, qty: 2 }], order), 201),
      'submit',
    ),
    200,
  );
});

test('người chỉ có quyền phiếu xuất kho xuất được, không thấy giá và hóa đơn; người không có quyền nhận 403', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await stocked(w, 10);
  const customer = await newCustomer(w);
  const order = await sold(app, w, customer, [
    { itemCode: item, qty: 10, rate: 1000 },
  ]);
  const clerk = await personWith(app, testApp, w, {
    [ISSUE]: ['view', 'create', 'update', 'submit', 'cancel'],
    salesOrder: ['view'],
  });
  const rows = [{ itemId: item, qty: 4 }];
  const id = ok(await issueDraft(clerk, w, rows, order), 201);
  ok(await step(clerk, ISSUE, id, 'submit'), 200);
  expect(
    await figuresOf(app, w, { item, customer, salesOrder: order.id }),
  ).toMatchObject({ stock: 6, delivered: 4, receivable: 4000 });
  const seen = await call(clerk, `/documents/${ISSUE}/records/${id}`);
  expect(seen.status).toBe(200);
  expect(JSON.stringify(seen.body)).not.toMatch(
    /totalAmount|"rate"|vatPercent|hidden/u,
  );
  const { hidden_id: hidden } = await slipRow(app, id, ISSUE);
  expect(
    (await call(clerk, `/documents/salesInvoice/records/${String(hidden)}`))
      .status,
  ).toBeGreaterThanOrEqual(403);
  ok(await step(clerk, ISSUE, id, 'cancel'), 200);

  const stranger = await personWith(app, testApp, w, { salesOrder: ['view'] });
  expect((await issueDraft(stranger, w, rows, order)).status).toBe(403);
  expect((await figuresOf(app, w, { item })).stock).toBe(10);
});

test('phiếu phải có khách, một đơn, đúng hàng, số lượng trên 0; sửa đầu phiếu không đổi được khách của đơn', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await stocked(w, 10);
  const other = await stocked(w, 10);
  const customer = await newCustomer(w);
  const stranger = await newCustomer(w);
  const order = await sold(app, w, customer, [
    { itemCode: item, qty: 10, rate: 1000 },
  ]);
  expect(
    reasonOf(
      await issueDraft(w.admin, w, [{ itemId: item, qty: 1, rate: 1000 }]),
    ),
  ).toEqual({ reason: 'INVALID_VALUE', field: 'customerId' });
  expect(
    (await issueDraft(w.admin, w, [{ itemId: item, qty: 0 }], order)).status,
  ).toBe(400);
  expect(
    (await issueDraft(w.admin, w, [{ itemId: other, qty: 1 }], order)).status,
  ).toBe(400);
  const id = ok(
    await issueDraft(w.admin, w, [{ itemId: item, qty: 2.375 }], order, {
      customerId: stranger,
      address: 'Kho khách, Bắc Ninh',
    }),
    201,
  );
  const edited = await call(
    w.admin,
    `/documents/${ISSUE}/records/${id}`,
    send({ values: { customerId: stranger } }, 'PATCH'),
  );
  expect([200, 400]).toContain(edited.status);
  ok(await step(w.admin, ISSUE, id, 'submit'), 200);
  expect(await slipRow(app, id, ISSUE)).toMatchObject({
    customer_id: customer,
    address: 'Kho khách, Bắc Ninh',
  });
  expect(
    await figuresOf(app, w, { item, customer, salesOrder: order.id }),
  ).toMatchObject({ stock: 7.625, delivered: 2.375, receivable: 2375 });
});

/** The debt of an order delivered in full, one unit at a time, beside the total of the order. */
async function owedInParts(
  app: Application,
  w: DtvWorld,
  rate: number,
  values: Row,
) {
  const item = await stocked(w, 3);
  const customer = await newCustomer(w);
  const order = await sold(
    app,
    w,
    customer,
    [{ itemCode: item, qty: 3, rate }],
    values,
  );
  for (let part = 0; part < 3; part += 1)
    await issued(w, [{ itemId: item, qty: 1 }], order);
  const knex = await connectionOf(app).client<Knex>();
  const head = (await knex('sales_orders')
    .where({ id: order.id })
    .first()) as Row;
  const { receivable } = await figuresOf(app, w, { item, customer });
  return { receivable, total: Number(head.grand_total) };
}

test('lần xuất cuối bù phần làm tròn: nợ bằng đúng tổng đơn, có chiết khấu trước hoặc sau thuế', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const taxesAndCharges = await salesVat(app, 10);
  for (const [rate, total, discount] of [
    // The VAT of the parts adds up to 300 where the order has 302, then to 303 for 302.
    [1005, 3317, {}],
    [1006, 3320, {}],
    [1005, null, { discountAmount: 100, applyDiscountOn: 'netTotal' }],
    // One the core's own arithmetic leaves out of balance when it is written as it stands on the order.
    [1005, null, { discountAmount: 100, applyDiscountOn: 'grandTotal' }],
  ] as const) {
    const owed = await owedInParts(app, w, rate, {
      taxesAndCharges,
      ...discount,
    });
    if (total) expect(owed.total).toBe(total);
    expect([rate, discount, owed.receivable]).toEqual([
      rate,
      discount,
      owed.total,
    ]);
  }
});

test('giá đã gồm VAT, có chiết khấu trước hoặc sau thuế: xuất được, nợ bằng đúng tổng đơn', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const taxesAndCharges = await salesVat(app, 10, true);
  for (const discount of [
    {},
    { discountAmount: 50, applyDiscountOn: 'netTotal' },
    { discountAmount: 100_000, applyDiscountOn: 'netTotal' },
    { discountAmount: 50, applyDiscountOn: 'grandTotal' },
  ]) {
    const owed = await owedInParts(app, w, 100_500, {
      taxesAndCharges,
      ...discount,
    });
    expect([discount, owed.receivable]).toEqual([discount, owed.total]);
  }
});

test('hóa đơn bán ngầm không hủy thẳng được, chỉ hủy qua phiếu', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await stocked(w, 10);
  const customer = await newCustomer(w);
  const order = await sold(app, w, customer, [
    { itemCode: item, qty: 10, rate: 1000 },
  ]);
  const id = await issued(w, [{ itemId: item, qty: 10 }], order);
  const slip = await slipRow(app, id, ISSUE);
  const x = { item, customer, salesOrder: order.id };
  const before = await figuresOf(app, w, x);
  const hidden = String(slip.hidden_id);
  expect((await step(w.admin, 'salesInvoice', hidden, 'cancel')).status).toBe(
    404,
  );
  const refused = await cancelBehind(app, 'salesInvoice', hidden);
  expect(refused.body.error).toMatchObject({
    reason: 'ACCOUNTING_DTV_HIDDEN_VOUCHER',
    metadata: { number: slip.number },
  });
  expect(await figuresOf(app, w, x)).toEqual(before);
  await cancelled(w, id);
  expect((await figuresOf(app, w, x)).stock).toBe(10);
});

test('xuất không qua đơn, hai mức VAT trên một phiếu: nháp và nợ cùng một số', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await stocked(w, 10);
  const customer = await newCustomer(w);
  const id = ok(
    await issueDraft(
      w.admin,
      w,
      [
        { itemId: item, qty: 1, rate: 1000, vatPercent: 8 },
        { itemId: item, qty: 2, rate: 1000, vatPercent: 10 },
        { itemId: item, qty: 1, rate: 1000 },
      ],
      undefined,
      { customerId: customer },
    ),
    201,
  );
  expect(Number((await slipRow(app, id, ISSUE)).total_amount)).toBe(4280);
  ok(await step(w.admin, ISSUE, id, 'submit'), 200);
  expect(await figuresOf(app, w, { item, customer })).toMatchObject({
    stock: 6,
    receivable: 4280,
  });
});

test('đơn đang tạm giữ: phiếu xuất nháp không duyệt được, không ghi gì', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await stocked(w, 10);
  const customer = await newCustomer(w);
  const order = await sold(app, w, customer, [
    { itemCode: item, qty: 10, rate: 1000 },
  ]);
  const id = ok(
    await issueDraft(w.admin, w, [{ itemId: item, qty: 10 }], order),
    201,
  );
  ok(await step(w.admin, 'salesOrder', order.id, 'pause'), 200);
  const before = await traces(app);
  expect(reasonOf(await step(w.admin, ISSUE, id, 'submit'))).toMatchObject({
    reason: 'SOURCE_PAUSED',
  });
  expect(await traces(app)).toEqual(before);
});

test('quy trình duyệt một cấp trên phiếu xuất: gửi duyệt chưa đổi gì, duyệt thì xuất kho và ghi nợ đúng một lần', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await stocked(w, 10);
  const customer = await newCustomer(w);
  const order = await sold(app, w, customer, [
    { itemCode: item, qty: 10, rate: 1000 },
  ]);
  const boss = await personWith(app, testApp, w, {});
  await app.container.resolve(approvalServiceToken).createFlow(boss.userId, {
    type: ISSUE,
    title: named('Duyệt phiếu xuất'),
    definition: {
      conditions: [{ field: 'customerId', op: 'eq', value: customer }],
      levels: [
        {
          title: 'Sếp',
          groups: [{ sources: [{ kind: 'user', userIds: [boss.userId] }] }],
        },
      ],
    },
  });
  const x = { item, customer, salesOrder: order.id };
  const id = ok(
    await issueDraft(w.admin, w, [{ itemId: item, qty: 4 }], order),
    201,
  );
  const before = {
    figures: await figuresOf(app, w, x),
    rows: await traces(app),
  };
  ok(await step(w.admin, ISSUE, id, 'submit'), 200);
  expect(await slipRow(app, id, ISSUE)).toMatchObject({
    status: 'review',
    hidden_id: null,
  });
  expect({
    figures: await figuresOf(app, w, x),
    rows: await traces(app),
  }).toEqual(before);

  const inbox = await call(boss, '/approvals/tasks?view=pending&limit=100');
  const tasks = (
    inbox.body.data as unknown as {
      items: { taskId: string; recordId: string }[];
    }
  ).items.filter((task) => task.recordId === id);
  expect(tasks).toHaveLength(1);
  const approve = () =>
    call(boss, `/approvals/tasks/${tasks[0].taskId}/approve`, send({}));
  ok(await approve(), 200);
  const after = await figuresOf(app, w, x);
  expect(after).toMatchObject({ stock: 6, delivered: 4, receivable: 4000 });
  const slip = await slipRow(app, id, ISSUE);
  expect(slip.status).toBe('approved');
  const knex = await connectionOf(app).client<Knex>();
  const invoices = (await knex('sales_invoices').where({ customer })) as Row[];
  // The core approves as the system, so that is who wrote the voucher.
  expect(invoices).toMatchObject([
    { id: slip.hidden_id, status: 'approved', created_by_id: 'system' },
  ]);

  const rows = await traces(app);
  expect((await approve()).status).toBe(409);
  expect(await traces(app)).toEqual(rows);
  expect(await figuresOf(app, w, x)).toEqual(after);
});

test('phí cố định của đơn đã sửa dòng giữa hai lần xuất: phiếu cuối nhận phần còn lại', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await stocked(w, 20);
  const customer = await newCustomer(w);
  const id = ok(
    await call(
      w.admin,
      '/documents/salesOrder/records',
      send({
        values: {
          customer,
          transactionDate: TODAY,
          deliveryDate: TODAY,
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
              },
            },
          ],
        },
      }),
    ),
    201,
  );
  ok(await step(w.admin, 'salesOrder', id, 'submit'), 200);
  const knex = await connectionOf(app).client<Knex>();
  const line = (await knex('sales_order_items')
    .where({ document_id: id })
    .first()) as Row;
  const order = { id, lines: [String(line.id)] };
  const receivable = async () =>
    (await figuresOf(app, w, { item, customer })).receivable;
  await issued(w, [{ itemId: item, qty: 5 }], order);
  expect(await receivable()).toBe(5500);
  ok(
    await call(
      w.admin,
      `/sales/orders/${id}/updateItems`,
      send({ lines: [{ id: line.id, qty: 20 }] }),
    ),
    200,
  );
  await issued(w, [{ itemId: item, qty: 5 }], order);
  expect(await receivable()).toBe(10_667);
  await issued(w, [{ itemId: item, qty: 10 }], order);
  expect(await receivable()).toBe(21_000);
});

test('hủy phiếu xuất của đơn A: tiền vẫn là của đơn A, không trừ vào đơn B', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await stocked(w, 20);
  const customer = await newCustomer(w);
  const rows = [{ itemCode: item, qty: 10, rate: 100_000 }];
  const a = await sold(app, w, customer, rows);
  const b = await sold(app, w, customer, rows);
  const x = { item, customer };
  await paid(w, customer, 300_000, a.id);
  const knex = await connectionOf(app).client<Knex>();
  const ahead = async () =>
    Number(
      ((await knex('sales_orders').where({ id: a.id }).first()) as Row)
        .advance_paid,
    );
  expect(await ahead()).toBe(300_000);
  // In two slips, each of which took a part; and money of nobody's order besides, which stays free.
  await paid(w, customer, 50_000);
  const first = await issued(w, [{ itemId: item, qty: 2 }], a);
  const second = await issued(w, [{ itemId: item, qty: 8 }], a);
  expect(await ahead()).toBe(0);
  await cancelled(w, second);
  await cancelled(w, first);
  expect(await ahead()).toBe(300_000);
  expect((await figuresOf(app, w, x)).prepaid).toBe(350_000);
  await issued(w, [{ itemId: item, qty: 10 }], b);
  expect(await figuresOf(app, w, x)).toMatchObject({
    receivable: 950_000,
    prepaid: 300_000,
  });
  await issued(w, [{ itemId: item, qty: 10 }], a);
  expect(await figuresOf(app, w, x)).toMatchObject({
    receivable: 1_650_000,
    prepaid: 0,
  });
});

test('hàng tặng trên đơn bán: xuất được, không nợ dòng đó', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await stocked(w, 10);
  const gift = await stocked(w, 2);
  const customer = await newCustomer(w);
  const order = await sold(app, w, customer, [
    { itemCode: item, qty: 10, rate: 1000 },
    { itemCode: gift, qty: 2, priceListRate: 1000, discountPercentage: 100 },
  ]);
  await issued(w, [{ itemId: gift, qty: 1, from: 1 }], order);
  expect(await figuresOf(app, w, { item: gift, customer })).toMatchObject({
    stock: 1,
    receivable: 0,
  });
  await issued(
    w,
    [
      { itemId: item, qty: 10 },
      { itemId: gift, qty: 1, from: 1 },
    ],
    order,
  );
  expect(
    await figuresOf(app, w, { item: gift, customer, salesOrder: order.id }),
  ).toMatchObject({ stock: 0, receivable: 10_000, orderStatus: 'completed' });
});

test('tiền tự do có trước, tiền cọc của đơn có sau: vẫn trừ tiền cọc trước', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await stocked(w, 10);
  const customer = await newCustomer(w);
  const order = await sold(app, w, customer, [
    { itemCode: item, qty: 10, rate: 100_000 },
  ]);
  const free = await paid(w, customer, 1_000_000);
  await paid(w, customer, 300_000, order.id);
  const knex = await connectionOf(app).client<Knex>();
  const dayBefore = new Date(`${TODAY}T00:00:00Z`);
  dayBefore.setUTCDate(dayBefore.getUTCDate() - 1);
  await knex('payment_entries')
    .where({ id: free })
    .update({ posting_date: dayBefore.toISOString().slice(0, 10) });
  await issued(w, [{ itemId: item, qty: 10 }], order);
  const head = (await knex('sales_orders')
    .where({ id: order.id })
    .first()) as Row;
  expect(Number(head.advance_paid)).toBe(0);
  expect(await figuresOf(app, w, { item, customer })).toMatchObject({
    receivable: 0,
    prepaid: 300_000,
  });
});

test('phiếu thu bị hủy sau khi đã trừ: nợ trở lại đủ, hủy phiếu xuất không sinh ra tiền', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await stocked(w, 10);
  const customer = await newCustomer(w);
  const order = await sold(app, w, customer, [
    { itemCode: item, qty: 10, rate: 100_000 },
  ]);
  const x = { item, customer };
  const payment = await paid(w, customer, 300_000, order.id);
  const slip = await issued(w, [{ itemId: item, qty: 10 }], order);
  ok(await step(w.admin, 'paymentEntry', payment, 'cancel'), 200);
  expect(await figuresOf(app, w, x)).toMatchObject({
    receivable: 1_000_000,
    prepaid: 0,
  });
  await cancelled(w, slip);
  expect(await figuresOf(app, w, x)).toMatchObject({
    stock: 10,
    receivable: 0,
    prepaid: 0,
  });
});

test('hủy phiếu khi đơn đã đóng: tiền cọc thành tiền tự do, không kẹt ở đơn', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await stocked(w, 20);
  const customer = await newCustomer(w);
  const rows = [{ itemCode: item, qty: 10, rate: 100_000 }];
  const closing = await sold(app, w, customer, rows);
  const next = await sold(app, w, customer, rows);
  await paid(w, customer, 300_000, closing.id);
  const slip = await issued(w, [{ itemId: item, qty: 5 }], closing);
  ok(
    await call(
      w.admin,
      `/documents/salesOrder/records/${closing.id}/transitions/close`,
      send({ reason: 'Khách không lấy nữa' }),
    ),
    200,
  );
  await cancelled(w, slip);
  expect((await figuresOf(app, w, { item, customer })).prepaid).toBe(300_000);
  await issued(w, [{ itemId: item, qty: 10 }], next);
  expect(await figuresOf(app, w, { item, customer })).toMatchObject({
    receivable: 700_000,
    prepaid: 0,
  });
});

test('không hủy được vì thiết lập không cho gỡ tiền: lời lỗi nói về phiếu và thiết lập', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await stocked(w, 10);
  const customer = await newCustomer(w);
  const order = await sold(app, w, customer, [
    { itemCode: item, qty: 10, rate: 100_000 },
  ]);
  await paid(w, customer, 300_000, order.id);
  const slip = await issued(w, [{ itemId: item, qty: 10 }], order);
  const knex = await connectionOf(app).client<Knex>();
  const unlink = (on: boolean) =>
    knex('account_settings').update({
      unlink_payment_on_cancellation_of_invoice: on,
    });
  await unlink(false);
  try {
    expect(reasonOf(await step(w.admin, ISSUE, slip, 'cancel'))).toMatchObject({
      reason: 'ACCOUNTING_DTV_SLIP_PAID',
    });
  } finally {
    await unlink(true);
  }
  expect((await slipRow(app, slip, ISSUE)).status).toBe('approved');
  await cancelled(w, slip);
});

test('giá vốn: bình quân lúc xuất, và trở lại như trước khi hủy', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await stocked(w, 10, 1000);
  await received(w, [{ itemId: item, qty: 10, rate: 2000 }]);
  const customer = await newCustomer(w);
  const order = await sold(app, w, customer, [
    { itemCode: item, qty: 12, rate: 5000 },
  ]);
  const knex = await connectionOf(app).client<Knex>();
  const cost = async (slip: string) =>
    Number(
      (
        (await knex('sales_invoices')
          .where({ id: (await slipRow(app, slip, ISSUE)).hidden_id })
          .first()) as Row
      ).cost_of_goods,
    );
  const value = async () =>
    Number(
      (
        (await knex('stock_bins')
          .where({ item_code: item, warehouse: w.warehouse })
          .first()) as Row
      ).stock_value,
    );
  const first = await issued(w, [{ itemId: item, qty: 4 }], order);
  expect([await cost(first), await value()]).toEqual([6000, 24_000]);
  const second = await issued(w, [{ itemId: item, qty: 8 }], order);
  expect([await cost(second), await value()]).toEqual([12_000, 12_000]);
  // Goods moved after this one, so the core leaves the value to its job that recounts.
  await cancelled(w, first);
  expect(await until(value, (now) => now === 18_000)).toBe(18_000);
  await cancelled(w, second);
  expect(await value()).toBe(30_000);
  expect(await figuresOf(app, w, { item })).toMatchObject({
    stock: 20,
    averageRate: 1500,
  });
});
