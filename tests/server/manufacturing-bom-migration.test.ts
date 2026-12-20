// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import bom from '../../database/main/migrations/202612250300_manufacturing_bom.js';
import operationsSwitch from '../../database/main/migrations/202612250310_manufacturing_operations_switch.js';
import facts from '../../database/main/migrations/202612250330_manufacturing_bom_approval_facts.js';
import routing from '../../database/main/migrations/202612250320_manufacturing_routing.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf } from './accounting-fx-world.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('the BOM, switch and routing migrations: down takes their tables and columns away, up puts them back', async ({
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
    await knex.schema.hasTable('bom_items'),
    await knex.schema.hasTable('bom_operations'),
    await knex.schema.hasColumn('boms', 'item_id'),
    await knex.schema.hasColumn('boms', 'total_cost'),
    await knex.schema.hasColumn('boms', 'process_loss_percentage'),
    await knex.schema.hasTable('routings'),
    await knex.schema.hasTable('routing_operations'),
    await knex.schema.hasColumn('boms', 'routing_id'),
    await knex.schema.hasColumn(
      'manufacturing_settings',
      'enable_operations_and_job_cards',
    ),
    await knex.schema.hasColumn('boms', 'approved_by_id'),
  ];
  const all = (value: boolean) => Array.from({ length: 10 }, () => value);
  expect(await shape()).toEqual(all(true));
  await facts.down(context);
  await routing.down(context);
  await operationsSwitch.down(context);
  await bom.down(context);
  expect(await shape()).toEqual(all(false));
  // The shells of dot 0 stay.
  expect(await knex.schema.hasTable('boms')).toBe(true);
  expect(await knex.schema.hasTable('manufacturing_settings')).toBe(true);
  await bom.up(context);
  await operationsSwitch.up(context);
  await routing.up(context);
  await facts.up(context);
  expect(await shape()).toEqual(all(true));
});
