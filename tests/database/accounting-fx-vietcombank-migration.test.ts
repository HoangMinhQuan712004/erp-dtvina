import path from 'node:path';
import type { DatabaseConnection, MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-fx-vietcombank-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const settings = (connection: DatabaseConnection) =>
  connection.query
    .selectFrom('currencyExchangeSettings')
    .selectAll()
    .where('id', '=', 'main')
    .executeTakeFirstOrThrow<Record<string, unknown>>();

// A source nobody saved becomes Vietcombank, switched on; `down` gives the seeded one back.
describeMigration('202612170300_fx_vietcombank', {
  sources,
  up: async ({ connection, expectCollection }) => {
    for (const field of ['fetchClaimedAt', 'lastFetchAt', 'lastFetchError'])
      await expectCollection('currencyExchangeSettings').toHaveField(field);
    const row = await settings(connection);
    expect(row.serviceProvider).toBe('Vietcombank');
    expect(Boolean(row.disabled)).toBe(false);
  },
  down: async ({ connection }) => {
    const row = await settings(connection);
    expect(row.serviceProvider).toBe('frankfurter.dev');
    expect(Boolean(row.disabled)).toBe(true);
    expect(row).not.toHaveProperty('lastFetchAt');
  },
});

// A company that saved the page keeps what it chose.
describeMigration('202612170300_fx_vietcombank', {
  sources,
  before: async ({ connection }) => {
    await connection.query
      .updateTable('currencyExchangeSettings')
      .set({ updatedById: 'someone' })
      .where('id', '=', 'main')
      .execute();
  },
  up: async ({ connection }) => {
    const row = await settings(connection);
    expect(row.serviceProvider).toBe('frankfurter.dev');
    expect(Boolean(row.disabled)).toBe(true);
  },
  down: async ({ connection }) => {
    expect((await settings(connection)).serviceProvider).toBe(
      'frankfurter.dev',
    );
  },
});
