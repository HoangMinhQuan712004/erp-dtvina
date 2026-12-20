// The cases of purchasing-transit-arrival-tt99.test.ts and purchasing-transit-arrival-tt133.test.ts: goods an invoice billed
// before they came, entered on 151 at the end of the month (Nợ 151 / Có 331), then received straight from the order the next
// month (Nợ 156 / Có 151, no second Có 331). Quantities come from the rows, never by proportion.
import { randomUUID } from 'node:crypto';

import type { createAppTest } from '@nocobase/app-testing/server';
import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { postingServiceToken } from '../../server/accounting/posting.js';
import { lastMonthEnd, runTransit } from '../../server/purchasing/transit.js';
import {
  call,
  connectionOf,
  create,
  send,
  step,
  type Row,
} from './accounting-fx-world.js';
import {
  accountBalance,
  approve,
  books,
  makeOrder,
  makeReceipt,
  newItem,
  orderLines,
  today,
  type World,
} from './purchasing-cases.js';
import { invoiceReturn } from './purchasing-returns-cases.js';

const RATE = 450_000;

/** What the three accounts hold now: 151 and 156 as debit balances, 331 as what is owed. */
export const books3 = async (app: Application) => ({
  transit: await accountBalance(app, '151'),
  goods: await accountBalance(app, '156'),
  payable: -(await accountBalance(app, '331')),
});

type Books = Awaited<ReturnType<typeof books3>>;

const since = (now: Books, before: Books): Books => ({
  transit: now.transit - before.transit,
  goods: now.goods - before.goods,
  payable: now.payable - before.payable,
});

/** A world with a supplier of its own, books on. */
export async function ownWorld(
  app: Application,
  shared: World,
): Promise<World> {
  const w = {
    ...shared,
    supplier: await create(shared.admin, 'supplier', {
      name: `Nhà cung cấp ${randomUUID().slice(0, 6)}`,
    }),
  };
  await books(app, false, w.admin);
  return w;
}

/** An order of `qty` at 450.000, approved, and an invoice of all of it dated last month end, approved: 151 takes it at once. */
async function billedAhead(app: Application, w: World, qty: number) {
  const item = await newItem(w);
  const order = await makeOrder(w, [{ itemCode: item, qty, rate: RATE }]);
  await approve(w, 'purchaseOrder', order);
  const [line] = await orderLines(app, order);
  const made = await call(
    w.admin,
    '/documents/purchaseInvoice/records',
    send({
      values: {
        supplier: w.supplier,
        postingDate: lastMonthEnd(),
        setPostingTime: true,
        postingTime: '08:00:00',
        billNo: `HD-${randomUUID().slice(0, 6)}`,
        billDate: lastMonthEnd(),
        dueDate: today,
        updateStock: false,
      },
      lines: {
        items: [
          {
            values: {
              itemCode: item,
              qty,
              rate: RATE,
              purchaseOrder: order,
              purchaseOrderItem: String(line.id),
            },
          },
        ],
      },
    }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const invoice = String(made.body.data!.id);
  await approve(w, 'purchaseInvoice', invoice);
  return { item, order, invoice, line: String(line.id) };
}

const rowsOf = async (
  app: Application,
  table: 'purchase_invoice_items' | 'purchase_receipt_items',
  id: string,
) =>
  (await (
    await connectionOf(app).client<Knex>()
  )(table)
    .where({ document_id: id })
    .orderBy('sort')) as Row[];

/** Receives `qty` straight from the order, dated today (a month after the invoice). */
const receive = (app: Application, w: World, order: string, qty: number) =>
  makeReceipt(app, w, order, [{ qty, rate: RATE }]);

export function transitArrivalCases(
  test: ReturnType<typeof createAppTest>,
  world: (app: any, testApp: any) => Promise<World>,
): void {
  test('goods billed for 10, 4 then 6 received from the order: 151 is cleared by the receipts, 331 does not move', async ({
    app,
    testApp,
  }: any) => {
    const w = await ownWorld(app, await world(app, testApp));
    const zero = await books3(app);
    const billed = await billedAhead(app, w, 10);
    // Last month end: Nợ 151 4.500.000 / Có 331 4.500.000.
    expect(since(await books3(app), zero)).toEqual({
      transit: 10 * RATE,
      goods: 0,
      payable: 10 * RATE,
    });

    const first = await receive(app, w, billed.order, 4);
    // The receipt names the invoice row for 4, at the invoice's price.
    const firstRows = await rowsOf(app, 'purchase_receipt_items', first);
    expect(firstRows).toHaveLength(1);
    expect(Number(firstRows[0].qty)).toBe(4);
    expect(String(firstRows[0].purchase_invoice)).toBe(billed.invoice);
    await approve(w, 'purchaseReceipt', first);
    // Nợ 156 1.800.000 / Có 151 1.800.000.
    expect(since(await books3(app), zero)).toEqual({
      transit: 6 * RATE,
      goods: 4 * RATE,
      payable: 10 * RATE,
    });

    const second = await receive(app, w, billed.order, 6);
    await approve(w, 'purchaseReceipt', second);
    // Nợ 156 2.700.000 / Có 151 2.700.000.
    expect(since(await books3(app), zero)).toEqual({
      transit: 0,
      goods: 10 * RATE,
      payable: 10 * RATE,
    });
    const invoiceRows = await rowsOf(
      app,
      'purchase_invoice_items',
      billed.invoice,
    );
    expect(Number(invoiceRows[0].awaiting_qty)).toBe(0);
    // Nothing is left to enter at the next month end.
    const posting = app.container.resolve(postingServiceToken);
    const job = await runTransit(connectionOf(app), posting, lastMonthEnd());
    expect(job.refused).toEqual([]);
    expect(since(await books3(app), zero)).toEqual({
      transit: 0,
      goods: 10 * RATE,
      payable: 10 * RATE,
    });
  });

  test('billed for 10, 4 received: 151 holds exactly the 6 that did not come, by quantity', async ({
    app,
    testApp,
  }: any) => {
    const w = await ownWorld(app, await world(app, testApp));
    const zero = await books3(app);
    const billed = await billedAhead(app, w, 10);
    await approve(w, 'purchaseReceipt', await receive(app, w, billed.order, 4));
    // The end of the month the goods came in: what still waits is 6 x 450.000, not a share of 10.
    const posting = app.container.resolve(postingServiceToken);
    const end = new Date(
      Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0),
    )
      .toISOString()
      .slice(0, 10);
    const job = await runTransit(connectionOf(app), posting, end);
    expect(job.refused).toEqual([]);
    expect(since(await books3(app), zero)).toEqual({
      transit: 6 * RATE,
      goods: 4 * RATE,
      payable: 10 * RATE,
    });
    const rows = await rowsOf(app, 'purchase_invoice_items', billed.invoice);
    expect(Number(rows[0].awaiting_qty)).toBe(6);
  });

  test('a receipt that took goods off 151 is cancelled, and another one returned: the balances stay right', async ({
    app,
    testApp,
  }: any) => {
    const w = await ownWorld(app, await world(app, testApp));
    const zero = await books3(app);
    const billed = await billedAhead(app, w, 10);
    const first = await receive(app, w, billed.order, 4);
    await approve(w, 'purchaseReceipt', first);
    expect(
      (await step(w.admin, 'purchaseReceipt', first, 'cancel')).status,
    ).toBe(200);
    // The goods wait again, on 151 as before.
    expect(since(await books3(app), zero)).toEqual({
      transit: 10 * RATE,
      goods: 0,
      payable: 10 * RATE,
    });
    expect(
      Number(
        (await rowsOf(app, 'purchase_invoice_items', billed.invoice))[0]
          .awaiting_qty,
      ),
    ).toBe(10);

    // Received in full from the order, in one receipt.
    const whole = await receive(app, w, billed.order, 10);
    await approve(w, 'purchaseReceipt', whole);
    expect(since(await books3(app), zero)).toEqual({
      transit: 0,
      goods: 10 * RATE,
      payable: 10 * RATE,
    });

    // 3 go back to the supplier on the invoice: stock and the debt come down, 151 stays empty.
    await invoiceReturn(app, w, billed.invoice, -3);
    expect(since(await books3(app), zero)).toEqual({
      transit: 0,
      goods: 7 * RATE,
      payable: 7 * RATE,
    });
  });
}
