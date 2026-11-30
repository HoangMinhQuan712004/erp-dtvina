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
    packageName: 'custom-reports-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const now = new Date();
const settings = (tableId: string, config: unknown) => ({
  userId: 'u1',
  tableId,
  config: JSON.stringify(config),
  updatedAt: now,
});

// F117: ERPNext keeps no filters per person for a script report; the per-person saved filters of the report screens go (only the `views`
// key), the other column settings stay, and a table whose settings were only views is deleted. The table of Custom Reports is made.
describeMigration('202611302970_accounting_custom_reports', {
  sources,
  before: async ({ connection }) => {
    await connection.query
      .insertInto('userTableSettings')
      .values([
        settings('accounting.reports.dayBook.views', {
          views: [{ id: 'a', name: 'x', query: 'q=1' }],
        }),
        settings('accounting.reports.aging.receivable.views', {
          hidden: ['remarks'],
          views: [{ id: 'b', name: 'y', query: 'q=2' }],
        }),
        settings('accounting.reports.dayBook', { hidden: ['account'] }),
        settings('settings.users', { views: [{ id: 'c', name: 'z', query: '' }] }),
      ])
      .execute();
  },
  up: async ({ connection, expectCollection }) => {
    await expectCollection('accountingCustomReports').toExist();
    await expectCollection('accountingCustomReports').toHaveIndex(['name'], {
      unique: true,
    });
    const rows = await connection.query
      .selectFrom('userTableSettings')
      .select(['tableId', 'config'])
      .execute();
    const byId = new Map(
      rows.map((row) => [
        row.tableId,
        typeof row.config === 'string' ? JSON.parse(row.config) : row.config,
      ]),
    );
    expect(byId.has('accounting.reports.dayBook.views')).toBe(false);
    expect(byId.get('accounting.reports.aging.receivable.views')).toEqual({
      hidden: ['remarks'],
    });
    expect(byId.get('accounting.reports.dayBook')).toEqual({
      hidden: ['account'],
    });
    // A list that is not a report keeps its saved filters.
    expect(byId.get('settings.users')).toEqual({
      views: [{ id: 'c', name: 'z', query: '' }],
    });
  },
  down: async ({ expectCollection }) => {
    await expectCollection('accountingCustomReports').not.toExist();
  },
});
