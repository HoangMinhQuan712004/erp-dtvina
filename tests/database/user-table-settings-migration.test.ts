import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'table-settings-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// Each person's column settings of each table (server/providers/table-settings.ts).
describeMigration('202611211100_create_user_table_settings', {
  sources,
  up: async ({ connection, expectCollection }) => {
    const settings = await expectCollection('userTableSettings').toExist();
    expect(settings.primaryKey).toEqual(['userId', 'tableId']);
    const row = {
      userId: 'u1',
      tableId: 'settings.users',
      config: JSON.stringify({ hidden: ['email'] }),
      updatedAt: new Date(),
    };
    await connection.query
      .insertInto('userTableSettings')
      .values(row)
      .execute();
    await connection.query
      .insertInto('userTableSettings')
      .values({ ...row, userId: 'u2' })
      .execute();
    // One row per person and table.
    await expect(
      connection.query.insertInto('userTableSettings').values(row).execute(),
    ).rejects.toThrow();
  },
  down: async ({ expectCollection }) => {
    await expectCollection('userTableSettings').not.toExist();
  },
});
