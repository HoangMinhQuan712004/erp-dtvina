// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import tables from '../../database/main/migrations/202612190200_quotations.js';
import relations from '../../database/main/migrations/202612190210_quotation_relations.js';
import indexes from '../../database/main/migrations/202612190220_quotation_indexes.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { call, connectionOf, type Row } from './accounting-fx-world.js';
import { buildWorld, newItem } from './purchasing-cases.js';
import {
  addDays,
  comparisonOf,
  makeQuotation,
  makeRfq,
  newSupplier,
  orderPicks,
  orderQuotation,
} from './purchasing-quotes-cases.js';

/**
 * The migrations down and up, on the database the suite runs on. On PostgreSQL (`NOCOBASE_TEST_DB_DIALECT=postgres`)
 * also two people ordering at once, and 50,000 quotations listed: SQLite has one writer and says nothing there.
 */

const postgres =
  (process.env.NOCOBASE_TEST_DB_DIALECT ?? 'sqlite') === 'postgres';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const ROWS = 50_000;

test('the tables down and up, two orders at once, a long list', async ({
  app,
  testApp,
  database,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const item = await newItem(w);
  const supplier = await newSupplier(w, 'Đông Á');
  const rfq = await makeRfq(w, [{ itemCode: item, qty: 10 }], [supplier]);
  await makeQuotation(w, supplier, rfq, [
    { itemCode: item, qty: 10, rate: 1000 },
  ]);
  const connection = connectionOf(app);
  const knex = await connection.client<Knex>();

  if (postgres) {
    const { picks } = (await comparisonOf(w, rfq)).chosen;
    const both = await Promise.all([
      orderPicks(w, rfq, picks),
      orderPicks(w, rfq, picks),
    ]);
    expect(both.map((reply) => reply.status).sort()).toEqual([200, 400]);
    expect(
      await knex('purchase_order_items').where({ item_code: item }),
    ).toHaveLength(1);

    // Two people pressing "Lập đơn mua" of one quotation.
    const alone = await makeQuotation(w, supplier, null, [
      { itemCode: item, qty: 3, rate: 1000 },
    ]);
    const two = await Promise.all([
      orderQuotation(w, alone, w.admin, w.warehouse),
      orderQuotation(w, alone, w.admin, w.warehouse),
    ]);
    expect(two.map((reply) => reply.status).sort()).toEqual([200, 400]);
    expect(
      await knex('purchase_order_items').where({ supplier_quotation: alone }),
    ).toHaveLength(1);

    const [seed] = (await knex('supplier_quotations').limit(1)) as Row[];
    const now = new Date();
    for (let at = 0; at < ROWS; at += 1000)
      await knex('supplier_quotations').insert(
        Array.from({ length: 1000 }, (_, index) => {
          const n = at + index;
          const past = n % 3 === 0;
          return {
            ...seed,
            id: `load-${n}`,
            number: `BGNCC-LOAD-${String(n).padStart(6, '0')}`,
            status: n % 10 === 0 ? 'draft' : 'approved',
            transaction_date: addDays(-(n % 900)),
            valid_till: addDays(past ? -1 : 30),
            valid_through: addDays(past ? -1 : 30),
            progress_ordered: n % 7 === 0 ? 100 : 0,
            request_for_quotation: null,
            created_at: new Date(now.getTime() - n * 1000),
            updated_at: now,
          };
        }),
      );
    await knex.raw('ANALYZE supplier_quotations');
    for (const tab of ['all', 'draft', 'valid', 'expired', 'ordered']) {
      const url = `/purchasing/quotations?tab=${tab}`;
      await call(w.admin, url);
      const start = performance.now();
      const reply = await call(w.admin, url);
      const took = performance.now() - start;
      expect(reply.status).toBe(200);
      console.log(`quotations ${tab}: ${took.toFixed(0)} ms`);
      expect({ tab, fast: took < 300 }).toEqual({ tab, fast: true });
    }
    await knex('supplier_quotations').where('id', 'like', 'load-%').delete();
  }

  const context = {
    builder: database.builder(),
    query: connection.query,
    connection,
  } as unknown as MigrationContext;
  const shape = async () => [
    await knex.schema.hasTable('request_for_quotations'),
    await knex.schema.hasTable('request_for_quotation_items'),
    await knex.schema.hasTable('request_for_quotation_suppliers'),
    await knex.schema.hasTable('supplier_quotations'),
    await knex.schema.hasTable('supplier_quotation_items'),
    await knex.schema.hasTable('supplier_quotation_taxes'),
  ];
  const all = (value: boolean) => Array.from({ length: 6 }, () => value);
  expect(await shape()).toEqual(all(true));
  await indexes.down(context);
  await relations.down(context);
  await tables.down(context);
  expect(await shape()).toEqual(all(false));
  await tables.up(context);
  await relations.up(context);
  await indexes.up(context);
  expect(await shape()).toEqual(all(true));
  expect(await knex('supplier_quotations').select('id')).toEqual([]);
}, 900_000);
