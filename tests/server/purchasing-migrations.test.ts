// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import { expect } from 'vitest';

import orders from '../../database/main/migrations/202612170500_purchase_orders.js';
import receipts from '../../database/main/migrations/202612170600_purchase_receipts.js';
import settings from '../../database/main/migrations/202612170700_buying_settings_purchasing.js';
import advance from '../../database/main/migrations/202612170800_purchase_receipt_advance.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  approve,
  buildWorld,
  makeOrder,
  makeReceipt,
  newItem,
} from './purchasing-cases.js';
import { connectionOf } from './accounting-fx-world.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('the migrations run down and up over real rows', async ({
  app,
  testApp,
  database,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const brick = await newItem(w);
  const id = await makeOrder(w, [{ itemCode: brick, qty: 2, rate: 1000 }]);
  await approve(w, 'purchaseOrder', id);
  await approve(
    w,
    'purchaseReceipt',
    await makeReceipt(app, w, id, [{ qty: 2 }]),
  );
  const connection = connectionOf(app);
  const context = {
    builder: database.builder(),
    query: connection.query,
    connection,
  } as unknown as MigrationContext;

  await advance.down(context);
  await settings.down(context);
  await receipts.down(context);
  await orders.down(context);
  await orders.up(context);
  await receipts.up(context);
  await settings.up(context);
  await advance.up(context);

  const rows = await connection.query
    .selectFrom('purchaseOrders')
    .selectAll()
    .execute();
  expect(rows).toEqual([]);
  const buying = await connection.query
    .selectFrom('buyingSettings')
    .select(['poRequired', 'autoFillLastRate'])
    .execute();
  expect(buying).toHaveLength(1);
});
