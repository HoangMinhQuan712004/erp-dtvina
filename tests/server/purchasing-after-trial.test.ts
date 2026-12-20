// @vitest-environment node
//
// Found by trying Mua hàng on a new company (storage/ui-workflow/mua-hang/thu-cong-ty-moi/phat-hien.md):
//  - item 2: an invoice made from an order that was received in full showed its goods "on their way" and offered a second
//    receipt. ERPNext keeps what was received on the order row (`received_qty` of the purchase order item); an invoice
//    bills, it does not wait for what the order already has.
//  - item 3: money paid ahead for an order, after the draft of its invoice was written, was not taken by the invoice.
//    ERPNext's `validate` runs again on submit and `set_advances` (allocate_advances_automatically) takes it.
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import type { Knex } from 'knex';

import { postingServiceToken } from '../../server/accounting/posting.js';
import { approvalServiceToken } from '../../server/approval/service.js';
import { monthEndOf, runTransit } from '../../server/purchasing/transit.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  rowOf,
  send,
  step,
  type Row,
  type Session,
} from './accounting-fx-world.js';
import {
  accountBalance,
  approve,
  books,
  buildWorld,
  makeOrder,
  makeReceipt,
  newItem,
  orderLines,
  receiptLines,
  today,
  type World,
} from './purchasing-cases.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const operationKey = () => `${Date.now()}.${randomUUID()}`;

const ask = async (
  admin: Session,
  path: string,
  body?: unknown,
  key?: string,
) => {
  const made = body === undefined ? undefined : send(body);
  return call(
    admin,
    path,
    made && key
      ? { ...made, headers: { ...made.headers, 'Idempotency-Key': key } }
      : made,
  );
};

const ok = async (w: World, path: string, body?: unknown, key?: string) => {
  const reply = await ask(w.admin, path, body, key);
  expect({ path, status: reply.status, error: reply.body.error }).toEqual({
    path,
    status: 200,
    error: undefined,
  });
  return reply.body.data as unknown as Row;
};

let built: ReturnType<typeof buildWorld> | undefined;

/** A world with a supplier of its own, in the books mode asked for. */
async function setup(
  app: Parameters<typeof orderLines>[0],
  testApp: Parameters<typeof buildWorld>[1],
  off: boolean,
): Promise<World> {
  const shared = await (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));
  const w = {
    ...shared,
    supplier: await create(shared.admin, 'supplier', {
      name: `Nhà cung cấp ${randomUUID().slice(0, 6)}`,
    }),
  };
  await books(app, off, w.admin);
  return w;
}

interface Source {
  readonly order: string;
  readonly orderLine: string;
  readonly receipt?: string;
  readonly receiptLine?: string;
}

interface InvoiceRow {
  readonly item: string;
  readonly qty: number;
  readonly rate: number;
  readonly from: Source;
}

const invoiceBody = (w: World, rows: readonly InvoiceRow[]) => ({
  values: {
    supplier: w.supplier,
    postingDate: today,
    billNo: `HD-${randomUUID().slice(0, 6)}`,
    billDate: today,
    dueDate: today,
    updateStock: false,
    allocateAdvancesAutomatically: true,
    onlyIncludeAllocatedPayments: true,
  },
  lines: {
    items: rows.map(({ item, qty, rate, from }) => ({
      values: {
        itemCode: item,
        qty,
        rate,
        purchaseOrder: from.order,
        purchaseOrderItem: from.orderLine,
        ...(from.receipt
          ? {
              purchaseReceipt: from.receipt,
              purchaseReceiptItem: from.receiptLine,
            }
          : {}),
      },
    })),
  },
});

/** An invoice as "Lập hoá đơn" makes it: a row naming its source rows, the goods not taken into stock again. */
const draftInvoice = (w: World, rows: readonly InvoiceRow[]) => {
  const body = invoiceBody(w, rows);
  return create(w.admin, 'purchaseInvoice', body.values, {
    lines: body.lines,
  });
};

const payAhead = (w: World, order: string, amount: number) =>
  ok(
    w,
    '/purchasing/pay',
    {
      supplier: w.supplier,
      source: 'cash',
      date: today,
      amount,
      allocations: [{ type: 'purchaseOrder', id: order, amount }],
    },
    operationKey(),
  );

const goodsOf = async (w: World, invoice: string) =>
  (await ok(w, `/purchasing/invoices/${invoice}/goods`)) as unknown as {
    lines: {
      mode: string;
      awaitingQty: number;
      missingQty: number;
      receivedQty: number;
    }[];
  };

/** The stored rows of an invoice, in order. */
const invoiceRowsOf = async (
  app: Parameters<typeof orderLines>[0],
  invoice: string,
) =>
  (await (await connectionOf(app).client<Knex>())('purchase_invoice_items')
    .where({ document_id: invoice })
    .orderBy('sort')) as Row[];

const noSecondReceipt = async (w: World, invoice: string) =>
  expect(
    (await ask(w.admin, `/purchasing/invoices/${invoice}/receipt`, {})).body
      .error?.reason,
  ).toBe('PURCHASING_PR_NOT_AWAITED');

for (const off of [false, true])
  test(`item 3: money paid ahead after the draft is taken at confirmation, and the three places agree; books off: ${off}`, async ({
    app,
    testApp,
  }) => {
    const w = await setup(app, testApp, off);
    const item = await newItem(w);
    const payable = await accountBalance(app, '331');
    const order = await makeOrder(w, [
      { itemCode: item, qty: 10, rate: 450_000 },
    ]);
    await approve(w, 'purchaseOrder', order);
    const receipt = await makeReceipt(app, w, order, [{ qty: 10 }]);
    await approve(w, 'purchaseReceipt', receipt);
    const [orderLine] = await orderLines(app, order);
    const [receiptLine] = await receiptLines(app, receipt);

    // The draft is written first, as "Lập hoá đơn" does; the advance is paid afterwards.
    const invoice = await draftInvoice(w, [
      {
        item,
        qty: 10,
        rate: 450_000,
        from: {
          order,
          orderLine: String(orderLine.id),
          receipt,
          receiptLine: String(receiptLine.id),
        },
      },
    ]);
    await payAhead(w, order, 4_500_000);
    expect(
      Number((await rowOf(app, 'purchaseOrders', order)).advancePaid),
    ).toBe(4_500_000);
    await approve(w, 'purchaseInvoice', invoice);

    // The invoice: nothing left to pay, nothing on the way, no second receipt to make.
    const row = await rowOf(app, 'purchaseInvoices', invoice);
    expect(Number(row.outstandingAmount)).toBe(0);
    expect(
      Number((await rowOf(app, 'purchaseOrders', order)).advancePaid),
    ).toBe(0);
    const goods = await goodsOf(w, invoice);
    expect(goods.lines.map((line) => line.mode)).toEqual(['matched']);
    expect(goods.lines.map((line) => line.awaitingQty)).toEqual([0]);
    await noSecondReceipt(w, invoice);

    // The payables screen of the supplier: no debt, nothing paid ahead, nothing unbilled, nothing due this week.
    const payables = await ok(w, `/purchasing/payables?supplier=${w.supplier}`);
    for (const one of (payables.rows as Row[]).filter(
      (entry) => entry.supplier === w.supplier,
    ))
      expect(one).toMatchObject({
        thisWeek: 0,
        overdue: 0,
        debt: 0,
        prepaid: 0,
        unbilled: 0,
      });
    // The home card "Hoá đơn mua đến hạn" and the unbilled receipts do not count it.
    const supplier = String(
      (await rowOf(app, 'suppliers', w.supplier)).supplierName ??
        (await rowOf(app, 'suppliers', w.supplier)).name,
    );
    const home = await ok(w, '/purchasing/home');
    expect(
      (home.attention as Row[])
        .filter((one) => one.key === 'dueThisWeek')
        .map((one) => one.supplier),
    ).not.toContain(supplier);
    // With the books on the supplier's account is square: the receipt owed 4.5 million, the payment paid it.
    if (!off) expect((await accountBalance(app, '331')) - payable).toBe(0);
    await books(app, false, w.admin);
  });

for (const off of [false, true])
  test(`item 2: an invoice of an order waits only for what the order has not received; books off: ${off}`, async ({
    app,
    testApp,
  }) => {
    const w = await setup(app, testApp, off);
    const item = await newItem(w);

    // Received in full, invoiced from the order (ERPNext's "Create > Purchase Invoice" on the order, `po_detail` only): the
    // invoice is joined to the receipt, so nothing is on the way, no second receipt is offered and the receipt reads as
    // invoiced. With the books on the receipt's debt moves to the invoice: no second entry on 156, none on 151.
    const whole = await makeOrder(w, [
      { itemCode: item, qty: 10, rate: 450_000 },
    ]);
    await approve(w, 'purchaseOrder', whole);
    const wholeReceipt = await makeReceipt(app, w, whole, [{ qty: 10 }]);
    await approve(w, 'purchaseReceipt', wholeReceipt);
    const [wholeLine] = await orderLines(app, whole);
    const [wholeReceiptLine] = await receiptLines(app, wholeReceipt);
    const stock = await accountBalance(app, '156');
    const full = await draftInvoice(w, [
      {
        item,
        qty: 10,
        rate: 450_000,
        from: { order: whole, orderLine: String(wholeLine.id) },
      },
    ]);
    const joined = await invoiceRowsOf(app, full);
    expect(
      joined.map((row) => [
        Number(row.qty),
        row.purchase_receipt_item ? String(row.purchase_receipt_item) : null,
      ]),
    ).toEqual([[10, String(wholeReceiptLine.id)]]);
    await approve(w, 'purchaseInvoice', full);
    expect((await goodsOf(w, full)).lines[0]).toMatchObject({
      mode: 'matched',
      awaitingQty: 0,
      missingQty: 0,
    });
    await noSecondReceipt(w, full);
    expect(
      Number((await receiptLines(app, wholeReceipt))[0].invoiced_qty),
    ).toBe(10);
    if (!off) {
      expect((await accountBalance(app, '156')) - stock).toBe(0);
      expect(await accountBalance(app, '151')).toBe(0);
    }
    const none = await runTransit(
      connectionOf(app),
      app.container.resolve(postingServiceToken),
      monthEndOf(today),
    );
    expect(none.refused).toEqual([]);
    if (!off) expect(await accountBalance(app, '151')).toBe(0);

    // Four of ten received, the invoice made from the order for all ten: four are joined to the receipt, six stay on the
    // order and wait. The arrival receipt offered has six.
    const part = await makeOrder(w, [
      { itemCode: item, qty: 10, rate: 450_000 },
    ]);
    await approve(w, 'purchaseOrder', part);
    const partReceipt = await makeReceipt(app, w, part, [{ qty: 4 }]);
    await approve(w, 'purchaseReceipt', partReceipt);
    const [partLine] = await orderLines(app, part);
    const [partReceiptLine] = await receiptLines(app, partReceipt);
    const some = await draftInvoice(w, [
      {
        item,
        qty: 10,
        rate: 450_000,
        from: { order: part, orderLine: String(partLine.id) },
      },
    ]);
    expect(
      (await invoiceRowsOf(app, some)).map((row) => [
        Number(row.qty),
        row.purchase_receipt_item ? String(row.purchase_receipt_item) : null,
      ]),
    ).toEqual([
      [4, String(partReceiptLine.id)],
      [6, null],
    ]);
    await approve(w, 'purchaseInvoice', some);
    const lines = (await goodsOf(w, some)).lines;
    expect(lines.map((one) => one.mode)).toEqual(['matched', 'awaiting']);
    expect(lines.map((one) => one.awaitingQty)).toEqual([0, 6]);
    const arrival = await ok(w, `/purchasing/invoices/${some}/receipt`, {});
    expect(
      String((await rowOf(app, 'purchaseReceipts', String(arrival.id))).status),
    ).toBe('draft');
    expect(
      (await receiptLines(app, String(arrival.id))).map((one) =>
        Number(one.qty),
      ),
    ).toEqual([6]);

    // Billed before anything came, then received straight from the order: the invoice no longer shows goods on the way.
    const early = await makeOrder(w, [
      { itemCode: item, qty: 5, rate: 450_000 },
    ]);
    await approve(w, 'purchaseOrder', early);
    const [earlyLine] = await orderLines(app, early);
    const before = await draftInvoice(w, [
      {
        item,
        qty: 5,
        rate: 450_000,
        from: { order: early, orderLine: String(earlyLine.id) },
      },
    ]);
    await approve(w, 'purchaseInvoice', before);
    expect((await goodsOf(w, before)).lines[0].awaitingQty).toBe(5);
    await approve(
      w,
      'purchaseReceipt',
      await makeReceipt(app, w, early, [{ qty: 5 }]),
    );
    expect((await goodsOf(w, before)).lines[0].awaitingQty).toBe(0);
    await noSecondReceipt(w, before);
    await books(app, false, w.admin);
  });

for (const off of [false, true])
  test(`item 2: the month-end entry on 151 leaves out goods that came straight from the order; books off: ${off}`, async ({
    app,
    testApp,
  }) => {
    const w = await setup(app, testApp, off);
    const item = await newItem(w);
    const posting = app.container.resolve(postingServiceToken);
    const run = () =>
      runTransit(connectionOf(app), posting, monthEndOf(today));
    // Whatever other cases left waiting is entered first, so what follows is only this case.
    expect((await run()).refused).toEqual([]);
    const before = await accountBalance(app, '151');

    // Billed ahead for 5, all 5 received straight from the order: nothing is entered.
    const whole = await makeOrder(w, [
      { itemCode: item, qty: 5, rate: 450_000 },
    ]);
    await approve(w, 'purchaseOrder', whole);
    const [wholeLine] = await orderLines(app, whole);
    const early = await draftInvoice(w, [
      {
        item,
        qty: 5,
        rate: 450_000,
        from: { order: whole, orderLine: String(wholeLine.id) },
      },
    ]);
    await approve(w, 'purchaseInvoice', early);
    await approve(
      w,
      'purchaseReceipt',
      await makeReceipt(app, w, whole, [{ qty: 5 }]),
    );
    const none = await run();
    expect(none.refused).toEqual([]);
    expect(none.made).toEqual([]);
    expect((await accountBalance(app, '151')) - before).toBe(0);

    // Billed ahead for 10, 4 received straight from the order: only the 6 that did not come are entered.
    const half = await makeOrder(w, [
      { itemCode: item, qty: 10, rate: 450_000 },
    ]);
    await approve(w, 'purchaseOrder', half);
    const [halfLine] = await orderLines(app, half);
    const late = await draftInvoice(w, [
      {
        item,
        qty: 10,
        rate: 450_000,
        from: { order: half, orderLine: String(halfLine.id) },
      },
    ]);
    await approve(w, 'purchaseInvoice', late);
    await approve(
      w,
      'purchaseReceipt',
      await makeReceipt(app, w, half, [{ qty: 4 }]),
    );
    expect((await run()).refused).toEqual([]);
    if (!off)
      expect((await accountBalance(app, '151')) - before).toBe(6 * 450_000);
    await books(app, false, w.admin);
  });

for (const off of [false, true])
  test(`item 3: an invoice that goes through an approval flow takes the money paid ahead at the last approval; books off: ${off}`, async ({
    app,
    testApp,
  }) => {
    const w = await setup(app, testApp, off);
    const item = await newItem(w);
    const approverName = `duyet${randomUUID().replaceAll('-', '').slice(0, 6)}`;
    const made = await call(
      w.admin,
      '/users',
      send({
        name: 'Người duyệt',
        username: approverName,
        email: `${approverName}@example.test`,
        password: 'Member-test-123!',
      }),
    );
    expect(made.status).toBe(201);
    const approver = String((made.body.data as unknown as Row).id);
    // A flow of one level for this supplier's invoices only.
    const approvals = app.container.resolve(approvalServiceToken);
    await approvals.createFlow(approver, {
      type: 'purchaseInvoice',
      title: `Duyệt ${w.supplier}`,
      definition: {
        conditions: [{ field: 'supplier', op: 'eq', value: w.supplier }],
        levels: [
          {
            title: 'Duyệt',
            groups: [{ sources: [{ kind: 'user', userIds: [approver] }] }],
          },
        ],
      },
    });
    const order = await makeOrder(w, [
      { itemCode: item, qty: 10, rate: 450_000 },
    ]);
    await approve(w, 'purchaseOrder', order);
    const receipt = await makeReceipt(app, w, order, [{ qty: 10 }]);
    await approve(w, 'purchaseReceipt', receipt);
    const [orderLine] = await orderLines(app, order);
    const [receiptLine] = await receiptLines(app, receipt);
    const invoice = await draftInvoice(w, [
      {
        item,
        qty: 10,
        rate: 450_000,
        from: {
          order,
          orderLine: String(orderLine.id),
          receipt,
          receiptLine: String(receiptLine.id),
        },
      },
    ]);
    const sent = await step(w.admin, 'purchaseInvoice', invoice, 'submit');
    expect({ status: sent.status, error: sent.body.error }).toMatchObject({
      status: 200,
    });
    expect(String((await rowOf(app, 'purchaseInvoices', invoice)).status)).toBe(
      'review',
    );
    // The money is paid while the invoice waits for its approver.
    await payAhead(w, order, 4_500_000);
    const [task] = await connectionOf(app)
      .query.selectFrom('approvalTasks')
      .select(['id'])
      .where('recordId', '=', invoice)
      .execute<{ id: string }>();
    await approvals.approve(approver, task.id, {});
    const row = await rowOf(app, 'purchaseInvoices', invoice);
    expect(String(row.status)).toBe('approved');
    expect(Number(row.outstandingAmount)).toBe(0);
    expect(
      Number((await rowOf(app, 'purchaseOrders', order)).advancePaid),
    ).toBe(0);
    await books(app, false, w.admin);
  });
