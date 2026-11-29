import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Fix for B12 (`202611291300_accounting_tax_rules`, which is already applied and stays as it is): the `taxCategory` column of the
 * parties, the two invoices and the two taxes and charges templates is a catalog field, so the document registry expects an index
 * on it (deleting a tax category looks up every column naming it) and the `belongsTo` relation `taxCategoryRecord` that the list
 * sorts through (`tests/server/documents-indexes.test.ts`). B12 made the column only.
 *
 * Self-contained: the six tables and the names are written out. No foreign key (the framework's convention). `down` drops what `up`
 * made and nothing else.
 */
const TABLES: readonly { table: string; index: string }[] = [
  { table: 'customers', index: 'ix_customers_tax_category' },
  { table: 'suppliers', index: 'ix_suppliers_tax_category' },
  { table: 'salesInvoices', index: 'ix_sales_invoices_tax_category' },
  { table: 'purchaseInvoices', index: 'ix_purchase_invoices_tax_category' },
  {
    table: 'salesTaxesAndChargesTemplates',
    index: 'ix_sales_tax_templates_tax_category',
  },
  {
    table: 'purchaseTaxesAndChargesTemplates',
    index: 'ix_purchase_tax_templates_tax_category',
  },
];

const migration: MigrationDefinition = defineMigration({
  name: '202611292310_accounting_tax_category_links',
  async up({ builder }) {
    for (const { table, index } of TABLES)
      await builder.alterCollection(table, (c) => {
        c.index(['taxCategory'], { name: index });
        c.belongsTo('taxCategoryRecord', 'taxCategories', {
          foreignKey: 'taxCategory',
          targetKey: 'id',
          constraints: false,
        });
      });
  },
  async down({ builder }) {
    for (const { table, index } of [...TABLES].reverse())
      await builder.alterCollection(table, (c) => {
        c.dropIndex(index);
        c.dropFields('taxCategoryRecord');
      });
  },
});

export default migration;
