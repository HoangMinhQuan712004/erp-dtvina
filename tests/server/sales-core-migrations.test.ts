// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import { expect } from 'vitest';

import settings from '../../database/main/migrations/202612240100_sales_core_settings.js';
import shells from '../../database/main/migrations/202612240110_sales_document_shells.js';
import indexGaps from '../../database/main/migrations/202612250510_sales_index_gaps.js';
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

test('the Bán hàng dot 0 migrations run down and up, and the columns come back with their defaults', async ({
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

  // The later index migration sits on columns of dot 0: it goes down before them and up after, as the runner does.
  await indexGaps.down(context);
  await shells.down(context);
  await settings.down(context);
  await settings.up(context);
  await shells.up(context);
  await indexGaps.up(context);

  const selling = await connection.query
    .selectFrom('sellingSettings')
    .select(['soRequired', 'maintainSameRateAction', 'allowAgainstMultiplePo'])
    .execute();
  expect(selling).toHaveLength(1);
  expect(selling[0]).toMatchObject({ maintainSameRateAction: 'block' });
  const invoices = await connection.query
    .selectFrom('salesInvoices')
    .select(['einvoiceStatus', 'taxMode'])
    .execute();
  for (const row of invoices) expect(row.einvoiceStatus).toBe('none');
  for (const table of ['quotations', 'salesOrders', 'deliveryNotes'] as const)
    expect(await connection.query.selectFrom(table).selectAll().execute()).toEqual([]);
});
