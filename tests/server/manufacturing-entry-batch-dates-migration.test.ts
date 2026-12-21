// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import migration from '../../database/main/migrations/202612290200_manufacturing_entry_batch_dates.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf } from './accounting-fx-world.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('the batch dates migration: down takes the two dates from the entry head, up puts them back', async ({
  app,
  database,
}) => {
  const connection = connectionOf(app);
  const context = {
    builder: database.builder(),
    query: connection.query,
    connection,
  } as unknown as MigrationContext;
  const knex = await connection.client<Knex>();
  const shape = async () =>
    Promise.all(
      ['manufacturing_date', 'expiry_date'].map((column) =>
        knex.schema.hasColumn('manufacture_entries', column),
      ),
    );
  expect(await shape()).toEqual([true, true]);
  await migration.down(context);
  expect(await shape()).toEqual([false, false]);
  expect(await knex.schema.hasColumn('manufacture_entries', 'batch_no')).toBe(
    true,
  );
  await migration.up(context);
  expect(await shape()).toEqual([true, true]);
});
