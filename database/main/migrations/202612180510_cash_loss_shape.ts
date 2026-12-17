import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The cash rule of buying (docs/design/mua-hang.md 3.7):
 *
 * - `purchaseCashLosses.shape`: what had arrived by later receipts when the row was written, so it is written again when
 *   more arrives;
 * - `purchaseInvoices.cashConfirmed`: the person accepted that paying at once in cash loses the tax.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612180510_cash_loss_shape',
  async up({ builder }) {
    await builder.alterCollection('purchaseCashLosses', (c) => {
      c.text('shape').nullable();
    });
    await builder.alterCollection('purchaseInvoices', (c) => {
      c.boolean('cashConfirmed').notNull().defaultTo(false);
    });
  },
  async down({ builder }) {
    await builder.alterCollection('purchaseInvoices', (c) => {
      c.dropFields('cashConfirmed');
    });
    await builder.alterCollection('purchaseCashLosses', (c) => {
      c.dropFields('shape');
    });
  },
});

export default migration;
