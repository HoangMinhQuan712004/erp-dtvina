import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  // The permission set tables belong to the authorization plugin; an earlier migration reads them.
  {
    packageName: '@nocobase/app-plugin-authorization',
    directory: path.resolve(
      import.meta.dirname,
      '../../node_modules/@nocobase/app-plugin-authorization/dist/database/migrations',
    ),
  },
  {
    packageName: 'accounting-item-price-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const now = new Date();
const base = (id: string) => ({
  id,
  code: id,
  name: id,
  createdAt: now,
  updatedAt: now,
});

// data-3 G19: "Giá bán chuẩn" is typed when an item is added and kept nowhere; what the column held is emptied.
describeMigration('202611302820_accounting_item_standard_price_cleared', {
  sources,
  before: async ({ connection }) => {
    await connection.query
      .insertInto('items')
      .values({
        ...base('d3-item'),
        itemGroup: 'g',
        uom: 'u',
        itemType: 'goods',
        standardPrice: 1500000,
      })
      .execute();
  },
  up: async ({ connection }) => {
    const item = await connection.query
      .selectFrom('items')
      .select(['standardPrice'])
      .where('id', '=', 'd3-item')
      .executeTakeFirst<{ standardPrice: unknown }>();
    expect(item?.standardPrice).toBeNull();
  },
  down: async ({ expectCollection }) => {
    await expectCollection('items').toHaveField('standardPrice', {
      nullable: true,
    });
  },
});
