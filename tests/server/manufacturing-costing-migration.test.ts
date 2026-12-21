// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import costing from '../../database/main/migrations/202612260600_manufacturing_costing.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf } from './accounting-fx-world.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('the costing migration: down takes the line table and the columns away, up puts them back; one line per order in a costing', async ({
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
    await knex.schema.hasTable('production_costing_lines'),
    await knex.schema.hasColumn('production_costings', 'period_from'),
    await knex.schema.hasColumn('production_costings', 'period_to'),
    await knex.schema.hasColumn('production_costings', 'cost_center_id'),
    await knex.schema.hasColumn('production_costings', 'booking'),
    await knex.schema.hasColumn('production_costings', 'total_excess'),
    await knex.schema.hasTable('manufacturing_fixed_overheads'),
  ];
  const all = (value: boolean) => Array.from({ length: 7 }, () => value);
  expect(await shape()).toEqual(all(true));
  await costing.down(context);
  expect(await shape()).toEqual(all(false));
  // The shell of dot 0 stays.
  expect(await knex.schema.hasTable('production_costings')).toBe(true);
  expect(await knex.schema.hasColumn('production_costings', 'status')).toBe(
    true,
  );
  await costing.up(context);
  expect(await shape()).toEqual(all(true));

  // The business key of a line: an order is costed once in one costing.
  const line = (id: string) => ({
    id,
    document_id: 'doc-1',
    work_order_id: 'order-1',
  });
  await knex('production_costing_lines').insert(line('a'));
  await expect(
    knex('production_costing_lines').insert(line('b')),
  ).rejects.toThrow();
  await knex('production_costing_lines')
    .where({ document_id: 'doc-1' })
    .delete();
});
