import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Step B6b of the accounting plan (docs/design/accounting-plan.md): the rounding method of Accounts Settings.
 *
 * ERPNext keeps it in System Settings (`rounding_method`), erp2 has no such page, so it is a column of the one `accountSettings`
 * row: `bankers` (Banker's Rounding, the half goes to the even digit, ERPNext's own default) or `commercial` (the half goes up,
 * away from zero). The money of the invoices is rounded by it (`@erp2/accounting-calc`). A row that exists keeps ERPNext's
 * default, so numbers do not change under anyone.
 *
 * Self-contained: the column is written out here. `down` drops exactly it.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611281200_accounting_rounding_method',
  async up({ builder }) {
    await builder.alterCollection('accountSettings', (c) => {
      c.string('roundingMethod', { length: 16 }).notNull().defaultTo('bankers');
    });
  },
  async down({ builder }) {
    await builder.alterCollection('accountSettings', (c) => {
      c.dropFields('roundingMethod');
    });
  },
});

export default migration;
