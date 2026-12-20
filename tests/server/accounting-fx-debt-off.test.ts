// @vitest-environment node
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  TODAY,
  call,
  connectionOf,
  create,
  send,
  step,
} from './accounting-fx-world.js';
import { foreignCurrencyOn } from './foreign-currency-on.js';

/** Kế toán off: a dollar debt paid at another rate. The difference journal is the machine's, not the approver's. */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    features: {
      disabled: ['accounting', 'itemGroup'],
      accountingRegime: 'TT99',
    },
  },
});

test('a payment with an exchange difference is approved with Kế toán off', async ({
  app,
  testApp,
}) => {
  await foreignCurrencyOn(app);
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  expect(
    (
      await call(
        admin,
        '/erp/setup',
        send({ companyName: 'Công ty đô', taxId: '0101234567' }),
      )
    ).status,
  ).toBe(200);
  const db = connectionOf(app);
  await db.query
    .updateTable('currencies')
    .set({ active: true })
    .where('name', '=', 'USD')
    .execute();
  await db.query
    .updateTable('accounts')
    .set({ accountCurrency: 'USD' })
    .where('accountNumber', '=', '331')
    .execute();
  const uom = await create(admin, 'uom', { name: 'Cái đô' });
  const item = await create(admin, 'item', {
    name: 'Dịch vụ đô',
    uom,
    isStockItem: false,
  });
  const supplier = await create(admin, 'supplier', { name: 'NCC đô' });
  const made = await call(
    admin,
    '/documents/purchaseInvoice/records',
    send({
      values: {
        postingDate: TODAY,
        supplier,
        currency: 'USD',
        conversionRate: 25_000,
      },
      lines: { items: [{ values: { itemCode: item, qty: 1, rate: 1000 } }] },
    }),
  );
  expect([made.status, made.body.error]).toEqual([201, undefined]);
  const invoice = made.body.data!.id;
  const submitted = await step(admin, 'purchaseInvoice', invoice, 'submit');
  expect([submitted.status, submitted.body.error]).toEqual([200, undefined]);
  const paid = await call(
    admin,
    '/documents/paymentEntry/records',
    send({
      values: {
        paymentType: 'pay',
        postingDate: TODAY,
        partyType: 'supplier',
        party: supplier,
        paidAmount: 26_000_000,
        targetExchangeRate: 26_000,
        chequeNo: 'UNC1',
        chequeDate: TODAY,
      },
      lines: {
        references: [
          {
            values: {
              referenceDoctype: 'purchaseInvoice',
              referenceName: invoice,
              allocatedAmount: 1000,
            },
          },
        ],
      },
    }),
  );
  expect([paid.status, paid.body.error]).toEqual([201, undefined]);
  const approved = await step(
    admin,
    'paymentEntry',
    paid.body.data!.id,
    'submit',
  );
  expect([approved.status, approved.body.error]).toEqual([200, undefined]);
});
