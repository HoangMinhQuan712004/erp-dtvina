import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Accounting audit A, item A2: `enable_discount_accounting` of ERPNext's Selling Settings.
 *
 * ERPNext keeps it in Selling Settings; erp2 has no such page, so it is a check of the one `accountSettings` row (the same
 * choice the rounding method made). Off by default, as in ERPNext: a row that exists keeps booking discounts the way it did.
 * Only the sales invoice reads it (ERPNext's purchase invoice has no discount account and no such setting).
 *
 * Self-contained: the column is written out here. `down` drops exactly it.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611291000_accounting_discount_accounting',
  async up({ builder }) {
    await builder.alterCollection('accountSettings', (c) => {
      c.boolean('enableDiscountAccounting').notNull().defaultTo(false);
    });
  },
  async down({ builder }) {
    await builder.alterCollection('accountSettings', (c) => {
      c.dropFields('enableDiscountAccounting');
    });
  },
});

export default migration;
