// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import landed from '../../database/main/migrations/202612210100_landed_costs.js';
import charges from '../../database/main/migrations/202612210110_receipt_buying_charges.js';
import slips from '../../database/main/migrations/202612210120_payment_slip_number_indexes.js';
import filters from '../../database/main/migrations/202612210130_buying_cost_filter_indexes.js';
import returnFilters from '../../database/main/migrations/202612210140_purchase_return_filter_indexes.js';
import dueDates from '../../database/main/migrations/202612210150_buying_charge_due_dates.js';
import quotationSearch from '../../database/main/migrations/202612210160_quotation_currency_search.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf } from './accounting-fx-world.js';
import { buildWorld } from './purchasing-cases.js';
import { received } from './purchasing-returns-cases.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('the buying cost migrations run down and up over real rows', async ({
  app,
  testApp,
  database,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const goods = await received(app, w, 10, 1000);
  const connection = connectionOf(app);
  const context = {
    builder: database.builder(),
    query: connection.query,
    connection,
  } as unknown as MigrationContext;
  const knex = await connection.client<Knex>();

  await quotationSearch.down!(context);
  await dueDates.down!(context);
  await returnFilters.down!(context);
  await filters.down!(context);
  await slips.down!(context);
  await charges.down!(context);
  await landed.down!(context);
  expect(await knex.schema.hasTable('landed_cost_vouchers')).toBe(false);
  expect(await knex.schema.hasTable('purchase_receipt_charges')).toBe(false);
  expect(
    await knex.schema.hasColumn('purchase_receipt_items', 'landed_charge'),
  ).toBe(false);
  await landed.up(context);
  await charges.up(context);
  await slips.up(context);
  await filters.up(context);
  await returnFilters.up(context);
  await dueDates.up(context);
  await quotationSearch.up(context);

  const rows = await connection.query
    .selectFrom('purchaseReceipts')
    .select(['id'])
    .where('id', '=', goods.receipt)
    .execute();
  expect(rows).toHaveLength(1);
  // The application still writes on what came back.
  await received(app, w, 1, 1);
});
