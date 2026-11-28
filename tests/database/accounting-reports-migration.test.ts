import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-reports-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const NAMES = [
  'gle_report_account_order',
  'gle_report_opening',
  'gle_report_order',
  'gle_report_party_order',
  'ple_report_account_party',
];

/** The report indexes present: the same text on SQLite and PostgreSQL. */
async function reportIndexes(connection: {
  client<T>(): Promise<T>;
  dialect: string;
}): Promise<string[]> {
  const knex = await connection.client<Knex>();
  if (connection.dialect === 'postgres') {
    const result = await knex.raw(
      `SELECT indexname AS name FROM pg_indexes WHERE schemaname = current_schema() AND (indexname LIKE 'gle\\_report\\_%' OR indexname LIKE 'ple\\_report\\_%') ORDER BY indexname`,
    );
    return (result.rows as { name: string }[]).map((row) => row.name);
  }
  const rows = (await knex.raw(
    `SELECT name FROM sqlite_master WHERE type = 'index' AND (name LIKE 'gle\\_report\\_%' ESCAPE '\\' OR name LIKE 'ple\\_report\\_%' ESCAPE '\\') ORDER BY name`,
  )) as { name: string }[];
  return rows.map((row) => row.name);
}

// B9: the indexes the reports read by, over the live lines of the two ledgers; `down` takes only them away.
describeMigration('202611281700_accounting_reports_indexes', {
  sources,
  up: async ({ connection, expectCollection }) => {
    expect(await reportIndexes(connection)).toEqual(NAMES);
    await expectCollection('glEntries').toExist();
  },
  down: async ({ connection, expectCollection }) => {
    expect(await reportIndexes(connection)).toEqual([]);
    // The ledgers and their own indexes stay.
    await expectCollection('glEntries').toHaveIndex([
      'voucherType',
      'voucherNo',
    ]);
  },
});
