// @vitest-environment node
// The short return says which warehouse a line left from and when its batch expires: the source endpoint answers both.
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  enableLegacyMethods,
  send,
  type Row,
} from './accounting-fx-world.js';
import {
  approve,
  buildWorld,
  makeOrder,
  makeReceipt,
  today,
} from './purchasing-cases.js';
import { customerOf } from './sales-return-cases.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
test.beforeEach(({ app }) => {
  enableLegacyMethods(app);
});

test('a line of a batch says its warehouse and the day its batch expires', async ({
  app,
  testApp,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const item = await create(w.admin, 'item', {
    name: 'Sơn theo lô',
    uom: w.uom,
    itemGroup: w.itemGroup,
    isStockItem: true,
    hasBatchNo: true,
  });
  const order = await makeOrder(w, [{ itemCode: item, qty: 5, rate: 80_000 }]);
  await approve(w, 'purchaseOrder', order);
  await approve(
    w,
    'purchaseReceipt',
    await makeReceipt(app, w, order, [
      {
        itemCode: item,
        qty: 5,
        batchNo: 'LO-01',
      },
    ]),
  );
  await connectionOf(app)
    .query.updateTable('batches')
    .set({ expiryDate: '2028-11-20' })
    .where('name', '=', 'LO-01')
    .execute();
  const customer = await customerOf(w);
  const made = await call(
    w.admin,
    '/documents/deliveryNote/records',
    send({
      values: { customer, postingDate: today },
      lines: {
        items: [
          {
            values: {
              itemCode: item,
              qty: 2,
              rate: 100_000,
              warehouse: w.warehouse,
              batchNo: 'LO-01',
            },
          },
        ],
        taxes: [],
      },
    }),
  );
  expect(made.status).toBe(201);
  const note = String(made.body.data!.id);
  await approve(w, 'deliveryNote', note);

  const source = await call(
    w.admin,
    `/sales/returns/source?type=deliveryNote&id=${note}`,
  );
  expect(source.status).toBe(200);
  const lines = source.body.data!.lines as Row[];
  expect(lines).toHaveLength(1);
  expect(lines[0]).toMatchObject({
    warehouse: w.warehouse,
    batchNo: 'LO-01',
    expiryDate: '2028-11-20',
  });
});
