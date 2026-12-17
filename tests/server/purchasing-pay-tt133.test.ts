// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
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
  buildWorld,
  entries,
  newItem,
  stockValue,
  today,
} from './purchasing-cases.js';

/** Paying on the TT133 chart: a discount, then cash from 5 million on goods in stock, and both cancelled. */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('TT133: discount, cash loss on goods, cancel', async ({
  app,
  testApp,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt133_2016');
  const goods = await newItem(w);
  const found = await connectionOf(app)
    .query.selectFrom('accounts')
    .select(['id'])
    .where('accountNumber', '=', '1331')
    .where('isGroup', '=', false)
    .executeTakeFirst<{ id: string }>();
  const account = String(found?.id);
  const bill = await create(
    w.admin,
    'purchaseInvoice',
    {
      supplier: w.supplier,
      postingDate: today,
      billDate: today,
      billNo: 'A',
      dueDate: today,
      updateStock: true,
    },
    {
      lines: {
        items: [
          {
            values: {
              itemCode: goods,
              qty: 10,
              rate: 1_000_000,
              warehouse: w.warehouse,
            },
          },
        ],
        taxes: [
          {
            values: {
              chargeType: 'onNetTotal',
              accountHead: account,
              rate: 10,
              description: 'VAT',
            },
          },
        ],
      },
    },
  );
  await approve(w, 'purchaseInvoice', bill);
  // The till of TT133 may not go below zero: put money in it first.
  const accountOf = async (number: string) =>
    String(
      (
        await connectionOf(app)
          .query.selectFrom('accounts')
          .select(['id'])
          .where('accountNumber', '=', number)
          .where('isGroup', '=', false)
          .executeTakeFirst<{ id: string }>()
      )?.id,
    );
  const capital = await create(
    w.admin,
    'journalEntry',
    { voucherType: 'journalEntry', postingDate: today },
    {
      lines: {
        accounts: [
          {
            values: {
              account: await accountOf('1111'),
              debitInAccountCurrency: 20_000_000,
            },
          },
          {
            values: {
              account: await accountOf('4111'),
              creditInAccountCurrency: 20_000_000,
            },
          },
        ],
      },
    },
  );
  await approve(w, 'journalEntry', capital);
  const before = {
    vat: await accountBalance(app, '133'),
    goods: await accountBalance(app, '156'),
    payable: await accountBalance(app, '331'),
  };
  const made = send({
    supplier: w.supplier,
    source: 'cash',
    date: today,
    amount: 10_890_000,
    discount: 110_000,
    confirmCash: true,
    allocations: [{ type: 'purchaseInvoice', id: bill, amount: 11_000_000 }],
  });
  const paid = await call(w.admin, '/purchasing/pay', {
    ...made,
    headers: {
      ...made.headers,
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
  });
  expect(paid.body.error).toBeUndefined();
  const id = String((paid.body.data as unknown as Row).id);
  expect(await entries(app, id)).toEqual([
    '1111 C 10890000',
    '331 D 11000000',
    '515 C 110000',
  ]);
  // The discount is not money: 99% of the 1 000 000 of VAT is lost.
  expect((await accountBalance(app, '133')) - before.vat).toBe(-990_000);
  expect((await accountBalance(app, '156')) - before.goods).toBe(990_000);
  expect(await stockValue(app)).toBe(await accountBalance(app, '156'));
  expect((await accountBalance(app, '331')) - before.payable).toBe(11_000_000);

  expect(
    (await step(w.admin, 'paymentEntry', id, 'cancel')).body.error,
  ).toBeUndefined();
  expect(await accountBalance(app, '133')).toBe(before.vat);
  expect(await accountBalance(app, '156')).toBe(before.goods);
  expect(await accountBalance(app, '331')).toBe(before.payable);
  expect(await stockValue(app)).toBe(before.goods);
});
