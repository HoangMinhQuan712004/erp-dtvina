// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import relations from '../../database/main/migrations/202612260310_manufacturing_work_order_relations.js';
import workOrder from '../../database/main/migrations/202612250700_manufacturing_work_order.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf } from './accounting-fx-world.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('the work order migration: down takes its tables, columns and the two sales line figures away, up puts them back', async ({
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
    await knex.schema.hasTable('work_order_items'),
    await knex.schema.hasTable('work_order_operations'),
    await knex.schema.hasColumn('work_orders', 'item_id'),
    await knex.schema.hasColumn('work_orders', 'bom_id'),
    await knex.schema.hasColumn('work_orders', 'sales_order_id'),
    await knex.schema.hasColumn('work_orders', 'planned_operating_cost'),
    await knex.schema.hasColumn('work_orders', 'progress_produced'),
    await knex.schema.hasColumn('sales_order_items', 'work_order_qty'),
    await knex.schema.hasColumn('sales_order_items', 'produced_qty'),
  ];
  const all = (value: boolean) => Array.from({ length: 9 }, () => value);
  expect(await shape()).toEqual(all(true));
  // Rolled back newest first: the relations name columns this migration made.
  await relations.down(context);
  await workOrder.down(context);
  expect(await shape()).toEqual(all(false));
  // The shells of the earlier dots stay.
  expect(await knex.schema.hasTable('work_orders')).toBe(true);
  expect(await knex.schema.hasTable('sales_order_items')).toBe(true);
  await workOrder.up(context);
  await relations.up(context);
  expect(await shape()).toEqual(all(true));
});

test('the work order relations migration: down takes the planned start index away, up puts it back', async ({
  app,
  database,
}) => {
  const connection = connectionOf(app);
  const context = {
    builder: database.builder(),
    query: connection.query,
    connection,
  } as unknown as MigrationContext;
  const indexed = async () =>
    (await connection.collections.getPhysical('workOrders'))?.indexes.some(
      (index) => index.keys[0]?.columnName === 'planned_start_date',
    );
  expect(await indexed()).toBe(true);
  await relations.down(context);
  expect(await indexed()).toBe(false);
  await relations.up(context);
  expect(await indexed()).toBe(true);
});
