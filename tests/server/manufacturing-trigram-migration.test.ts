// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import trigram from '../../database/main/migrations/202612250340_manufacturing_trigram_indexes.js';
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
  'workstations',
  'operations',
  'routings',
  'work_orders',
  'job_cards',
  'manufacture_transfers',
  'manufacture_entries',
  'manufacture_consumptions',
  'production_costings',
];

test('Sản xuất gets its trigram indexes on PostgreSQL and the migration goes down and up on both databases', async ({
  app,
  database,
}) => {
  const connection = connectionOf(app);
  const context = {
    builder: database.builder(),
    query: connection.query,
    connection,
  } as unknown as MigrationContext;
  const present = async (): Promise<number> => {
    if (connection.dialect !== 'postgres') return 0;
    const knex = await connection.client<Knex>();
    const rows = await knex('pg_indexes')
      .whereRaw('schemaname = current_schema()')
      .whereIn('tablename', TABLES)
      .where((query) =>
        query
          .where('indexname', 'like', 'ix\\_%\\_name\\_trgm')
          .orWhere('indexname', 'like', 'ix\\_%\\_search\\_text'),
      )
      .select('indexname');
    return rows.length;
  };
  // Three catalogs with a name index each, nine tables with a search_text index each.
  const all = connection.dialect === 'postgres' ? 12 : 0;
  await trigram.up(context);
  expect(await present()).toBe(all);
  await trigram.down(context);
  expect(await present()).toBe(0);
  await trigram.up(context);
  expect(await present()).toBe(all);
});
