// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import jobCards from '../../database/main/migrations/202612260500_manufacturing_job_cards.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf } from './accounting-fx-world.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('the job card migration: down takes the time log table and the columns away, up puts them back', async ({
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
    await knex.schema.hasTable('job_card_time_logs'),
    await knex.schema.hasColumn('job_cards', 'work_order_id'),
    await knex.schema.hasColumn('job_cards', 'for_quantity'),
    await knex.schema.hasColumn('job_cards', 'process_loss_qty'),
    await knex.schema.hasColumn('job_cards', 'work_status'),
    await knex.schema.hasColumn('work_order_operations', 'pending_qty'),
    await knex.schema.hasColumn(
      'work_order_operations',
      'actual_operation_time',
    ),
    await knex.schema.hasColumn('work_order_operations', 'actual_start_time'),
  ];
  const all = (value: boolean) => Array.from({ length: 8 }, () => value);
  expect(await shape()).toEqual(all(true));
  await jobCards.down(context);
  expect(await shape()).toEqual(all(false));
  // The shell of dot 0 and the operation rows of dot 2 stay.
  expect(await knex.schema.hasTable('job_cards')).toBe(true);
  expect(
    await knex.schema.hasColumn('work_order_operations', 'completed_qty'),
  ).toBe(true);
  await jobCards.up(context);
  expect(await shape()).toEqual(all(true));
});

test('the job card migration: the work order and the operation row of a card are indexed', async ({
  app,
  database,
}) => {
  const connection = connectionOf(app);
  const context = {
    builder: database.builder(),
    query: connection.query,
    connection,
  } as unknown as MigrationContext;
  const indexed = async (column: string) =>
    (await connection.collections.getPhysical('jobCards'))?.indexes.some(
      (index) => index.keys[0]?.columnName === column,
    );
  expect(await indexed('work_order_id')).toBe(true);
  expect(await indexed('work_order_operation_id')).toBe(true);
  await jobCards.down(context);
  expect(await indexed('work_order_id')).toBe(false);
  await jobCards.up(context);
  expect(await indexed('work_order_id')).toBe(true);
});
