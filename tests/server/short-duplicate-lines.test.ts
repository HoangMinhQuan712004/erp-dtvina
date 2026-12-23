// @vitest-environment node
import { randomUUID } from 'node:crypto';

import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  create,
  send as plainSend,
  type Row,
  type Session,
} from './accounting-fx-world.js';
import { today } from './purchasing-cases.js';

/**
 * The short edition has no "one item on several lines" box, so it is always allowed there (chủ dự án 2026-12-23): a
 * purchase order and a sales order both keep the two lines.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    features: {
      disabled: ['accounting', 'foreignCurrency', 'fullEntry'],
      accountingRegime: 'TT99',
    },
  },
});

const send = (body: unknown) => ({
  ...plainSend(body),
  headers: {
    ...plainSend(body).headers,
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
});
const name = (word: string) => `${word} ${randomUUID().slice(0, 8)}`;
const store = 'default-warehouse-kho-chung';

async function world(admin: Session) {
  const setup = await call(
    admin,
    '/erp/setup',
    send({
      companyName: 'Xưởng khuôn Minh Phát',
      taxId: '0318245967',
      fiscalYearStart: `${today.slice(0, 4)}-01-01`,
      valuationMethod: 'FIFO',
      vatMethod: 'deduction',
    }),
  );
  expect([setup.status, setup.body.error]).toEqual([200, undefined]);
  const uom = await create(admin, 'uom', { name: name('Cái') });
  const itemGroup = await create(admin, 'itemGroup', { name: name('Nhóm') });
  const good = (word: string) =>
    create(admin, 'item', { name: name(word), uom, itemGroup });
  const template = await create(
    admin,
    'purchaseTaxesAndChargesTemplate',
    { name: name('VAT 10') },
    {
      lines: {
        taxes: [
          {
            values: {
              chargeType: 'onNetTotal',
              rate: 10,
              category: 'total',
              addDeductTax: 'add',
            },
          },
        ],
      },
    },
  );
  return {
    steel: await good('Thép'),
    paint: await good('Sơn'),
    supplier: await create(admin, 'supplier', {
      name: name('Thép Bắc'),
      taxId: '0312-345 678',
    }),
    template,
  };
}

test('the same item stands on two lines of a purchase order and of a sales order', async ({
  app: _app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const w = await world(admin);
  const twice = {
    items: [
      { values: { itemCode: w.steel, qty: 1, rate: 1000 } },
      { values: { itemCode: w.steel, qty: 2, rate: 1000 } },
    ],
  };
  const bought = await call(
    admin,
    '/documents/purchaseOrder/records',
    send({
      values: {
        supplier: w.supplier,
        transactionDate: today,
        scheduleDate: today,
        setWarehouse: store,
      },
      lines: twice,
    }),
  );
  expect([bought.status, bought.body.error]).toEqual([201, undefined]);
  const customer = await create(admin, 'customer', { name: name('Khách') });
  const sold = await call(
    admin,
    '/documents/salesOrder/records',
    send({
      values: {
        customer,
        transactionDate: today,
        deliveryDate: today,
        setWarehouse: store,
      },
      lines: twice,
    }),
  );
  expect([sold.status, sold.body.error]).toEqual([201, undefined]);
});
