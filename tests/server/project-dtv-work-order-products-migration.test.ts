// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import products from '../../database/main/migrations/202612302300_manufacturing_work_order_products.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf } from './accounting-fx-world.js';

/**
 * DT Vina (.agents/rules/project.md, "Seams in core files"): the core dropped a unique constraint of the costing lines as
 * an index, which PostgreSQL refuses, so no installation on PostgreSQL got past this migration. SQLite accepts both
 * words: only the PostgreSQL job proves the repair, and the SQLite one that it broke nothing there.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('the migration of the products of a work order goes up, down and up again, and swaps the business key of a costing line', async ({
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
  const lines = () => knex('production_costing_lines');
  const line = (id: string, product?: string) => ({
    id,
    document_id: 'doc-1',
    work_order_id: 'order-1',
    ...(product ? { work_order_product_id: product } : {}),
  });
  /** With the migration an order has one line for each product of it. */
  const oneLinePerProduct = async () => {
    await lines().insert(line('a', 'product-1'));
    await lines().insert(line('b', 'product-2'));
    await expect(lines().insert(line('c', 'product-2'))).rejects.toThrow();
  };

  // The application is installed: the migration has gone up.
  await oneLinePerProduct();

  // Down: the lines of a product go, and an order has one line again.
  await products.down!(context);
  expect(await knex.schema.hasTable('work_order_products')).toBe(false);
  expect(
    await knex.schema.hasColumn(
      'production_costing_lines',
      'work_order_product_id',
    ),
  ).toBe(false);
  expect(await lines().select('id')).toEqual([]);
  await lines().insert(line('d'));
  await expect(lines().insert(line('e'))).rejects.toThrow();
  await lines().delete();

  // Up again: the key of an installation, not the old one.
  await products.up(context);
  expect(await knex.schema.hasTable('work_order_products')).toBe(true);
  await oneLinePerProduct();
  await lines().delete();
});
