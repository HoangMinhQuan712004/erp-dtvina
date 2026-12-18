// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import { expect } from 'vitest';

import returns from '../../database/main/migrations/202612200100_purchase_returns.js';
import lostVat from '../../database/main/migrations/202612200110_purchase_return_lost_vat.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf } from './accounting-fx-world.js';
import { buildWorld } from './purchasing-cases.js';
import { received, returnOf } from './purchasing-returns-cases.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('the return migrations run down and up over real rows', async ({
  app,
  testApp,
  database,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const goods = await received(app, w, 10, 1000);
  await returnOf(app, w, goods.receipt, goods.item, 2);
  const connection = connectionOf(app);
  const context = {
    builder: database.builder(),
    query: connection.query,
    connection,
  } as unknown as MigrationContext;

  await lostVat.down(context);
  await returns.down(context);
  await returns.up(context);
  await lostVat.up(context);

  const rows = await connection.query
    .selectFrom('purchaseReceipts')
    .select(['id', 'isReturn'])
    .where('id', '=', goods.receipt)
    .execute();
  expect(rows).toHaveLength(1);
  // The application still writes on the columns that came back.
  await received(app, w, 1, 1);
});
