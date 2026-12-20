import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  // The `user` table the earlier foreign currency migration and this one look at.
  {
    packageName: '@nocobase/app-plugin-authentication',
    directory: path.resolve(
      import.meta.dirname,
      '../../node_modules/@nocobase/app-plugin-authentication/dist/database/migrations',
    ),
  },
  {
    packageName: 'feature-toggles-enabled-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const stored = async (connection: {
  query: {
    selectFrom: (table: string) => {
      selectAll: () => {
        execute: <T>() => Promise<T[]>;
      };
    };
  };
}) =>
  (
    await connection.query.selectFrom('featureToggles').selectAll().execute<{
      disabled: string;
      enabled?: string;
      version: number | string;
    }>()
  )[0];

// "Mặc định tắt": the column that keeps the keys switched on. foreignCurrency was off in this row, which is now the resting
// state, so it leaves `disabled`; the other key stays.
describeMigration('202612220140_feature_toggles_enabled', {
  sources,
  before: async ({ connection }) => {
    await connection.query
      .deleteFrom('featureToggles')
      .where('id', '=', 'main')
      .execute();
    await connection.query
      .insertInto('featureToggles')
      .values({
        id: 'main',
        disabled: JSON.stringify(['foreignCurrency', 'stock']),
        version: 4,
        updatedAt: new Date(),
      })
      .execute();
  },
  up: async ({ connection, expectCollection }) => {
    await expectCollection('featureToggles').toHaveField('enabled');
    const row = await stored(connection);
    expect(JSON.parse(row!.disabled)).toEqual(['stock']);
    expect(JSON.parse(row!.enabled!)).toEqual([]);
    // Four to the 4 it had: up, the roll back, up again.
    expect(Number(row!.version)).toBeGreaterThan(4);
  },
  down: async ({ connection }) => {
    // Its old meaning back: off is written down, and the column goes.
    const row = await stored(connection);
    expect(JSON.parse(row!.disabled).sort()).toEqual(
      ['foreignCurrency', 'stock'].sort(),
    );
    expect(row).not.toHaveProperty('enabled');
  },
});
