// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { anonymous, call, create } from './accounting-fx-world.js';
import {
  approve,
  buildWorld,
  stockRows,
  strangerOf,
  today,
} from './purchasing-cases.js';
import { customerOf, stocked } from './sales-invoice-cases.js';

/** What the short sales invoice asks the server (chủ dự án 2026-12-22, mau-hoa-don-ban). */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('price, advances and credit reads, and a blank line warehouse issuing from the common one', async ({
  app,
  testApp,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const customer = await customerOf(w);
  const item = await stocked(app, w, 10);
  await create(
    w.admin,
    'priceList',
    { name: 'Giá bán hoá đơn thử', selling: true },
    { lines: { items: [{ values: { item, price: 1000 } }] } },
  );

  const prices = `/sales/linePrices?type=invoice&customer=${customer}&lines=${item}:`;
  expect((await call(w.admin, prices)).status).toBe(200);
  expect((await anonymous(testApp, prices)).status).toBe(401);

  const advances = `/sales/customerAdvances?customer=${customer}`;
  const read = await call(w.admin, advances);
  expect(read.status).toBe(200);
  expect(read.body.data).toEqual([]);
  expect((await anonymous(testApp, advances)).status).toBe(401);
  const stranger = await strangerOf(testApp, w);
  expect((await call(stranger, advances)).status).toBe(403);

  const status = await call(w.admin, `/sales/creditStatus?customer=${customer}`);
  expect(status.body.data).toMatchObject({ bypass: false });

  const invoice = await create(
    w.admin,
    'salesInvoice',
    {
      customer,
      postingDate: today,
      dueDate: today,
      updateStock: true,
      setWarehouse: w.warehouse,
    },
    {
      lines: {
        items: [{ values: { itemCode: item, qty: 4, rate: 100_000 } }],
      },
    },
  );
  await approve(w, 'salesInvoice', invoice);
  expect(await stockRows(app, invoice)).toHaveLength(1);
});
