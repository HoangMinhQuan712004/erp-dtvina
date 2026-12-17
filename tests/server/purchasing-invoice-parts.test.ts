// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { createAppTest } from '@nocobase/app-testing/server';
import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { postingServiceToken } from '../../server/accounting/posting.js';
import { documentRegistryToken } from '../../server/documents/registry.js';
import { lastMonthEnd, runTransit } from '../../server/purchasing/transit.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  rowOf,
  send,
  step,
  type Session,
} from './accounting-fx-world.js';
import {
  accountBalance,
  approve,
  books,
  buildWorld,
  entries,
  makeOrder,
  newItem,
  orderLines,
  receiptLines,
  stockValue,
  strangerOf,
  today,
  type World,
} from './purchasing-cases.js';

/**
 * The worked examples of docs/design/mua-hang-fields/dot-2-hoa-don-va-tra-tien.md, section 6: an invoice after its
 * receipt, before it, with goods short, and receiving with the invoice.
 */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

let built: Promise<World> | undefined;
const world = (
  app: Parameters<typeof buildWorld>[0],
  testApp: Parameters<typeof buildWorld>[1],
) => (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));

async function receive(
  app: Application,
  w: World,
  item: string,
  qty: number,
  rate: number,
  day: string = today,
) {
  const made = await call(
    w.admin,
    '/documents/purchaseReceipt/records',
    send({
      values: {
        supplier: w.supplier,
        postingDate: day,
        setPostingTime: day !== today,
        ...(day !== today ? { postingTime: '08:00:00' } : {}),
        setWarehouse: w.warehouse,
      },
      lines: {
        items: [
          {
            values: { itemCode: item, qty, rate, warehouse: w.warehouse },
          },
        ],
      },
    }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const id = made.body.data!.id;
  await approve(w, 'purchaseReceipt', id);
  const [line] = await receiptLines(app, id);
  return { id, line: String(line.id) };
}

async function vat(app: Application) {
  const knex = await connectionOf(app).client<Knex>();
  const row = await knex('accounts')
    .where({ account_number: '1331' })
    .first('id');
  return String(row.id);
}

async function sendInvoice(
  app: Application,
  w: World,
  items: Record<string, unknown>[],
  values: Record<string, unknown> = {},
) {
  const account = await vat(app);
  return call(
    w.admin,
    '/documents/purchaseInvoice/records',
    send({
      values: { supplier: w.supplier, postingDate: today, ...values },
      lines: {
        items: items.map((row) => ({ values: row })),
        taxes: [
          {
            values: {
              chargeType: 'onNetTotal',
              accountHead: account,
              rate: 10,
              description: 'VAT 10%',
            },
          },
        ],
      },
    }),
  );
}

async function invoice(
  app: Application,
  w: World,
  items: Record<string, unknown>[],
  values: Record<string, unknown> = {},
) {
  const made = await sendInvoice(app, w, items, values);
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const id = made.body.data!.id;
  await approve(w, 'purchaseInvoice', id);
  return id;
}

/** The payment ledger's balance of what is owed for each voucher. */
async function owed(app: Application, ...vouchers: string[]) {
  const knex = await connectionOf(app).client<Knex>();
  const rows = await knex('payment_ledger_entries')
    .whereIn('against_voucher_no', vouchers)
    .where({ delinked: false })
    .select('against_voucher_no', 'amount');
  return vouchers.map((id) =>
    rows
      .filter((row) => String(row.against_voucher_no) === id)
      .reduce((sum, row) => sum + Number(row.amount), 0),
  );
}

const balances = async (app: Application) => ({
  payable: -(await accountBalance(app, '331')),
  vat: await accountBalance(app, '133'),
  goods: await accountBalance(app, '156'),
  transit: await accountBalance(app, '151'),
  cost: await accountBalance(app, '632'),
  unknown: await accountBalance(app, '1381'),
});
const since = async (
  app: Application,
  before: Awaited<ReturnType<typeof balances>>,
) => {
  const now = await balances(app);
  return Object.fromEntries(
    Object.entries(now).map(([name, value]) => [
      name,
      value - before[name as keyof typeof before],
    ]),
  );
};

/** A receipt of `qty` of what an invoice still waits for, dated `day`. */
async function arrive(
  app: Application,
  w: World,
  bill: string,
  item: string,
  qty: number,
  day: string = today,
) {
  const knex = await connectionOf(app).client<Knex>();
  const line = await knex('purchase_invoice_items')
    .where({ document_id: bill })
    .first('id');
  const made = await call(
    w.admin,
    '/documents/purchaseReceipt/records',
    send({
      values: {
        supplier: w.supplier,
        postingDate: day,
        setPostingTime: day !== today,
        ...(day !== today ? { postingTime: '08:00:00' } : {}),
        setWarehouse: w.warehouse,
      },
      lines: {
        items: [
          {
            values: {
              itemCode: item,
              qty,
              warehouse: w.warehouse,
              purchaseInvoiceItem: String(line.id),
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
  const id = made.body.data!.id;
  await approve(w, 'purchaseReceipt', id);
  return id;
}

// 1,2 x 834 = 1.001 (1.000,8 rounded), tax 100, received 0,4 at a time: neither divides by three.
const THIRDS = { qty: 1.2, rate: 834 };
const WHOLE = { payable: 1101, vat: 100, goods: 1001, transit: 0 };

test('three arrivals of an amount that does not divide add up to the invoice', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const before = await balances(app);
  const bill = await invoice(app, w, [{ itemCode: item, ...THIRDS }], {
    updateStock: false,
  });
  for (let at = 0; at < 3; at += 1) await arrive(app, w, bill, item, 0.4);
  expect(await owed(app, bill)).toEqual([1101]);
  expect(await since(app, before)).toMatchObject(WHOLE);
});

test('the same from 151, one of them cancelled and entered again', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const before = await balances(app);
  const bill = await invoice(app, w, [{ itemCode: item, ...THIRDS }], {
    updateStock: false,
    postingDate: lastMonthEnd(),
    setPostingTime: true,
  });
  expect(await since(app, before)).toMatchObject({
    payable: 1101,
    vat: 100,
    transit: 1001,
  });
  const first = await arrive(app, w, bill, item, 0.4);
  await arrive(app, w, bill, item, 0.4);
  expect((await step(w.admin, 'purchaseReceipt', first, 'cancel')).status).toBe(
    200,
  );
  await arrive(app, w, bill, item, 0.4);
  await arrive(app, w, bill, item, 0.4);
  expect(await since(app, before)).toMatchObject(WHOLE);
});

test('a part entered late inside the month, then the rest, cancelled and entered late too', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const before = await balances(app);
  const day = lastMonthEnd();
  const bill = await invoice(app, w, [{ itemCode: item, ...THIRDS }], {
    updateStock: false,
    postingDate: day,
    setPostingTime: true,
  });
  const rest = await arrive(app, w, bill, item, 0.4);
  await arrive(app, w, bill, item, 0.4, day);
  expect(await since(app, before)).toMatchObject({ payable: 1101, vat: 100 });
  // What arrived after the month end is on its way again; entered late, the month takes it back with its own tax only.
  expect((await step(w.admin, 'purchaseReceipt', rest, 'cancel')).status).toBe(
    200,
  );
  expect(await since(app, before)).toMatchObject({ payable: 1101, vat: 100 });
  await arrive(app, w, bill, item, 0.4, day);
  await arrive(app, w, bill, item, 0.4, day);
  expect(await since(app, before)).toMatchObject(WHOLE);
  expect(await owed(app, bill)).toEqual([1101]);
});

test('goods received into stock are not spread over months', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const knex = await connectionOf(app).client<Knex>();
  const holding = await knex('accounts')
    .where({ account_number: '242' })
    .first('id');
  const spread = {
    itemCode: item,
    qty: 1,
    rate: 1200,
    enableDeferredExpense: true,
    deferredExpenseAccount: String(holding.id),
    serviceStartDate: today,
    serviceEndDate: today,
  };
  const before = await balances(app);
  const held = await accountBalance(app, '242');
  await invoice(app, w, [spread], { updateStock: false });
  expect((await accountBalance(app, '242')) - held).toBe(1200);
  expect(await since(app, before)).toMatchObject({ payable: 1320, goods: 0 });

  const stocked = await sendInvoice(
    app,
    w,
    [{ ...spread, warehouse: w.warehouse }],
    { updateStock: true },
  );
  expect(stocked.status).toBe(201);
  const refused = await step(
    w.admin,
    'purchaseInvoice',
    stocked.body.data!.id,
    'submit',
  );
  expect(refused.body.error?.reason).toBe('PURCHASING_PI_DEFERRED_GOODS');
});
