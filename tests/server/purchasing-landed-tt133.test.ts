// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  send,
  step,
} from './accounting-fx-world.js';
import {
  approve,
  buildWorld,
  entries,
  makeOrder,
  makeReceipt,
  newItem,
  periodic,
  stockRows,
  today,
} from './purchasing-cases.js';
import { owed, pay, received, supplierOf } from './purchasing-returns-cases.js';

/** A buying cost under TT133, counted perpetually (156) and at the period end (611), dot-4 2.7; and paying it. */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

let built: ReturnType<typeof buildWorld> | undefined;
const world = (...args: Parameters<typeof buildWorld>) =>
  (built ??= buildWorld(...args));

test('into 156, and into 611 when counted at the period end', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp, 'vn_tt133_2016');
  for (const [counted, account] of [
    [false, '156'],
    [true, '611'],
  ] as const) {
    await periodic(app, counted);
    try {
      const item = await newItem(w);
      const order = await makeOrder(w, [
        { itemCode: item, qty: 10, rate: 1000 },
      ]);
      await approve(w, 'purchaseOrder', order);
      const receipt = await makeReceipt(app, w, order, [{ qty: 10 }]);
      await approve(w, 'purchaseReceipt', receipt);
      const made = await call(
        w.admin,
        '/documents/landedCostVoucher/records',
        send({
          values: { postingDate: today },
          lines: {
            receipts: [
              {
                values: { receiptType: 'purchaseReceipt', receiptId: receipt },
              },
            ],
            charges: [
              {
                values: {
                  chargeType: 'transport',
                  sourceKind: 'manual',
                  supplier: w.supplier,
                  amount: 500,
                },
              },
            ],
          },
        }),
      );
      expect(made.body.error).toBeUndefined();
      const id = made.body.data!.id;
      await approve(w, 'landedCostVoucher', id);
      expect(await entries(app, id)).toEqual(
        [`${account} D 500`, '331 C 500'].sort(),
      );
      expect(await stockRows(app, id)).toEqual(['0 x 0']);
      const cancelled = await step(w.admin, 'landedCostVoucher', id, 'cancel');
      expect(cancelled.body.error).toBeUndefined();
      expect(await entries(app, id)).toEqual([]);
    } finally {
      await periodic(app, false);
    }
  }
});

test('a cost still owed is paid from 111 against 331', async ({
  app,
  testApp,
}) => {
  const w = await supplierOf(await world(app, testApp, 'vn_tt133_2016'));
  const goods = await received(app, w, 10, 1000);
  const made = await call(
    w.admin,
    '/documents/landedCostVoucher/records',
    send({
      values: { postingDate: today },
      lines: {
        receipts: [
          {
            values: {
              receiptType: 'purchaseReceipt',
              receiptId: goods.receipt,
            },
          },
        ],
        charges: [
          {
            values: {
              chargeType: 'transport',
              sourceKind: 'manual',
              supplier: w.supplier,
              amount: 800,
            },
          },
        ],
      },
    }),
  );
  expect(made.body.error).toBeUndefined();
  const id = made.body.data!.id;
  await approve(w, 'landedCostVoucher', id);
  // TT133's cash account may not go below zero: the owner puts money in the till first.
  const knex = await connectionOf(app).client<Knex>();
  const account = async (number: string) =>
    String(
      (await knex('accounts').where({ account_number: number }).first('id')).id,
    );
  const funded = await create(
    w.admin,
    'journalEntry',
    { voucherType: 'cashEntry', postingDate: today },
    {
      lines: {
        accounts: [
          {
            values: {
              account: await account('1111'),
              debitInAccountCurrency: 800,
            },
          },
          {
            values: {
              account: await account('4111'),
              creditInAccountCurrency: 800,
            },
          },
        ],
      },
    },
  );
  await approve(w, 'journalEntry', funded);

  const paid = await pay(w, {
    amount: 800,
    allocations: [{ type: 'landedCostVoucher', id, amount: 800 }],
  });
  expect(paid.body.error).toBeUndefined();
  expect(await owed(app, id)).toBe(0);
  const payment = await knex('payment_entries')
    .where({ party: w.supplier })
    .first('id');
  expect(await entries(app, String(payment.id))).toEqual(
    ['1111 C 800', '331 D 800'].sort(),
  );
});
