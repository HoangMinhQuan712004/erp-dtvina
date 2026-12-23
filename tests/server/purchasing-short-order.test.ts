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
  anonymous,
  call,
  create,
  rowOf,
  send as plainSend,
  type Row,
  type Session,
} from './accounting-fx-world.js';
import { today } from './purchasing-cases.js';

/**
 * The short purchase order and supplier forms of a project with `fullEntry` and Kế toán off (chủ dự án 2026-12-22): the tax of
 * the whole order can be set, what the form shows is what the server stores, and a tax code another supplier has is said.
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
      address: '12 Nguyễn Văn Linh, TP. Hồ Chí Minh',
      fiscalYearStart: `${today.slice(0, 4)}-01-01`,
      industries: ['manufacturing'],
      primaryIndustry: null,
      employeesBand: 'over10',
      revenueBand: null,
      capitalOver3: null,
      selfBooked: false,
      incomeTaxBasis: null,
      regime: null,
      valuationMethod: 'FIFO',
      valuationPeriodKind: null,
      vatMethod: 'deduction',
      enable: ['purchasing', 'purchaseOrdering', 'stock'],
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

async function order(admin: Session, body: Row) {
  const made = await call(
    admin,
    '/documents/purchaseOrder/records',
    send(body),
  );
  expect([made.status, made.body.error]).toEqual([201, undefined]);
  return made.body.data!.id;
}

test('the tax of the whole order is saved with Kế toán off, and the totals are the form’s', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const w = await world(admin);
  const head = {
    supplier: w.supplier,
    transactionDate: today,
    scheduleDate: today,
    setWarehouse: store,
  };
  const lines = {
    items: [
      { values: { itemCode: w.steel, qty: 5, rate: 20_000 } },
      {
        values: {
          itemCode: w.paint,
          qty: 2,
          // What the short form sends for a discounted line: the price before it, and no net price.
          priceListRate: 100_000,
          discountPercentage: 10,
          scheduleDate: today,
          warehouse: store,
          description: 'sơn đỏ',
        },
      },
    ],
  };
  const id = await order(admin, {
    values: { ...head, taxesAndCharges: w.template },
    lines,
  });
  const saved = await rowOf(app, 'purchaseOrders', id);
  // 100.000 + 180.000, and 10% on it.
  expect([
    saved.taxesAndCharges,
    Number(saved.netTotal),
    Number(saved.grandTotal),
  ]).toEqual([w.template, 280_000, 308_000]);
  const answer = await call(
    admin,
    `/purchasing/orderTaxRows?template=${w.template}`,
  );
  expect(answer.status).toBe(200);
  const rows = (answer.body.data as unknown as { taxes: Row[] }).taxes;
  expect(rows.map((row) => [row.chargeType, Number(row.rate)])).toEqual([
    ['onNetTotal', 10],
  ]);
  expect(JSON.stringify(rows)).not.toMatch(/costCenter/);

  // Without a tax for the order nothing is chosen for the person: the tax is 0.
  const bare = await rowOf(
    app,
    'purchaseOrders',
    await order(admin, { values: head, lines }),
  );
  expect([bare.taxesAndCharges ?? null, Number(bare.grandTotal)]).toEqual([
    null,
    280_000,
  ]);
});

test('the reminder finds the same tax code written otherwise, only for who may see suppliers', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const w = await world(admin);
  const path = '/purchasing/supplierTaxMatches?taxId=0312345678';
  const found = await call(admin, path);
  expect(found.status).toBe(200);
  const items = found.body.data as unknown as { id: string; name: string }[];
  // Each test of this file makes its own supplier with the same code.
  expect(items.map((item) => item.id)).toContain(w.supplier);
  const own = await call(admin, `${path}&exclude=${w.supplier}`);
  expect(
    (own.body.data as unknown as { id: string }[]).map((item) => item.id),
  ).not.toContain(w.supplier);
  const none = await call(
    admin,
    '/purchasing/supplierTaxMatches?taxId=999999999',
  );
  expect(none.body.data).toEqual([]);

  expect((await anonymous(testApp, path)).status).toBe(401);
  expect((await anonymous(testApp, '/purchasing/orderTaxRows')).status).toBe(
    401,
  );
  const username = `s${randomUUID().replaceAll('-', '').slice(0, 8)}`;
  const password = 'Member-test-123!';
  const made = await call(
    admin,
    '/users',
    send({
      name: username,
      username,
      email: `${username}@example.test`,
      password,
    }),
  );
  expect(made.status).toBe(201);
  const stranger = await signIn(testApp, { username, password });
  expect((await call(stranger, path)).status).toBe(403);
  expect((await call(stranger, '/purchasing/orderTaxRows')).status).toBe(403);
});

test('a line’s own item tax replaces the order’s rate, and alone it brings its own tax row', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const w = await world(admin);
  const own = await create(
    admin,
    'itemTaxTemplate',
    { name: name('VAT 5') },
    { lines: { taxes: [{ values: { taxRate: 5 } }] } },
  );
  const total = async (taxesAndCharges?: string): Promise<number> => {
    const id = await order(admin, {
      values: {
        supplier: w.supplier,
        transactionDate: today,
        scheduleDate: today,
        setWarehouse: store,
        ...(taxesAndCharges ? { taxesAndCharges } : {}),
      },
      lines: {
        items: [
          {
            values: {
              itemCode: w.steel,
              qty: 1,
              rate: 100_000,
              itemTaxTemplate: own,
            },
          },
        ],
      },
    });
    return Number((await rowOf(app, 'purchaseOrders', id)).grandTotal);
  };
  // With no tax for the order the line's own tax brings its row, as ERPNext adds it (accounts/services/taxes.py).
  expect([await total(w.template), await total()]).toEqual([105_000, 105_000]);
});
