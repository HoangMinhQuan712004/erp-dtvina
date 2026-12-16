import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * K3, the reports of the stock (Sổ kho, Tồn kho, the home of Kho; docs/design/kho-ui.md, mục 3 đến 5).
 *
 * `ix_stock_ledger_entries_provisional`: the live rows that still carry a provisional price, by day. Every report asks "which pairs hold a
 * provisional price" and the home asks "which is the oldest day that does"; the rows are few (a price is settled when its month is
 * closed) so a partial index answers either without reading the ledger, however large it is.
 *
 * `ix_stock_ledger_entries_live_date`: the live rows by day. Sổ kho counts the rows of its range (capped at 10.001) and reads a page of
 * them; without a day index a range holding a tenth of a 400.000-row ledger was a sequential scan for the count (measured 2026-12-16).
 *
 * Written out in full; `IF NOT EXISTS` so a database that has it is not an error.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612161930_stock_report_indexes',
  async up({ connection }) {
    const knex = await connection.client<Knex>();
    await knex.raw(
      'CREATE INDEX IF NOT EXISTS ix_stock_ledger_entries_provisional ON stock_ledger_entries (posting_date, item_code, warehouse) WHERE is_provisional_rate = true AND is_cancelled = false',
    );
    await knex.raw(
      'CREATE INDEX IF NOT EXISTS ix_stock_ledger_entries_live_date ON stock_ledger_entries (posting_date) WHERE is_cancelled = false',
    );
  },
  async down({ connection }) {
    const knex = await connection.client<Knex>();
    await knex.raw('DROP INDEX IF EXISTS ix_stock_ledger_entries_live_date');
    await knex.raw('DROP INDEX IF EXISTS ix_stock_ledger_entries_provisional');
  },
});

export default migration;
