import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * The default method of valuation is kept on the company (what the ledger reads) and on Stock Settings (what the screen shows),
 * and nothing kept the two in step until now. With stock rows written, the company's is the one they were valued by, so the screen
 * takes it; without rows, what somebody chose on the screen is what they meant, so the company takes it.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612162300_default_valuation_method',
  async up({ connection }) {
    const knex = await connection.client<Knex>();
    const company = await knex<{ id: string; valuation_method: string }>(
      'companies',
    )
      .where('id', 'main')
      .first('valuation_method');
    const settings = await knex<{ id: string; valuation_method: string | null }>(
      'stock_settings',
    )
      .where('id', 'main')
      .first('valuation_method');
    if (!company || !settings) return;
    if (await knex('stock_ledger_entries').first('id'))
      await knex('stock_settings')
        .where('id', 'main')
        .update({ valuation_method: company.valuation_method });
    else if (settings.valuation_method)
      await knex('companies')
        .where('id', 'main')
        .update({ valuation_method: settings.valuation_method });
  },
  // The values before are not kept: the two columns agreeing is valid for the older code too.
  async down() {},
});

export default migration;
