import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * What `tests/server/documents-indexes.test.ts` found missing after the migrations of 2026-11-30 and 2026-12-01; the earlier ones are
 * applied and stay as they are.
 * - The `project` column of the rows of a sales and of a purchase tax template (`sales_taxes_and_charges.json`; made by
 *   `202611302500_accounting_add_e4_catalog_fields` with no index) is a link a list filters by and deleting a project looks up: an index.
 * - `processSubscriptions.subscription` (`202611302720_accounting_process_subscription`) is a catalog column: the relation
 *   `subscriptionRecord` the list sorts it through.
 * Self-contained. `down` drops what `up` made.
 */
const TAX_ROW_TABLES = [
  ['salesTaxesAndCharges', 'ix_sales_taxes_and_charges_project'],
  ['purchaseTaxesAndCharges', 'ix_purchase_taxes_and_charges_project'],
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612010700_registry_index_gaps',
  async up({ builder }) {
    for (const [table, name] of TAX_ROW_TABLES)
      await builder.alterCollection(table, (c) => {
        c.index(['project'], { name });
      });
    await builder.alterCollection('processSubscriptions', (c) => {
      c.belongsTo('subscriptionRecord', 'subscriptions', {
        foreignKey: 'subscription',
        targetKey: 'id',
        constraints: false,
      });
    });
  },
  async down({ builder }) {
    await builder.alterCollection('processSubscriptions', (c) => {
      c.dropFields('subscriptionRecord');
    });
    for (const [table, name] of TAX_ROW_TABLES)
      await builder.alterCollection(table, (c) => {
        c.dropIndex(name);
      });
  },
});

export default migration;
