// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import migration from '../../database/main/migrations/202612260810_manufacturing_posting_status.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf } from './accounting-fx-world.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const TABLES = [
  'manufacture_transfers',
  'manufacture_consumptions',
  'manufacture_entries',
  'production_costings',
];

test('the posting status migration: down takes the column from the four heads, up puts it back', async ({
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
      TABLES.map((table) => knex.schema.hasColumn(table, 'posting_status')),
    );
  expect(await shape()).toEqual([true, true, true, true]);
  await migration.down(context);
  expect(await shape()).toEqual([false, false, false, false]);
  // The heads themselves stay.
  for (const table of TABLES)
    expect(await knex.schema.hasColumn(table, 'status')).toBe(true);
  await migration.up(context);
  expect(await shape()).toEqual([true, true, true, true]);
});
