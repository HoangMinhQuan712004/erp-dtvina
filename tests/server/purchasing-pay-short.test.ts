// @vitest-environment node
// What the new form of "Trả tiền" reads before a supplier is chosen: where money can come from, and who is owed.
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  anonymous,
  call,
  create,
  send,
  type Row,
} from './accounting-fx-world.js';
import {
  approve,
  books,
  buildWorld,
  strangerOf,
  today,
} from './purchasing-cases.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('the sources of a payment and the suppliers owed, before one is chosen', async ({
  app,
  testApp,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  await books(app, true, w.admin);
  const service = await create(w.admin, 'item', {
    name: 'Cước vận chuyển',
    uom: w.uom,
    itemGroup: w.itemGroup,
    isStockItem: false,
  });
  // One supplier owed on an invoice, one only paid ahead: nothing is owed to the second.
  const ahead = await create(w.admin, 'supplier', {
    name: `Trả trước ${randomUUID().slice(0, 6)}`,
  });
  const invoice = await create(
    w.admin,
    'purchaseInvoice',
    { supplier: w.supplier, postingDate: today, dueDate: today },
    {
      lines: {
        items: [{ values: { itemCode: service, qty: '1', rate: '700000' } }],
      },
    },
  );
  await approve(w, 'purchaseInvoice', invoice);
  const request = send({
    supplier: ahead,
    source: 'cash',
    date: today,
    amount: 100_000,
    allocations: [],
  });
  const paid = await call(w.admin, '/purchasing/pay', {
    ...request,
    headers: {
      ...request.headers,
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
  });
  expect(paid.status).toBe(200);

  // A validated payment says what each invoice still owed before it.
  const part = send({
    supplier: w.supplier,
    source: 'cash',
    date: today,
    amount: 200_000,
    allocations: [{ type: 'purchaseInvoice', id: invoice, amount: 200_000 }],
  });
  const partly = await call(w.admin, '/purchasing/pay', {
    ...part,
    headers: {
      ...part.headers,
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
  });
  expect(partly.status).toBe(200);
  const detail = await call(
    w.admin,
    `/purchasing/payments/${String((partly.body.data as unknown as Row).id)}`,
  );
  expect(
    (detail.body.data as unknown as { invoices: Row[] }).invoices,
  ).toMatchObject([{ id: invoice, amount: 200_000, before: 700_000 }]);

  const sources = await call(w.admin, '/purchasing/pay/sources');
  expect(sources.status).toBe(200);
  expect((sources.body.data as unknown as Row[])[0]).toMatchObject({
    id: 'cash',
  });

  const rowsOf = async (query: string): Promise<string[]> => {
    const reply = await call(w.admin, `/purchasing/payables?${query}`);
    expect(reply.status).toBe(200);
    return (reply.body.data as unknown as { rows: Row[] }).rows.map((row) =>
      String(row.supplier),
    );
  };
  expect(await rowsOf('view=supplier')).toContain(ahead);
  const owing = await rowsOf('view=supplier&owing=true');
  expect(owing).toContain(w.supplier);
  expect(owing).not.toContain(ahead);

  const stranger = await strangerOf(testApp, w);
  expect((await call(stranger, '/purchasing/pay/sources')).status).toBe(403);
  expect((await call(stranger, '/purchasing/payables?owing=true')).status).toBe(
    403,
  );
  expect((await anonymous(testApp, '/purchasing/pay/sources')).status).toBe(
    401,
  );
});
