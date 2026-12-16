// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import { expect } from 'vitest';

import migration from '../../database/main/migrations/202612161930_stock_report_indexes.js';
import { createStandaloneServer } from '../../server/standalone.js';

/**
 * K3: the partial index of the live rows that still carry a provisional price. `up` makes it, `down` takes it away, `up` again makes it
 * (the migration says `IF NOT EXISTS`, so running it on a database that has it is no error either).
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('the migration makes the provisional-price index, drops it and makes it again', async ({
  testApp,
  database,
  connection,
}) => {
  void testApp;
  const knex = await connection.client<any>();
  const NAMES = [
    'ix_stock_ledger_entries_provisional',
    'ix_stock_ledger_entries_live_date',
  ];
  const has = async (): Promise<boolean> => {
    const found = await Promise.all(NAMES.map((name) => hasOne(name)));
    // Both or neither: a half-made state is a failure of its own.
    expect(new Set(found).size).toBe(1);
    return found[0]!;
  };
  const hasOne = async (name: string): Promise<boolean> => {
    if (connection.dialect === 'postgres') {
      const rows = await knex.raw(
        `select 1 from pg_indexes where schemaname = current_schema() and indexname = '${name}'`,
      );
      return rows.rows.length > 0;
    }
    const rows = await knex.raw(
      `select 1 from sqlite_master where type = 'index' and name = '${name}'`,
    );
    return rows.length > 0;
  };
  const context = {
    builder: database.builder(),
    connection,
  } as unknown as MigrationContext;
  await migration.up(context);
  expect(await has()).toBe(true);
  await migration.up(context);
  expect(await has()).toBe(true);
  await migration.down(context);
  expect(await has()).toBe(false);
  await migration.up(context);
  expect(await has()).toBe(true);
});
