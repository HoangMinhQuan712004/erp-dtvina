// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import number from '../../database/main/migrations/202612270500_manufacturing_costing_line_order_number.js';
import worker from '../../database/main/migrations/202612270400_manufacturing_job_card_worker.js';
import wip from '../../database/main/migrations/202612270300_manufacturing_costing_wip_split.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf } from './accounting-fx-world.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('the costing split migration: down gives back the single percentage, up the nine columns', async ({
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
    await knex.schema.hasColumn('production_costing_lines', 'opening_wip_material'),
    await knex.schema.hasColumn('production_costing_lines', 'ending_wip_labor'),
    await knex.schema.hasColumn('production_costing_lines', 'ending_wip_overhead_percent'),
    await knex.schema.hasColumn('production_costing_lines', 'ending_wip_percent'),
  ];
  expect(await shape()).toEqual([true, true, true, false]);
  await wip.down(context);
  expect(await shape()).toEqual([false, false, false, true]);
  await wip.up(context);
  expect(await shape()).toEqual([true, true, true, false]);
});

test('the job card worker migration: down takes the column away, up puts it back', async ({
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
  expect(await knex.schema.hasColumn('job_cards', 'last_worker_id')).toBe(true);
  await worker.down(context);
  expect(await knex.schema.hasColumn('job_cards', 'last_worker_id')).toBe(false);
  await worker.up(context);
  expect(await knex.schema.hasColumn('job_cards', 'last_worker_id')).toBe(true);
});

test('the costing line order number migration: down drops the two columns, up puts them back', async ({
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
    await knex.schema.hasColumn('production_costing_lines', 'work_order_number'),
    await knex.schema.hasColumn('production_costing_lines', 'item_name'),
  ];
  expect(await shape()).toEqual([true, true]);
  await number.down(context);
  expect(await shape()).toEqual([false, false]);
  await number.up(context);
  expect(await shape()).toEqual([true, true]);
});
