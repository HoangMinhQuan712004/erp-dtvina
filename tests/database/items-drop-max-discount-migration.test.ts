import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: '@nocobase/app-plugin-authorization',
    directory: path.resolve(
      import.meta.dirname,
      '../../node_modules/@nocobase/app-plugin-authorization/dist/database/migrations',
    ),
  },
  {
    packageName: 'items-drop-max-discount-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const now = new Date();

// The owner dropped an item's "Chiết khấu tối đa" (2026-12-21): `up` takes the column away and keeps the item that had a
// value; `down` brings the column back empty.
describeMigration('202612280900_items_drop_max_discount', {
  sources,
  before: async ({ connection }) => {
    await connection.query
      .insertInto('items')
      .values({
        id: 'before-item',
        code: 'before-item',
        name: 'before-item',
        itemGroup: 'g',
        uom: 'u',
        itemType: 'goods',
        maxDiscount: 12.5,
        createdAt: now,
        updatedAt: now,
      })
      .execute();
  },
  up: async ({ connection, expectCollection }) => {
    await expectCollection('items').not.toHaveField('maxDiscount');
    await expectCollection('items').toHaveField('standardPrice', {
      nullable: true,
    });
    const item = await connection.query
      .selectFrom('items')
      .select(['name'])
      .where('id', '=', 'before-item')
      .executeTakeFirst<{ name: unknown }>();
    expect(item?.name).toBe('before-item');
  },
  down: async ({ connection, expectCollection }) => {
    await expectCollection('items').toHaveField('maxDiscount', {
      nullable: true,
    });
    const item = await connection.query
      .selectFrom('items')
      .select(['maxDiscount'])
      .where('id', '=', 'before-item')
      .executeTakeFirst<{ maxDiscount: unknown }>();
    expect(item?.maxDiscount).toBeNull();
  },
});
