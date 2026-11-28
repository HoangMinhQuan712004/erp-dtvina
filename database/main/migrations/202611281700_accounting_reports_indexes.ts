import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Step B9 of the accounting plan (docs/design/accounting-plan.md; `.agents/rules/accounting.md`, "B9"): the indexes the reports read
 * by, over the live (not cancelled) lines of the two ledgers. A page of the general ledger is sorted by
 * `(posting_date, COALESCE(voucher_number, voucher_no), sort, id)` and continues from the last row it showed as a row value, so an
 * index on the same expressions answers a page by reading 200 index entries, whatever the size of the ledger.
 *
 * - `gle_report_order`: the ledger without an account or a party (the books of a period).
 * - `gle_report_account_order`: the ledger of one account.
 * - `gle_report_party_order`: the ledger of one party.
 * - `gle_report_opening`: the lines flagged as opening entries, which the opening of a report counts apart.
 * - `ple_report_account_party`: the ageing, which reads one account's lines by party and date.
 *
 * Partial indexes and indexes on an expression are the same text on SQLite (3.9 and later) and PostgreSQL. Self-contained: no
 * definition is imported.
 */
const INDEXES: readonly { name: string; table: string; on: string; where: string }[] = [
  {
    name: 'gle_report_order',
    table: 'gl_entries',
    on: 'posting_date, COALESCE(voucher_number, voucher_no), sort, id',
    where: 'is_cancelled = false',
  },
  {
    name: 'gle_report_account_order',
    table: 'gl_entries',
    on: 'account, posting_date, COALESCE(voucher_number, voucher_no), sort, id',
    where: 'is_cancelled = false',
  },
  {
    name: 'gle_report_party_order',
    table: 'gl_entries',
    on: 'party, posting_date, COALESCE(voucher_number, voucher_no), sort, id',
    where: 'is_cancelled = false AND party IS NOT NULL',
  },
  {
    name: 'gle_report_opening',
    table: 'gl_entries',
    on: 'account, posting_date',
    where: 'is_opening = true AND is_cancelled = false',
  },
  {
    name: 'ple_report_account_party',
    table: 'payment_ledger_entries',
    on: 'account, party, posting_date',
    where: 'delinked = false',
  },
];

const migration: MigrationDefinition = defineMigration({
  name: '202611281700_accounting_reports_indexes',
  async up({ connection }) {
    const knex = await connection.client<Knex>();
    for (const index of INDEXES)
      await knex.raw(
        `CREATE INDEX IF NOT EXISTS ${index.name} ON ${index.table} (${index.on}) WHERE ${index.where}`,
      );
  },
  async down({ connection }) {
    const knex = await connection.client<Knex>();
    for (const index of [...INDEXES].reverse())
      await knex.raw(`DROP INDEX IF EXISTS ${index.name}`);
  },
});

export default migration;
