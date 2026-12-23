// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import { signIn } from '@nocobase/app-plugin-authentication/testing';
import { databaseManagerToken } from '@nocobase/db';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  anonymous,
  call,
  create,
  send,
  type Row,
} from './accounting-fx-world.js';
import { approve, buildWorld, today } from './purchasing-cases.js';

/** The money of the progress strip of the order view: what was billed, what is left, and who may read it. */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('the figures of an order follow its invoices and are closed to outsiders', async ({
  app,
  testApp,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const item = await create(w.admin, 'item', {
    name: 'Phí lắp đặt',
    uom: w.uom,
    itemGroup: w.itemGroup,
    isStockItem: false,
  });
  const customer = await create(w.admin, 'customer', { name: 'Khách đơn' });
  const order = await create(
    w.admin,
    'salesOrder',
    { customer, transactionDate: today, deliveryDate: today },
    { lines: { items: [{ values: { itemCode: item, qty: 4, rate: 1000 } }] } },
  );
  await approve(w, 'salesOrder', order);
  const path = `/sales/orders/${order}/viewFigures`;

  const before = await call(w.admin, path);
  expect(before.status).toBe(200);
  expect(before.body.data).toEqual({
    invoices: 0,
    billed: 0,
    unbilled: 4000,
    collected: 0,
    due: 0,
  });

  const lines = await app.container
    .resolve(databaseManagerToken)
    .connection()
    .query.selectFrom('salesOrderItems')
    .select(['id'])
    .where('documentId', '=', order)
    .execute<{ id: string }>();
  const invoice = await create(
    w.admin,
    'salesInvoice',
    { customer, postingDate: today },
    {
      lines: {
        items: [
          {
            values: {
              itemCode: item,
              qty: 1,
              rate: 1000,
            },
          },
        ],
      },
    },
  );
  // The links "Lập hoá đơn" writes: they are not fields of the form.
  await app.container
    .resolve(databaseManagerToken)
    .connection()
    .query.updateTable('salesInvoiceItems')
    .set({ salesOrder: order, soDetail: lines[0]!.id })
    .where('documentId', '=', invoice)
    .execute();
  await approve(w, 'salesInvoice', invoice);
  const after = (await call(w.admin, path)).body.data as unknown as Row;
  expect(after).toMatchObject({
    invoices: 1,
    billed: 1000,
    unbilled: 3000,
    collected: 0,
    due: 1000,
  });

  expect((await anonymous(testApp, path)).status).toBe(401);
  const waiting = `/sales/customers/${customer}/waitingGoods`;
  expect((await call(w.admin, waiting)).body.data).toMatchObject({
    total: 1,
    orders: 1,
    rows: [{ order, left: 4, value: 4000 }],
  });
  expect((await anonymous(testApp, waiting)).status).toBe(401);
  const tag = randomUUID().replaceAll('-', '').slice(0, 8);
  const password = 'Member-test-123!';
  const made = await call(
    w.admin,
    '/users',
    send({
      name: `u${tag}`,
      username: `u${tag}`,
      email: `u${tag}@example.test`,
      password,
    }),
  );
  expect(made.status).toBe(201);
  const member = await signIn(testApp, { username: `u${tag}`, password });
  expect([403, 404]).toContain((await call(member, path)).status);
  expect([403, 404]).toContain((await call(member, waiting)).status);
});
