import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/** Deleting a bank account looks up the revaluation rows that name it (documents-indexes). */
const migration: MigrationDefinition = defineMigration({
  name: '202612170810_revaluation_bank_account_index',
  async up({ builder }) {
    await builder.alterCollection('exchangeRateRevaluationAccounts', (c) => {
      c.index(['bankAccount'], { name: 'ix_revaluation_rows_bank_account' });
    });
  },
  async down({ builder }) {
    await builder.alterCollection('exchangeRateRevaluationAccounts', (c) => {
      c.dropIndex('ix_revaluation_rows_bank_account');
    });
  },
});

export default migration;
