import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';

/**
 * Step B12 of the accounting completion plan, tax part (docs/design/accounting-completion-plan.md; docs/design/accounting-fields/
 * gd2-so-ky-chieu.md, sections 4.1 to 4.3 and 11.1): the tax category, the tax rule that picks a taxes and charges template, and the
 * `taxCategory` column on the parties, the two invoices and the two taxes and charges templates.
 *
 * - `taxCategories` (catalog: `name` is ERPNext's `title`, the key; `active` is `disabled` the other way round).
 * - `taxRules` (catalog: ERPNext names it `ACC-TAX-RULE-.YYYY.-.#####`, the number is the record's `code`). The fields of 4.2 that are
 *   marked 2: `taxType`, the two templates, `customer`, `supplier`, `item`, `taxCategory`, the two groups, `itemGroup`, the dates and
 *   the priority. Not made: the ten billing and shipping address fields and `use_for_shopping_cart` (Không làm: erp2 has no Address
 *   doctype and no shopping cart) and `company` (one company). `name` is a label the rule makes; it is not unique.
 * - `taxCategory` on `customers`, `suppliers`, `salesInvoices`, `purchaseInvoices`, `salesTaxesAndChargesTemplates` and
 *   `purchaseTaxesAndChargesTemplates` (khai-bao.md and hoa-don.md mark each of them stage 2).
 *
 * Nothing has a foreign key (the framework's convention). Self-contained: every field is written out, never imported from the
 * declarations. `down` drops what `up` made.
 */

const catalogColumns = (c: CollectionDefinitionBuilder): void => {
  c.string('id', { length: 64 }).notNull();
  c.string('code', { length: 100 }).nullable();
  c.boolean('active').notNull().defaultTo(true);
  c.string('ownerId', { length: 64 }).nullable();
  c.string('createdById', { length: 64 }).nullable();
  c.string('updatedById', { length: 64 }).nullable();
  c.text('searchText').nullable();
  c.datetime('createdAt').notNull();
  c.datetime('updatedAt').notNull();
  c.string('name', { length: 255 }).notNull();
};

const WITH_CATEGORY = [
  'customers',
  'suppliers',
  'salesInvoices',
  'purchaseInvoices',
  'salesTaxesAndChargesTemplates',
  'purchaseTaxesAndChargesTemplates',
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202611291300_accounting_tax_rules',
  async up({ builder }) {
    await builder.createCollection('taxCategories', (c) => {
      catalogColumns(c);
      c.primary('id', { name: 'pk_tax_categories' });
      c.index(['createdAt', 'id'], { name: 'ix_tax_categories_created' });
      c.unique(['code'], { name: 'uq_tax_categories_code' });
      c.unique(['name'], { name: 'uq_tax_categories_name' });
      c.index(['active'], { name: 'ix_tax_categories_active' });
      c.index(['ownerId'], { name: 'ix_tax_categories_owner' });
    });
    await builder.createCollection('taxRules', (c) => {
      catalogColumns(c);
      c.string('taxType', { length: 16 }).notNull().defaultTo('sales');
      c.string('salesTaxTemplate', { length: 64 }).nullable();
      c.string('purchaseTaxTemplate', { length: 64 }).nullable();
      c.string('customer', { length: 64 }).nullable();
      c.string('supplier', { length: 64 }).nullable();
      c.string('item', { length: 64 }).nullable();
      c.string('taxCategory', { length: 64 }).nullable();
      c.string('customerGroup', { length: 64 }).nullable();
      c.string('supplierGroup', { length: 64 }).nullable();
      c.string('itemGroup', { length: 64 }).nullable();
      c.date('fromDate').nullable();
      c.date('toDate').nullable();
      c.integer('priority').notNull().defaultTo(1);
      c.primary('id', { name: 'pk_tax_rules' });
      c.index(['createdAt', 'id'], { name: 'ix_tax_rules_created' });
      c.unique(['code'], { name: 'uq_tax_rules_code' });
      c.index(['active'], { name: 'ix_tax_rules_active' });
      c.index(['ownerId'], { name: 'ix_tax_rules_owner' });
      // `get_tax_template` reads the rules of one type; `validate_filters` looks for the rules with the same conditions.
      c.index(['taxType', 'active'], { name: 'ix_tax_rules_type' });
      c.index(['taxCategory'], { name: 'ix_tax_rules_tax_category' });
      c.index(['customer'], { name: 'ix_tax_rules_customer' });
      c.index(['supplier'], { name: 'ix_tax_rules_supplier' });
    });
    for (const table of WITH_CATEGORY)
      await builder.alterCollection(table, (c) => {
        c.string('taxCategory', { length: 64 }).nullable();
      });
  },
  async down({ builder }) {
    for (const table of [...WITH_CATEGORY].reverse())
      await builder.alterCollection(table, (c) => {
        c.dropFields('taxCategory');
      });
    await builder.dropCollection('taxRules');
    await builder.dropCollection('taxCategories');
  },
});

export default migration;
