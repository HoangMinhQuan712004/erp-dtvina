// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import { expect, vi } from 'vitest';

import migration from '../../database/main/migrations/202612300500_work_item_assigned_by.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf } from './accounting-fx-world.js';

vi.setConfig({ testTimeout: 300_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('the person who gave the work: the column goes down and up', async ({
  app,
  database,
}) => {
  const connection = connectionOf(app);
  const context = {
    builder: database.builder(),
    query: connection.query,
    connection,
  } as unknown as MigrationContext;
  const has = async (): Promise<boolean> => {
    const physical = await connection.collections.getPhysical('workItems');
    return Boolean(
      physical?.columns.some(
        (column) => column.columnName === 'assigned_by_id',
      ),
    );
  };
  expect(await has()).toBe(true);
  await migration.down!(context);
  expect(await has()).toBe(false);
  await migration.up(context);
  expect(await has()).toBe(true);
});
