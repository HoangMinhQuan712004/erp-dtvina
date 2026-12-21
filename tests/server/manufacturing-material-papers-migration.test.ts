// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import papers from '../../database/main/migrations/202612260400_manufacturing_material_papers.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf } from './accounting-fx-world.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('the material papers migration: down takes the line tables and the head columns away, up puts them back', async ({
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
  const shape = async () => [
    await knex.schema.hasTable('manufacture_transfer_items'),
    await knex.schema.hasTable('manufacture_consumption_items'),
    await knex.schema.hasTable('manufacture_entry_items'),
    await knex.schema.hasTable('manufacture_entry_costs'),
    await knex.schema.hasColumn('manufacture_transfers', 'work_order_id'),
    await knex.schema.hasColumn('manufacture_transfers', 'is_return'),
    await knex.schema.hasColumn('manufacture_consumptions', 'work_order_id'),
    await knex.schema.hasColumn('manufacture_entries', 'fg_completed_qty'),
    await knex.schema.hasColumn('manufacture_entries', 'process_loss_qty'),
    await knex.schema.hasColumn('manufacture_entries', 'rate'),
  ];
  const all = (value: boolean) => Array.from({ length: 10 }, () => value);
  expect(await shape()).toEqual(all(true));
  await papers.down(context);
  expect(await shape()).toEqual(all(false));
  // The shells of dot 0 stay.
  for (const table of [
    'manufacture_transfers',
    'manufacture_consumptions',
    'manufacture_entries',
  ])
    expect(await knex.schema.hasTable(table)).toBe(true);
  await papers.up(context);
  expect(await shape()).toEqual(all(true));
});

test('the material papers migration: the work order of each head is indexed', async ({
  app,
  database,
}) => {
  const connection = connectionOf(app);
  const context = {
    builder: database.builder(),
    query: connection.query,
    connection,
  } as unknown as MigrationContext;
  const indexed = async (collection: string) =>
    (await connection.collections.getPhysical(collection))?.indexes.some(
      (index) => index.keys[0]?.columnName === 'work_order_id',
    );
  for (const name of [
    'manufactureTransfers',
    'manufactureConsumptions',
    'manufactureEntries',
  ])
    expect(await indexed(name)).toBe(true);
  await papers.down(context);
  expect(await indexed('manufactureEntries')).toBe(false);
  await papers.up(context);
  expect(await indexed('manufactureEntries')).toBe(true);
});
