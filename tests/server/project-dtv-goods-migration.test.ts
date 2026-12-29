// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import entrySlip from '../../database/main/migrations/202612310910_dtv_stock_entry_slip.js';
import slips from '../../database/main/migrations/202612310900_dtv_goods_slips.js';
import { documentRegistryToken } from '../../server/documents/registry.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf } from './accounting-fx-world.js';

/** The tables of the goods slips: made, taken away and made again, on SQLite and on PostgreSQL. */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const TABLES = [
  'dtv_goods_receipts',
  'dtv_goods_receipt_items',
  'dtv_goods_issues',
  'dtv_goods_issue_items',
];

test('the goods slips go up, down and up again; a hidden voucher stands behind one slip only', async ({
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
  const present = () =>
    Promise.all(TABLES.map((table) => knex.schema.hasTable(table)));
  const slip = (id: string, hidden: string | null) => ({
    id,
    hidden_id: hidden,
    created_at: new Date(),
    updated_at: new Date(),
  });
  const guarded = async () => {
    for (const table of ['dtv_goods_receipts', 'dtv_goods_issues']) {
      // Any number of drafts have none.
      await knex(table).insert([slip('a', null), slip('b', null)]);
      await knex(table).insert(slip('c', 'voucher-1'));
      await expect(
        knex(table).insert(slip('d', 'voucher-1')),
      ).rejects.toThrow();
      await knex(table).delete();
    }
  };

  expect(await present()).toEqual([true, true, true, true]);
  await guarded();
  await slips.down!(context);
  expect(await present()).toEqual([false, false, false, false]);
  await slips.up(context);
  expect(await present()).toEqual([true, true, true, true]);
  await guarded();
});

test('the column of a stock entry that names its slip goes down and up again, and no type declares it', async ({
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
  const there = () => knex.schema.hasColumn('stock_entries', 'dtv_slip_id');
  expect(await there()).toBe(true);
  await entrySlip.down!(context);
  expect(await there()).toBe(false);
  await entrySlip.up(context);
  expect(await there()).toBe(true);
  const type = app.container.resolve(documentRegistryToken).get('stockEntry')!;
  expect(Object.keys(type.fields)).not.toContain('dtvSlipId');
});
