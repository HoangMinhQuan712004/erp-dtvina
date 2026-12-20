// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import { expect } from 'vitest';

import foundation from '../../database/main/migrations/202612250100_manufacturing_foundation.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf } from './accounting-fx-world.js';
import { buildWorld } from './purchasing-cases.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('the Sản xuất foundation migration runs down and up; the settings row comes back with its defaults', async ({
  app,
  testApp,
  database,
}) => {
  await buildWorld(app, testApp, 'vn_tt99_2025');
  const connection = connectionOf(app);
  const context = {
    builder: database.builder(),
    query: connection.query,
    connection,
  } as unknown as MigrationContext;

  await foundation.down(context);
  await foundation.up(context);

  const settings = await connection.query
    .selectFrom('manufacturingSettings')
    .select(['id', 'backflushRawMaterialsBasedOn', 'transferExtraMaterialsPercentage'])
    .execute();
  expect(settings).toHaveLength(1);
  expect(settings[0]).toMatchObject({ id: 'main', backflushRawMaterialsBasedOn: 'bom' });
  for (const table of [
    'workstations',
    'operations',
    'boms',
    'workOrders',
    'jobCards',
    'manufactureTransfers',
    'manufactureEntries',
    'manufactureConsumptions',
    'productionCostings',
  ] as const)
    expect(await connection.query.selectFrom(table).selectAll().execute()).toEqual([]);
});
