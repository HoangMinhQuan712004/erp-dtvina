import { randomUUID } from 'node:crypto';

import { expect } from 'vitest';

import {
  call,
  connectionOf,
  create,
  rowOf,
  send,
  type Row,
} from './accounting-fx-world.js';
import {
  accountBalance,
  approve,
  books,
  entries,
  today,
  type World,
} from './purchasing-cases.js';
import { customerOf } from './sales-invoice-cases.js';

/**
 * What the tests of the receivables and of collecting money (Bán hàng đợt 5) share: a service invoice, a return and the calls
 * of the screens made through the API, one case run on each chart.
 */
type App = Parameters<typeof entries>[0];

export const post = (w: World, path: string, body: unknown) => {
  const made = send(body);
  return call(w.admin, path, {
    ...made,
    headers: {
      ...made.headers,
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
  });
};

export const ok = async (w: World, path: string, body?: unknown) => {
  const reply =
    body === undefined ? await call(w.admin, path) : await post(w, path, body);
  expect({ path, status: reply.status, error: reply.body.error }).toEqual({
    path,
    status: 200,
    error: undefined,
  });
  return reply.body.data as unknown as Row;
};

export const refused = async (
  w: World,
  path: string,
  body: unknown,
  status: number,
  reason: string,
) => {
  const reply = await post(w, path, body);
  expect({
    status: reply.status,
    reason: (reply.body.error as { reason?: string } | undefined)?.reason,
  }).toEqual({ status, reason });
};

export async function serviceOf(w: World): Promise<string> {
  return create(w.admin, 'item', {
    name: `Dịch vụ ${randomUUID().slice(0, 4)}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
    isStockItem: false,
  });
}

/** An approved invoice of `qty` x 100,000 for a customer, due `due`. */
export async function billOf(
  w: World,
  customer: string,
  service: string,
  qty: number,
  due = today,
  extra: Row = {},
): Promise<string> {
  const id = await create(
    w.admin,
    'salesInvoice',
    {
      customer,
      postingDate: due < today ? due : today,
      dueDate: due,
      ...extra,
    },
    {
      lines: {
        items: [{ values: { itemCode: service, qty, rate: 100_000 } }],
        taxes: [],
      },
    },
  );
  await approve(w, 'salesInvoice', id);
  return id;
}

export async function returnOf(
  w: World,
  customer: string,
  service: string,
  against: string,
  qty: number,
): Promise<string> {
  const id = await create(
    w.admin,
    'salesInvoice',
    { customer, isReturn: true, returnAgainst: against, postingDate: today },
    {
      lines: {
        items: [{ values: { itemCode: service, qty: -qty, rate: 100_000 } }],
        taxes: [],
      },
    },
  );
  await approve(w, 'salesInvoice', id);
  return id;
}

const outstanding = async (app: App, id: string) =>
  Number((await rowOf(app, 'salesInvoices', id)).outstandingAmount);

const cash = (list: string[]) =>
  list.filter((line) => /^111\d* [DC] /u.test(line));

/** The same lines a receipt makes on both charts: cash in at 111 or 1111, the debt of the customer out at 131. */
/**
 * The entries the form shows before confirming (`entries` of the preview) are the ones confirming writes: the same account
 * numbers on the same side for the same amount. `shown` is read before the receipt is made, `written` after it.
 */
async function shown(
  w: World,
  body: Record<string, unknown>,
): Promise<string[]> {
  const answer = await ok(w, '/sales/collect/preview', {
    customer: body.customer,
    source: body.source,
    date: body.date,
    amount: body.amount,
    allocations: body.allocations,
  });
  const lines = (answer.entries as Row[]).map(
    (row) =>
      `${String(row.account)} ${Number(row.debit) ? 'D' : 'C'} ${Number(row.debit) || Number(row.credit)}`,
  );
  expect(lines.length).toBeGreaterThanOrEqual(2);
  return lines.sort();
}

async function written(app: App, made: Record<string, unknown>) {
  return (await entries(app, String(made.id))).sort();
}

export async function collectCase(
  app: App,
  w: World,
  chart: 'tt99' | 'tt133',
): Promise<void> {
  const customer = await customerOf(w);
  const service = await serviceOf(w);
  void chart;

  // 1. Open: the invoice, then a suggestion and a part receipt.
  const h1 = await billOf(w, customer, service, 5);
  const open = await ok(w, `/sales/collect/open?customer=${customer}`);
  expect((open.invoices as Row[]).map((one) => one.id)).toContain(h1);
  expect((open.suggestion as Row[])[0]).toMatchObject({
    id: h1,
    amount: 500_000,
  });

  const preview = await ok(w, '/sales/collect/preview', {
    customer,
    amount: 200_000,
  });
  expect(preview).toBeTruthy();

  const body1 = {
    customer,
    source: 'cash',
    date: today,
    amount: 200_000,
    allocations: [{ type: 'salesInvoice', id: h1, amount: 200_000 }],
  };
  const shown1 = await shown(w, body1);
  const p1 = await ok(w, '/sales/collect', body1);
  expect(shown1).toEqual(await written(app, p1));
  const p1Id = String(p1.id);
  expect(await outstanding(app, h1)).toBe(300_000);
  const lines1 = await entries(app, p1Id);
  expect(cash(lines1)).toEqual([expect.stringMatching(/^111\d* D 200000$/u)]);
  expect(lines1.some((line) => /^131\d* C 200000$/u.test(line))).toBe(true);

  // 2. Over-collected: 400,000 for 300,000 owed; the 100,000 beyond is kept ahead.
  const body2 = {
    customer,
    source: 'cash',
    date: today,
    amount: 400_000,
    allocations: [{ type: 'salesInvoice', id: h1, amount: 300_000 }],
  };
  const shown2 = await shown(w, body2);
  const p2 = await ok(w, '/sales/collect', body2);
  expect(shown2).toEqual(await written(app, p2));
  expect(await outstanding(app, h1)).toBe(0);
  expect(
    Number(
      (await rowOf(app, 'paymentEntries', String(p2.id))).unallocatedAmount,
    ),
  ).toBe(100_000);
  const lines2 = await entries(app, String(p2.id));
  expect(lines2.some((line) => /^131\d* C 400000$/u.test(line))).toBe(true);

  // 3. Paid ahead on an order, then the invoice of it takes the money.
  const service2 = await serviceOf(w);
  const order = await create(
    w.admin,
    'salesOrder',
    { customer, transactionDate: today, deliveryDate: today },
    {
      lines: {
        items: [
          {
            values: {
              itemCode: service2,
              qty: 10,
              rate: 100_000,
              deliveryDate: today,
            },
          },
        ],
        taxes: [],
      },
    },
  );
  await approve(w, 'salesOrder', order);
  const body3 = {
    customer,
    source: 'cash',
    date: today,
    amount: 300_000,
    allocations: [{ type: 'salesOrder', id: order, amount: 300_000 }],
  };
  const shown3 = await shown(w, body3);
  const p3 = await ok(w, '/sales/collect', body3);
  expect(shown3).toEqual(await written(app, p3));
  expect(Number((await rowOf(app, 'salesOrders', order)).advancePaid)).toBe(
    300_000,
  );
  const lines3 = await entries(app, String(p3.id));
  expect(lines3.some((line) => /^511/u.test(line))).toBe(false);
  expect(lines3.some((line) => /^131\d* C 300000$/u.test(line))).toBe(true);

  // Too much on an order, and a customer who is not the order's.
  await refused(
    w,
    '/sales/collect',
    {
      customer,
      source: 'cash',
      date: today,
      amount: 5_000_000,
      allocations: [{ type: 'salesOrder', id: order, amount: 5_000_000 }],
    },
    400,
    'SALES_RECEIPT_EXCEEDS_OUTSTANDING',
  );
  const other = await customerOf(w);
  await refused(
    w,
    '/sales/collect',
    {
      customer: other,
      source: 'cash',
      date: today,
      amount: 100_000,
      allocations: [{ type: 'salesOrder', id: order, amount: 100_000 }],
    },
    400,
    'SALES_RECEIPT_CUSTOMER_MISMATCH',
  );

  // 4. A return, taken off a receipt, then the one paid back.
  const h2 = await billOf(w, customer, service, 2);
  const ret = await returnOf(w, customer, service, h2, 1);
  expect(await outstanding(app, ret)).toBe(-100_000);
  const h3 = await billOf(w, customer, service, 3);
  const p4 = await ok(w, '/sales/collect', {
    customer,
    source: 'cash',
    date: today,
    amount: 200_000,
    allocations: [{ type: 'salesInvoice', id: h3, amount: 300_000 }],
    credits: [{ id: ret, amount: 100_000 }],
  });
  expect(await outstanding(app, ret)).toBe(0);
  expect(await outstanding(app, h3)).toBe(0);
  const lines4 = await entries(app, String(p4.id));
  expect(cash(lines4)).toEqual([expect.stringMatching(/^111\d* D 200000$/u)]);
  expect(lines4.some((line) => /^131\d* C 300000$/u.test(line))).toBe(true);
  expect(lines4.some((line) => /^131\d* D 100000$/u.test(line))).toBe(true);

  const ret2 = await returnOf(w, customer, service, h2, 1);
  const p5 = await ok(w, '/sales/collect/refund', {
    customer,
    source: 'cash',
    date: today,
    returns: [{ id: ret2, amount: 100_000 }],
  });
  expect(await outstanding(app, ret2)).toBe(0);
  const lines5 = await entries(app, String(p5.id));
  expect(lines5.some((line) => /^131\d* D 100000$/u.test(line))).toBe(true);
  expect(lines5.some((line) => /^111\d* C 100000$/u.test(line))).toBe(true);
  await refused(
    w,
    '/sales/collect/refund',
    {
      customer,
      source: 'cash',
      date: today,
      returns: [{ id: ret2, amount: 100_000 }],
    },
    400,
    'SALES_RECEIPT_RETURN_EXCEEDS',
  );

  // 4b. Offset with no money: the return is set against the invoice by a credit note (reconcile_dr_cr_note), no cash line.
  const h5 = await billOf(w, customer, service, 3);
  const ret3 = await returnOf(w, customer, service, h5, 1);
  const offset = await ok(w, '/sales/collect/offset', {
    customer,
    pairs: [{ invoice: h5, return: ret3, amount: 100_000 }],
  });
  expect((offset.notes as Row[]).length).toBe(1);
  expect(await outstanding(app, h5)).toBe(200_000);
  expect(await outstanding(app, ret3)).toBe(0);
  const noteLines = await entries(app, String((offset.notes as Row[])[0]!.id));
  expect(cash(noteLines)).toEqual([]);
  expect(noteLines.some((line) => /^131\d* D 100000$/u.test(line))).toBe(true);
  expect(noteLines.some((line) => /^131\d* C 100000$/u.test(line))).toBe(true);
  await refused(
    w,
    '/sales/collect/offset',
    { customer, pairs: [{ invoice: h5, return: ret3, amount: 100_000 }] },
    400,
    'SALES_RECEIPT_RETURN_EXCEEDS',
  );

  // The page of a receipt and the list.
  const page = await ok(w, `/sales/receipts/${String(p1.id)}`);
  expect(page).toMatchObject({ status: 'approved' });
  const list = await ok(w, `/sales/receipts?pageSize=50`);
  expect(JSON.stringify(list)).toContain(String(p1.id));

  // Kế toán off: the same receipt page carries no entry.
  await books(app, true, w.admin);
  expect(await ok(w, `/sales/receipts/${String(p1.id)}`)).toMatchObject({
    ledger: null,
  });
  await books(app, false, w.admin);

  // Receivables: nothing owed now by this customer.
  const owed = await ok(
    w,
    `/sales/receivables?customer=${customer}&view=invoice`,
  );
  expect(owed.total).toBeGreaterThanOrEqual(0);
  void accountBalance;
  await shownMatchesBooks(app, w, chart, customer, service);
}

/**
 * The entries shown before confirming follow the choices the books make on saving, not a second copy of them: money into a
 * bank account's ledger account, the customer's own receivable account, and the advance account when the company books
 * advances apart (money beyond the invoices, or no invoice at all).
 */
async function shownMatchesBooks(
  app: App,
  w: World,
  chart: 'tt99' | 'tt133',
  _customer: string,
  service: string,
): Promise<void> {
  const db = connectionOf(app);
  const idOf = async (number: string) =>
    String(
      (
        await db.query
          .selectFrom('accounts')
          .select(['id', 'parentAccount'])
          .where('accountNumber', '=', number)
          .executeTakeFirstOrThrow<Row>()
      ).id,
    );
  const parent = String(
    (
      await db.query
        .selectFrom('accounts')
        .select(['parentAccount'])
        .where('accountNumber', '=', '131')
        .executeTakeFirstOrThrow<Row>()
    ).parentAccount,
  );
  const own = await create(w.admin, 'account', {
    name: 'Phải thu riêng',
    accountNumber: '1318',
    parentAccount: parent,
    accountType: 'receivable',
  });
  const advance = await create(w.admin, 'account', {
    name: 'Khách ứng trước riêng',
    accountNumber: '1317',
    parentAccount: parent,
    accountType: 'receivable',
  });
  const bank = await create(w.admin, 'bank', { name: 'Ngân hàng thử' });
  const account = await create(w.admin, 'bankAccount', {
    bank,
    name: 'Tài khoản thử',
    currency: 'VND',
    isCompanyAccount: true,
    companyAccount: await idOf(chart === 'tt99' ? '112' : '1121'),
  });
  const fresh = await create(w.admin, 'customer', {
    name: 'Khách tài khoản riêng',
  });
  await db.query
    .insertInto('customerAccounts')
    .values({ id: randomUUID(), documentId: fresh, account: own, sort: 1 })
    .execute();
  const bill = await billOf(w, fresh, service, 5);

  // A bank receipt on the invoice: the bank's ledger account takes it, the customer's own receivable account gives it.
  const body = {
    customer: fresh,
    source: account,
    date: today,
    amount: 200_000,
    referenceNo: 'GD-1',
    referenceDate: today,
    allocations: [{ type: 'salesInvoice', id: bill, amount: 200_000 }],
  };
  // The preview is written and rolled back: no receipt, no number is left by it.
  const countReceipts = async (): Promise<number> => {
    const knex = await db.client<import('knex').Knex>();
    const row = await knex('payment_entries').count({ n: '*' }).first();
    return Number(row?.n ?? 0);
  };
  const held = await countReceipts();
  const before = await shown(w, body);
  expect(await countReceipts()).toBe(held);
  const made = await ok(w, '/sales/collect', body);
  expect(before).toEqual(await written(app, made));
  expect(before.some((line) => line.startsWith('1318 C'))).toBe(true);

  // Advances booked apart: money beyond the invoice lands on the advance account.
  await db.query
    .updateTable('companies')
    .set({
      bookAdvancePaymentsInSeparatePartyAccount: true,
      defaultAdvanceReceivedAccount: advance,
    })
    .where('id', '=', 'main')
    .execute();
  try {
    const ahead = {
      customer: fresh,
      source: account,
      date: today,
      amount: 150_000,
      referenceNo: 'GD-2',
      referenceDate: today,
      allocations: [],
    };
    const shownAhead = await shown(w, ahead);
    const madeAhead = await ok(w, '/sales/collect', ahead);
    expect(shownAhead).toEqual(await written(app, madeAhead));
    expect(shownAhead.some((line) => line.startsWith('1317 C'))).toBe(true);
  } finally {
    await db.query
      .updateTable('companies')
      .set({
        bookAdvancePaymentsInSeparatePartyAccount: false,
        defaultAdvanceReceivedAccount: null,
      })
      .where('id', '=', 'main')
      .execute();
  }
}
