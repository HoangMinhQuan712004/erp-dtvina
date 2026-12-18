import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The day an owed charge is due, fixed when its voucher is confirmed: the supplier's payment terms may change later, and a
 * repost must give the same entries. Nullable columns only; a charge confirmed before has its posting date.
 */
const TABLES = ['purchaseReceiptCharges', 'landedCostCharges'] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612210150_buying_charge_due_dates',
  async up({ builder }) {
    for (const table of TABLES)
      await builder.alterCollection(table, (c) => {
        c.date('dueDate').nullable();
      });
  },
  async down({ builder }) {
    for (const table of [...TABLES].reverse())
      await builder.alterCollection(table, (c) => {
        c.dropFields('dueDate');
      });
  },
});
export default migration;
