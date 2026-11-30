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
    packageName: 'accounting-warehouse-address-test',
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

// data-3 G33: the warehouse's address by line (warehouse.json 132 to 195); the old text becomes the first line.
describeMigration('202611302830_accounting_warehouse_address_lines', {
  sources,
  before: async ({ connection }) => {
    await connection.query
      .insertInto('warehouses')
      .values({ ...base('d3-wh'), address: '12 Lê Lợi, Hà Nội' })
      .execute();
  },
  up: async ({ connection, expectCollection }) => {
    await expectCollection('warehouses').not.toHaveField('address');
    for (const field of [
      'emailId',
      'phoneNo',
      'mobileNo',
      'addressLine1',
      'addressLine2',
      'city',
      'state',
      'pin',
    ])
      await expectCollection('warehouses').toHaveField(field, {
        nullable: true,
      });
    const row = await connection.query
      .selectFrom('warehouses')
      .select(['addressLine1', 'city'])
      .where('id', '=', 'd3-wh')
      .executeTakeFirst<Record<string, unknown>>();
    expect(row).toEqual({ addressLine1: '12 Lê Lợi, Hà Nội', city: null });
  },
  down: async ({ connection, expectCollection }) => {
    await expectCollection('warehouses').toHaveField('address', {
      nullable: true,
    });
    for (const field of ['emailId', 'addressLine1', 'city', 'pin'])
      await expectCollection('warehouses').not.toHaveField(field);
    const row = await connection.query
      .selectFrom('warehouses')
      .select(['address'])
      .where('id', '=', 'd3-wh')
      .executeTakeFirst<{ address: unknown }>();
    expect(row?.address).toBe('12 Lê Lợi, Hà Nội');
  },
});
