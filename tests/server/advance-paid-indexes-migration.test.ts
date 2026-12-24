// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import { expect } from 'vitest';

import indexes from '../../database/main/migrations/202612301500_advance_paid_indexes.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf } from './accounting-fx-world.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('the advance indexes go and come back', async ({ app, database }) => {
  const connection = connectionOf(app);
  const context = {
    builder: database.builder(),
    query: connection.query,
    connection,
  } as unknown as MigrationContext;
  const led = async () =>
    Promise.all(
      ['salesOrders', 'purchaseOrders'].map(async (name) =>
        (await connection.collections.getPhysical(name))?.indexes.some(
          (index) => index.keys[0]?.columnName === 'advance_paid',
        ),
      ),
    );
  expect(await led()).toEqual([true, true]);
  await indexes.down?.(context);
  connection.collections.invalidate?.('salesOrders');
  connection.collections.invalidate?.('purchaseOrders');
  expect(await led()).toEqual([false, false]);
  await indexes.up(context);
  connection.collections.invalidate?.('salesOrders');
  connection.collections.invalidate?.('purchaseOrders');
  expect(await led()).toEqual([true, true]);
});
