import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * R9, the Day Book (`server/accounting/reports/audit-books.ts`) lists whole vouchers in the order of the day: the live lines
 * grouped by posting date, voucher type and voucher number, in that order, a page at a time. Without an index in that order the
 * page grouped every line of the period (60.000 lines: 180 ms on PostgreSQL) to keep the first hundred; with it the grouping
 * runs on the index order and stops after the page. The index holds only the live lines (`is_cancelled = false`), as the report
 * reads only those. `IF NOT EXISTS`, so a database that has it is not an error.
 */
const INDEX = 'gle_day_book';

const migration: MigrationDefinition = defineMigration({
  name: '202612040100_accounting_day_book_index',
  async up({ connection }) {
    const knex = await connection.client<Knex>();
    await knex.raw(
      `CREATE INDEX IF NOT EXISTS ${INDEX} ON gl_entries (posting_date, voucher_type, voucher_no) WHERE is_cancelled = false`,
    );
  },
  async down({ connection }) {
    const knex = await connection.client<Knex>();
    await knex.raw(`DROP INDEX IF EXISTS ${INDEX}`);
  },
});

export default migration;
