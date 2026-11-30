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
    packageName: 'erp-settings-test',
    directory: path.resolve(import.meta.dirname, '../../database/main/migrations'),
  },
];

type Connection = Parameters<
  NonNullable<Parameters<typeof describeMigration>[1]['before']>
>[0]['connection'];

const rowOf = async (connection: Connection, table: string) =>
  await connection.query
    .selectFrom(table)
    .selectAll()
    .where('id', '=', 'main')
    .executeTakeFirst<Record<string, unknown>>();

// System, Selling, Buying and Stock Settings of ERPNext/Frappe: four rows with their defaults, the rounding method moved out of
// Accounts Settings with its value.
describeMigration('202611302900_erp_settings_tables', {
  sources,
  before: async ({ connection }) => {
    await connection.query
      .updateTable('accountSettings')
      .set({ roundingMethod: 'commercial' })
      .where('id', '=', 'main')
      .execute();
  },
  up: async ({ connection, expectCollection }) => {
    await expectCollection('accountSettings').not.toHaveField('roundingMethod');
    const system = await rowOf(connection, 'systemSettings');
    expect(system?.roundingMethod).toBe('commercial');
    expect(system?.currencyPrecision).toBeNull();
    expect(system?.floatPrecision).toBeNull();
    expect(system?.numberFormat).toBe('commaDot2');
    expect(Boolean(system?.useNumberFormatFromCurrency)).toBe(true);
    expect((await rowOf(connection, 'sellingSettings'))?.custMasterName).toBe('name');
    expect((await rowOf(connection, 'buyingSettings'))?.suppMasterName).toBe('name');
    expect((await rowOf(connection, 'stockSettings'))?.itemNamingBy).toBe('code');
  },
  down: async ({ connection, expectCollection }) => {
    await expectCollection('accountSettings').toHaveField('roundingMethod');
    expect((await rowOf(connection, 'accountSettings'))?.roundingMethod).toBe('commercial');
    await expectCollection('systemSettings').not.toExist();
  },
});
