// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import { expect } from 'vitest';

import matching from '../../database/main/migrations/202612180100_purchase_invoice_matching.js';
import waiting from '../../database/main/migrations/202612180101_purchase_invoice_waiting.js';
import split from '../../database/main/migrations/202612180200_subledger_split.js';
import transit from '../../database/main/migrations/202612180400_goods_in_transit.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf } from './accounting-fx-world.js';
import {
  approve,
  buildWorld,
  makeOrder,
  makeReceipt,
  newItem,
} from './purchasing-cases.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('the invoice migrations run down and up over real rows', async ({
  app,
  testApp,
  database,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const brick = await newItem(w);
  const id = await makeOrder(w, [{ itemCode: brick, qty: 2, rate: 1000 }]);
  await approve(w, 'purchaseOrder', id);
  const receipt = await makeReceipt(app, w, id, [{ qty: 2 }]);
  await approve(w, 'purchaseReceipt', receipt);
  const connection = connectionOf(app);
  const context = {
    builder: database.builder(),
    query: connection.query,
    connection,
  } as unknown as MigrationContext;

  await transit.down(context);
  await split.down(context);
  await waiting.down(context);
  await matching.down(context);
  await matching.up(context);
  await waiting.up(context);
  await split.up(context);
  await transit.up(context);

  const rows = await connection.query
    .selectFrom('purchaseReceipts')
    .select(['id'])
    .where('id', '=', receipt)
    .execute();
  expect(rows).toHaveLength(1);
});
