import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Foreign currency on debts and bank accounts (docs/design/ngoai-te.md, decisions 1, 4, 5):
 * - `bankAccounts.currency`: the currency of the deposit; empty is the company's (or its ledger account's);
 * - `glEntries.bankAccount`: the bank account a line of a deposit in another currency belongs to;
 * - `paymentEntries.partyCurrency`: the currency a payment is for when no voucher it names says it (an advance);
 * - the revaluation row's bank account, its "prepaid" mark and the part of a receivable already provided for.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612170800_debt_currency',
  async up({ builder }) {
    await builder.alterCollection('bankAccounts', (c) => {
      c.string('currency', { length: 8 }).nullable();
    });
    await builder.alterCollection('glEntries', (c) => {
      c.string('bankAccount', { length: 64 }).nullable();
    });
    await builder.alterCollection('paymentEntries', (c) => {
      c.string('partyCurrency', { length: 8 }).nullable();
    });
    await builder.alterCollection('exchangeRateRevaluationAccounts', (c) => {
      c.string('bankAccount', { length: 64 }).nullable();
      c.boolean('isAdvance').notNull().defaultTo(false);
      c.decimal('provisionedAmount', { precision: 21, scale: 6 }).nullable();
    });
  },
  async down({ builder }) {
    await builder.alterCollection('exchangeRateRevaluationAccounts', (c) => {
      c.dropFields('bankAccount', 'isAdvance', 'provisionedAmount');
    });
    await builder.alterCollection('paymentEntries', (c) => {
      c.dropFields('partyCurrency');
    });
    await builder.alterCollection('glEntries', (c) => {
      c.dropFields('bankAccount');
    });
    await builder.alterCollection('bankAccounts', (c) => {
      c.dropFields('currency');
    });
  },
});

export default migration;
