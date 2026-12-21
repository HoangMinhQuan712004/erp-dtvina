// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import trigram from '../../database/main/migrations/202612270700_sales_invoice_trigram_indexes.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf } from './accounting-fx-world.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const MINE = [
  'ix_sales_invoices_delivery_note_trgm',
  'ix_sales_invoices_sales_order_trgm',
];

test('the order and delivery note of a sales invoice get trigram indexes on PostgreSQL, and the migration goes down and up on both databases', async ({
  app,
  database,
}) => {
  const connection = connectionOf(app);
  const context = {
    builder: database.builder(),
    query: connection.query,
    connection,
  } as unknown as MigrationContext;
  const present = async (): Promise<string[]> => {
    if (connection.dialect !== 'postgres') return [];
    const knex = await connection.client<Knex>();
    const rows = await knex('pg_indexes')
      .whereRaw('schemaname = current_schema()')
      .where('tablename', 'sales_invoices')
      .whereIn('indexname', MINE)
      .select('indexname');
    return rows.map((row: { indexname: string }) => row.indexname).sort();
  };
  const both =
    connection.dialect === 'postgres'
      ? [
          'ix_sales_invoices_delivery_note_trgm',
          'ix_sales_invoices_sales_order_trgm',
        ]
      : [];
  await trigram.up(context);
  expect(await present()).toEqual(both);
  await trigram.down(context);
  expect(await present()).toEqual([]);
  await trigram.up(context);
  expect(await present()).toEqual(both);
});
