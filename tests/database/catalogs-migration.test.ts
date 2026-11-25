import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'catalogs-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const TABLES = [
  'uoms',
  'itemGroups',
  'warehouses',
  'customerGroups',
  'territories',
  'items',
  'priceLists',
  'customers',
];

// The Sales and Stock catalogs (docs/design/catalogs.md): eight tables and the price lines.
describeMigration('202611251000_create_catalogs', {
  sources,
  up: async ({ connection, expectCollection }) => {
    for (const table of TABLES) {
      expect((await expectCollection(table).toExist()).primaryKey).toEqual([
        'id',
      ]);
      await expectCollection(table).toHaveIndex(['createdAt', 'id']);
      await expectCollection(table).toHaveIndex(['code'], { unique: true });
      for (const column of ['active', 'ownerId', 'name'])
        await expectCollection(table).toHaveIndex([column]);
    }
    for (const column of ['itemGroup', 'uom', 'itemType'])
      await expectCollection('items').toHaveIndex([column]);
    for (const column of ['customerType', 'customerGroup', 'territory'])
      await expectCollection('customers').toHaveIndex([column]);
    await expectCollection('priceListLines').toHaveIndex(['documentId']);
    await expectCollection('priceListLines').toHaveIndex([
      'item',
      'documentId',
    ]);
    await expectCollection('priceListLines').toHaveIndex(
      ['documentId', 'item'],
      { unique: true },
    );
    const line = { id: 'l1', documentId: 'p1', item: 'i1', price: 1 };
    await connection.query.insertInto('priceListLines').values(line).execute();
    // One price per item in a price list.
    await expect(
      connection.query
        .insertInto('priceListLines')
        .values({ ...line, id: 'l2' })
        .execute(),
    ).rejects.toThrow();
    await connection.query
      .insertInto('priceListLines')
      .values({ ...line, id: 'l3', documentId: 'p2' })
      .execute();
    const now = new Date();
    const uom = {
      id: 'u1',
      code: 'U1',
      name: 'Cái',
      createdAt: now,
      updatedAt: now,
    };
    await connection.query.insertInto('uoms').values(uom).execute();
    await expect(
      connection.query
        .insertInto('uoms')
        .values({ ...uom, id: 'u2' })
        .execute(),
    ).rejects.toThrow();
  },
  down: async ({ expectCollection }) => {
    for (const table of [...TABLES, 'priceListLines'])
      await expectCollection(table).not.toExist();
  },
});
