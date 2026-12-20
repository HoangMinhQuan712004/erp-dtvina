// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import { expect } from 'vitest';

import gaps from '../../database/main/migrations/202612250400_stock_k57_index_gaps.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf } from './accounting-fx-world.js';
import { buildWorld } from './purchasing-cases.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: { app: { publicOrigin: 'http://localhost' }, auth: { secret: 'test-auth-secret-at-least-32-characters' } },
});

const led = async (app: Parameters<typeof connectionOf>[0], collection: string, column: string): Promise<boolean> => {
  const physical = await connectionOf(app).collections.getPhysical(collection);
  return Boolean(physical?.indexes.some((index) => index.keys[0]?.columnName === column));
};

test('the K57 index gaps go down and up: each filterable column of the lots, serial numbers, barcodes and variants leads an index', async ({ app, testApp, database }) => {
  await buildWorld(app, testApp, 'vn_tt99_2025');
  const connection = connectionOf(app);
  const context = { builder: database.builder(), query: connection.query, connection } as unknown as MigrationContext;
  const columns: [string, string][] = [
    ['items', 'has_serial_no'],
    ['items', 'has_variants'],
    ['itemBarcodes', 'barcode_type'],
    ['serialNos', 'warehouse'],
    ['itemAttributes', 'numeric_values'],
  ];
  for (const [collection, column] of columns) expect(await led(app, collection, column), `${collection}.${column}`).toBe(true);
  // The relations of the catalog columns the list sorts by come and go with it.
  const relation = async (collection: string, name: string) => (await connection.collections.get(collection))?.fields?.some((field) => field.name === name);
  expect(await relation('batches', 'supplierRecord')).toBe(true);
  await gaps.down(context);
  expect(await relation('batches', 'supplierRecord')).toBe(false);
  // Some columns lead another index too (the composite ones of the lot and serial migrations), so only the relation is checked after down.
  await gaps.up(context);
  expect(await relation('batches', 'supplierRecord')).toBe(true);
  for (const [collection, column] of columns) expect(await led(app, collection, column), `${collection}.${column} after up`).toBe(true);
});
