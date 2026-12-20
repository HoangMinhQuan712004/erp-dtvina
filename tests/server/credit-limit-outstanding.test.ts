// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import {
  checkCreditLimit,
  customerOutstanding,
} from '../../server/accounting/credit-limit.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  connectionOf,
  create,
  type Row,
} from './accounting-fx-world.js';
import { approve, buildWorld, today, type World } from './purchasing-cases.js';

/**
 * Bán hàng dot 0, the example of dot-0-nen.md 8: A owes 40 million in the ledger, has an approved order of 30 million not billed,
 * an order of 20 million billed 50 %, and a delivery note of 10 million made from no order. The figure is 90 million; 15 million more
 * crosses a limit of 100 million. The credit controller passes; with the bypass box only what was delivered and not billed counts.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const million = 1_000_000;

async function customerWith(
  w: World,
  bypass: boolean,
): Promise<string> {
  return create(
    w.admin,
    'customer',
    { name: `Khách ${randomUUID().slice(0, 6)}` },
    {
      lines: {
        creditLimits: [
          {
            values: { creditLimit: 100 * million, bypassCreditLimitCheck: bypass },
          },
        ],
      },
    },
  );
}

async function ledger40(w: World, customer: string): Promise<void> {
  const item = await create(w.admin, 'item', {
    name: `Dịch vụ ${randomUUID().slice(0, 6)}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
    isStockItem: false,
  });
  const invoice = await create(
    w.admin,
    'salesInvoice',
    { customer, postingDate: today, dueDate: today },
    {
      lines: {
        items: [{ values: { itemCode: item, qty: 1, rate: 40 * million } }],
        taxes: [],
      },
    },
  );
  await approve(w, 'salesInvoice', invoice);
}

async function documents(
  app: Parameters<typeof connectionOf>[0],
  customer: string,
): Promise<void> {
  const q = connectionOf(app).query;
  const now = new Date();
  const base = { status: 'approved', customer, createdAt: now, updatedAt: now };
  await q
    .insertInto('salesOrders')
    .values({
      ...base,
      id: randomUUID(),
      baseGrandTotal: 30 * million,
      progressDelivered: 0,
      progressInvoiced: 0,
    })
    .execute();
  await q
    .insertInto('salesOrders')
    .values({
      ...base,
      id: randomUUID(),
      baseGrandTotal: 20 * million,
      progressDelivered: 100,
      progressInvoiced: 50,
    })
    .execute();
  await q
    .insertInto('deliveryNotes')
    .values({
      ...base,
      id: randomUUID(),
      baseGrandTotal: 10 * million,
      progressInvoiced: 0,
      isReturn: false,
    })
    .execute();
  // A closed order and a delivery made from an order count for nothing.
  await q
    .insertInto('salesOrders')
    .values({
      ...base,
      id: randomUUID(),
      status: 'closed',
      baseGrandTotal: 99 * million,
    })
    .execute();
  await q
    .insertInto('deliveryNotes')
    .values({
      ...base,
      id: randomUUID(),
      baseGrandTotal: 99 * million,
      salesOrder: randomUUID(),
    })
    .execute();
}

let built: Promise<World> | undefined;

test('the figure is the ledger, the orders not billed and the deliveries not billed: 90 million, and 15 million more is refused', async ({
  app,
  testApp,
}) => {
  const w = await (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));
  const customer = await customerWith(w, false);
  await ledger40(w, customer);
  await documents(app, customer);
  const connection = connectionOf(app);

  expect(
    await connection.transaction((tx) => customerOutstanding(tx, customer)),
  ).toBe(90 * million);

  // 90 + 15 > 100: refused as 409 SALES_CREDIT_LIMIT_EXCEEDED, naming the figures.
  const refused = await connection
    .transaction((tx) =>
      checkCreditLimit(tx, customer, 15 * million, {
        isCreditController: false,
      }),
    )
    .then(
      () => undefined,
      (error: Row) => error,
    );
  expect(refused).toMatchObject({
    reason: 'SALES_CREDIT_LIMIT_EXCEEDED',
    metadata: { outstanding: 105 * million, limit: 100 * million },
  });

  // 90 + 10 = 100 is not over the limit.
  await connection.transaction((tx) =>
    checkCreditLimit(tx, customer, 10 * million, { isCreditController: false }),
  );
  // The credit controller passes.
  await connection.transaction((tx) =>
    checkCreditLimit(tx, customer, 15 * million, { isCreditController: true }),
  );
  // A document is not counted against itself.
  await connection.transaction(async (tx) => {
    const own = await tx.query
      .selectFrom('deliveryNotes')
      .select(['id'])
      .where('customer', '=', customer)
      .where('baseGrandTotal', '=', 10 * million)
      .executeTakeFirst<Row>();
    expect(
      await customerOutstanding(tx, customer, {
        exclude: { type: 'deliveryNote', id: String(own?.id) },
      }),
    ).toBe(80 * million);
  });
});

test('with the bypass box only what was delivered and not billed counts from the orders', async ({
  app,
  testApp,
}) => {
  const w = await (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));
  const customer = await customerWith(w, true);
  await ledger40(w, customer);
  await documents(app, customer);
  // 40 ledger + 10 delivered ahead of billing on the second order + 10 delivery note = 60.
  expect(
    await connectionOf(app).transaction((tx) =>
      customerOutstanding(tx, customer),
    ),
  ).toBe(60 * million);
});

test('a customer with no limit is never refused', async ({ app, testApp }) => {
  const w = await (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));
  const customer = await create(w.admin, 'customer', {
    name: `Khách ${randomUUID().slice(0, 6)}`,
  });
  await connectionOf(app).transaction((tx) =>
    checkCreditLimit(tx, customer, 10_000 * million, {
      isCreditController: false,
    }),
  );
});
