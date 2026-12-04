import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';
import type { Knex } from 'knex';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-day-book-index-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

async function names(knex: Knex, dialect: string): Promise<Set<string>> {
  const found =
    dialect === 'postgres'
      ? (
          (await knex.raw(
            'SELECT indexname AS name FROM pg_indexes WHERE schemaname = current_schema()',
          )) as { rows: { name: string }[] }
        ).rows
      : ((await knex.raw(
          "SELECT name FROM sqlite_master WHERE type = 'index'",
        )) as { name: string }[]);
  return new Set(found.map((row) => row.name));
}

// The Day Book index: the live ledger lines in the order of the day (date, voucher type, voucher number).
describeMigration('202612040100_accounting_day_book_index', {
  sources,
  up: async ({ connection }) => {
    const knex = await connection.client<Knex>();
    expect((await names(knex, connection.dialect)).has('gle_day_book')).toBe(true);
  },
  down: async ({ connection }) => {
    const knex = await connection.client<Knex>();
    expect((await names(knex, connection.dialect)).has('gle_day_book')).toBe(false);
  },
});
