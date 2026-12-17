// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  rowOf,
  send,
  type Row,
} from './accounting-fx-world.js';
import { approve, buildWorld, today } from './purchasing-cases.js';

/** What the purchase invoice screen asks the server for. */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const post = (body: unknown) => {
  const made = send(body);
  return {
    ...made,
    headers: {
      ...made.headers,
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
  };
};

test('new orders are sources; paid at once from cash; paying settles the request', async ({
  app,
  testApp,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const knex = await connectionOf(app).client<Knex>();
  const service = await create(w.admin, 'item', {
    name: 'Dịch vụ lắp đặt',
    uom: w.uom,
    itemGroup: w.itemGroup,
    isStockItem: false,
  });
  const lines = (values: Row) => ({
    lines: { items: [{ values }] },
  });

  // An order nothing was invoiced of yet holds no percentage, and is still offered.
  const order = await create(
    w.admin,
    'purchaseOrder',
    { supplier: w.supplier, transactionDate: today, scheduleDate: today },
    lines({ itemCode: service, qty: 1, rate: 1_000_000 }),
  );
  await approve(w, 'purchaseOrder', order);
  await knex('purchase_orders')
    .where({ id: order })
    .update({ progress_invoiced: null });
  const sources = await call(
    w.admin,
    `/purchasing/invoices/sources?supplier=${w.supplier}`,
  );
  expect(sources.status).toBe(200);
  expect(JSON.stringify(sources.body.data)).toContain(order);

  const paySources = await call(w.admin, '/purchasing/invoices/paymentSources');
  expect(paySources.status).toBe(200);
  expect(
    (paySources.body.data as unknown as { id: string }[]).map((one) => one.id),
  ).toContain('cash');

  const head = {
    supplier: w.supplier,
    postingDate: today,
    billDate: today,
    dueDate: today,
  };
  const paid = await create(
    w.admin,
    'purchaseInvoice',
    {
      ...head,
      billNo: 'HD-1',
      isPaid: true,
      paymentSource: 'cash',
      paidAmount: 500_000,
    },
    lines({ itemCode: service, qty: 1, rate: 500_000 }),
  );
  await approve(w, 'purchaseInvoice', paid);
  expect(
    Number((await rowOf(app, 'purchaseInvoices', paid)).outstandingAmount),
  ).toBe(0);

  const owed = await create(
    w.admin,
    'purchaseInvoice',
    { ...head, billNo: 'HD-2' },
    lines({ itemCode: service, qty: 1, rate: 800_000 }),
  );
  await approve(w, 'purchaseInvoice', owed);
  const made = await call(
    w.admin,
    '/purchasing/paymentRequests/fromInvoice',
    post({ referenceName: owed }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const request = String((made.body.data as unknown as Row).id);
  await approve(w, 'paymentRequest', request);

  const payment = await call(
    w.admin,
    '/purchasing/pay',
    post({
      supplier: w.supplier,
      source: 'cash',
      date: today,
      amount: 800_000,
      allocations: [{ type: 'purchaseInvoice', id: owed, amount: 800_000 }],
    }),
  );
  expect({ status: payment.status, error: payment.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const after = await rowOf(app, 'paymentRequests', request);
  expect(Number(after.outstandingAmount)).toBe(0);
  expect(after.paymentRequestStatus).toBe('paid');
});
