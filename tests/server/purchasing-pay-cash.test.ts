// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';
import { expect } from 'vitest';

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
  accountBalance,
  approve,
  books,
  buildWorld,
  newItem,
  stockValue,
  today,
  type World,
} from './purchasing-cases.js';

/** The cash table at the end of docs/design/mua-hang-fields/dot-2-hoa-don-va-tra-tien.md, case by case. */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const key = () => `${Date.now()}.${randomUUID()}`;
const post = (w: World, path: string, body: unknown) => {
  const made = send(body);
  return call(w.admin, path, {
    ...made,
    headers: { ...made.headers, 'Idempotency-Key': key() },
  });
};
const ok = async (w: World, path: string, body: unknown) => {
  const reply = await post(w, path, body);
  expect({ path, status: reply.status, error: reply.body.error }).toEqual({
    path,
    status: 200,
    error: undefined,
  });
  return reply.body.data as unknown as Row;
};

const supplier = async (w: World): Promise<World> => ({
  ...w,
  supplier: await create(w.admin, 'supplier', {
    name: `Bán ${randomUUID().slice(0, 8)}`,
  }),
});

async function accountOf(app: Application, number: string) {
  const row = await connectionOf(app)
    .query.selectFrom('accounts')
    .select(['id'])
    .where('accountNumber', '=', number)
    .where('isGroup', '=', false)
    .executeTakeFirst<{ id: string }>();
  return String(row?.id);
}
const vatAccount = (app: Application) => accountOf(app, '1331');

async function draftInvoice(
  app: Application,
  w: World,
  item: string,
  qty: number,
  rate: number,
  values: Row = {},
  tax = 10,
  // With Kế toán off nobody names an account: the machine fills them.
  off = false,
) {
  return create(
    w.admin,
    'purchaseInvoice',
    {
      supplier: w.supplier,
      postingDate: today,
      billDate: today,
      billNo: `HD-${randomUUID().slice(0, 6)}`,
      dueDate: today,
      ...values,
    },
    {
      lines: {
        items: [
          {
            values: {
              itemCode: item,
              qty,
              rate,
              ...(values.updateStock ? { warehouse: w.warehouse } : {}),
            },
          },
        ],
        taxes: tax
          ? [
              {
                values: {
                  chargeType: 'onNetTotal',
                  ...(off ? {} : { accountHead: await vatAccount(app) }),
                  rate: tax,
                  description: 'VAT',
                },
              },
            ]
          : [],
      },
    },
  );
}

async function invoice(...args: Parameters<typeof draftInvoice>) {
  const id = await draftInvoice(...args);
  await approve(args[1], 'purchaseInvoice', id);
  return id;
}

const pay = (w: World, id: string, amount: number, extra: Row = {}) => ({
  supplier: w.supplier,
  source: 'cash',
  date: today,
  amount,
  allocations: [{ type: 'purchaseInvoice', id, amount }],
  ...extra,
});

/** What the cash rows of one supplier say was lost. */
async function lost(app: Application, w: World) {
  const knex = await connectionOf(app).client<Knex>();
  const rows = (await knex('purchase_cash_losses').where({
    supplier: w.supplier,
    status: 'posted',
  })) as Row[];
  return {
    vat: rows.reduce((sum, row) => sum + Number(row.lost_vat), 0),
    expense: rows.reduce((sum, row) => sum + Number(row.paid_amount), 0),
  };
}

async function vatReturn(w: World) {
  const [year, month] = today.split('-').map(Number);
  const reply = await call(
    w.admin,
    '/accounting/reports/vatReturn',
    send({ periodKind: 'month', year, period: month }),
  );
  expect(reply.status).toBe(200);
  const data = reply.body.data as unknown as {
    indicators: { key: string; value: number }[];
  };
  return Number(data.indicators.find((one) => one.key === '25')?.value);
}

/** 133 is what the return deducts, and the stock account is what the stock ledger holds. */
async function balanced(app: Application, w: World) {
  expect(await accountBalance(app, '133')).toBeCloseTo(await vatReturn(w), 0);
  expect(await accountBalance(app, '156')).toBeCloseTo(
    await stockValue(app),
    0,
  );
  const knex = await connectionOf(app).client<Knex>();
  const owed = (await knex('payment_ledger_entries')
    .where({ delinked: false, account_type: 'payable' })
    .sum({ n: 'amount' })
    .first()) as { n: unknown };
  expect(-(await accountBalance(app, '331'))).toBeCloseTo(Number(owed.n), 0);
}

let built: Promise<World> | undefined;

test('below, at and over 5,000,000; two invoices of a day; half by bank; cancelled', async ({
  app,
  testApp,
}) => {
  const base = await (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));
  const service = await create(base.admin, 'item', {
    name: 'Dịch vụ sửa chữa',
    uom: base.uom,
    itemGroup: base.itemGroup,
    isStockItem: false,
  });

  // Under 5,000,000: paid in cash with no question.
  const small = await supplier(base);
  const a = await invoice(app, small, service, 1, 4_000_000);
  await ok(small, '/purchasing/pay', pay(small, a, 4_400_000));
  expect(await lost(app, small)).toEqual({ vat: 0, expense: 0 });

  // Exactly 5,000,000 with no VAT: the expense alone.
  const exact = await supplier(base);
  const b = await invoice(app, exact, service, 1, 5_000_000, {}, 0);
  const refused = await post(
    exact,
    '/purchasing/pay',
    pay(exact, b, 5_000_000),
  );
  expect(refused.body.error?.reason).toBe('PURCHASING_PAY_CASH_CONFIRM');
  await ok(
    exact,
    '/purchasing/pay',
    pay(exact, b, 5_000_000, { confirmCash: true }),
  );
  expect(await lost(app, exact)).toEqual({ vat: 0, expense: 5_000_000 });

  // Two invoices of one day: the second one makes the first, already paid in cash, count.
  const day = await supplier(base);
  const c = await invoice(app, day, service, 1, 3_000_000);
  await ok(day, '/purchasing/pay', pay(day, c, 3_300_000));
  expect(await lost(app, day)).toEqual({ vat: 0, expense: 0 });
  const d = await invoice(app, day, service, 1, 3_000_000);
  expect(await lost(app, day)).toEqual({ vat: 300_000, expense: 3_300_000 });
  await balanced(app, base);
  // Cancelling the second gives it back.
  const cancelled = await step(day.admin, 'purchaseInvoice', d, 'cancel');
  expect(cancelled.body.error).toBeUndefined();
  expect(await lost(app, day)).toEqual({ vat: 0, expense: 0 });
  await balanced(app, base);

  // Half in cash, half by bank: only the cash part.
  const half = await supplier(base);
  const e = await invoice(app, half, service, 1, 10_000_000);
  const preview = await ok(half, '/purchasing/pay/preview', {
    supplier: half.supplier,
    source: 'cash',
    amount: 5_500_000,
  });
  expect(preview.cashWarning).toMatchObject({
    lostVat: 500_000,
    disallowed: 5_500_000,
  });
  const before = await accountBalance(app, '133');
  const cashPaid = await ok(
    half,
    '/purchasing/pay',
    pay(half, e, 5_500_000, { confirmCash: true }),
  );
  expect((await accountBalance(app, '133')) - before).toBe(-500_000);
  const bank = await create(base.admin, 'bank', { name: 'Ngân hàng thử' });
  const account = await create(base.admin, 'bankAccount', {
    bank,
    name: 'Tài khoản đồng',
    currency: 'VND',
    isCompanyAccount: true,
    companyAccount: await accountOf(app, '112'),
  });
  const byBank = await ok(half, '/purchasing/pay', {
    ...pay(half, e, 5_500_000),
    source: account,
    referenceNo: 'UNC-1',
    referenceDate: today,
  });
  expect(byBank.status).toBe('approved');
  expect(await lost(app, half)).toEqual({ vat: 500_000, expense: 5_500_000 });
  expect(
    Number((await rowOf(app, 'purchaseInvoices', e)).outstandingAmount),
  ).toBe(0);
  await balanced(app, base);
  // Cancelling the cash payment takes the loss back.
  await step(half.admin, 'paymentEntry', String(cashPaid.id), 'cancel');
  expect(await lost(app, half)).toEqual({ vat: 0, expense: 0 });
  expect(await accountBalance(app, '133')).toBe(before);
  await balanced(app, base);
});

test('goods partly gone, paid in cash at once or later, and books off', async ({
  app,
  testApp,
}) => {
  const base = await (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));
  const goods = await newItem(base);

  // Ten received with the invoice, five issued, then paid in cash: half of the tax to stock, half to cost.
  const w = await supplier(base);
  const id = await invoice(app, w, goods, 10, 1_000_000, { updateStock: true });
  const issue = await create(
    w.admin,
    'stockEntry',
    { stockEntryType: 'stock-entry-type-issue', postingDate: today },
    {
      lines: {
        items: [
          { values: { itemCode: goods, qty: 5, sWarehouse: w.warehouse } },
        ],
      },
    },
  );
  await approve(w, 'stockEntry', issue);
  const stock = await accountBalance(app, '156');
  const cost = await accountBalance(app, '632');
  const paid = await ok(
    w,
    '/purchasing/pay',
    pay(w, id, 11_000_000, { confirmCash: true }),
  );
  expect(await lost(app, w)).toEqual({ vat: 1_000_000, expense: 11_000_000 });
  expect((await accountBalance(app, '156')) - stock).toBeCloseTo(500_000, 0);
  expect((await accountBalance(app, '632')) - cost).toBeCloseTo(500_000, 0);
  await balanced(app, base);
  const undone = await step(w.admin, 'paymentEntry', String(paid.id), 'cancel');
  expect(undone.body.error).toBeUndefined();
  expect(await accountBalance(app, '156')).toBeCloseTo(stock, 0);
  await balanced(app, base);

  // Paid at once in cash on the invoice: asked first, then recorded.
  const atOnce = await supplier(base);
  const cashAccount = await accountOf(app, '111');
  const service = await create(base.admin, 'item', {
    name: 'Tư vấn',
    uom: base.uom,
    itemGroup: base.itemGroup,
    isStockItem: false,
  });
  for (const off of [false, true]) {
    await books(app, off, base.admin);
    const draft = await draftInvoice(
      app,
      atOnce,
      service,
      1,
      6_000_000,
      {
        isPaid: true,
        ...(off ? {} : { cashBankAccount: cashAccount }),
        paidAmount: 6_600_000,
      },
      10,
      off,
    );
    const asked = await step(atOnce.admin, 'purchaseInvoice', draft, 'submit');
    expect(asked.body.error?.reason).toBe('PURCHASING_PAY_CASH_CONFIRM');
    const patched = await call(
      atOnce.admin,
      `/documents/purchaseInvoice/records/${draft}`,
      send({ values: { cashConfirmed: true } }, 'PATCH'),
    );
    expect(patched.body.error).toBeUndefined();
    await approve(atOnce, 'purchaseInvoice', draft);
  }
  await books(app, false, base.admin);
  expect(await lost(app, atOnce)).toEqual({
    vat: 1_200_000,
    expense: 13_200_000,
  });
  await balanced(app, base);
});
