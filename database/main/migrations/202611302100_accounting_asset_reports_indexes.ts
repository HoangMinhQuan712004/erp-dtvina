import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * B20-R: the three asset reports (`server/accounting/reports/assets.ts`) read the ledger lines that name a card
 * (`against_voucher_type = 'asset'`, `against_voucher` = the card) by card, account and day. The index holds only those live
 * lines, so it stays small however large the ledger grows, and it serves the depreciation ledger, the register's depreciated
 * amount and the balances report alike. `IF NOT EXISTS`, so a database that has it is not an error.
 */
const INDEX = 'gle_asset_card';

const migration: MigrationDefinition = defineMigration({
  name: '202611302100_accounting_asset_reports_indexes',
  async up({ connection }) {
    const knex = await connection.client<Knex>();
    await knex.raw(
      `CREATE INDEX IF NOT EXISTS ${INDEX} ON gl_entries (against_voucher, account, posting_date) WHERE against_voucher_type = 'asset' AND is_cancelled = false`,
    );
  },
  async down({ connection }) {
    const knex = await connection.client<Knex>();
    await knex.raw(`DROP INDEX IF EXISTS ${INDEX}`);
  },
});

export default migration;
