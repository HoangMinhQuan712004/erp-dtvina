import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * B16 part 2 (docs/design/accounting-fields/gd2-bao-cao.md 7.4 and the coordinator's decisions 1 and 2 of 2026-11-29), the VAT return
 * 01/GTGT:
 *
 * - `purchaseInvoiceTaxes.vatDeductible` (default true): the tax lines of a purchase invoice that may be deducted. A line set to false
 *   (a car over the limit, an expense that is not valid) is left out of [25]. The same column on the rows of a purchase tax template
 *   (`purchaseTaxesAndCharges`) so a template can carry it onto the invoice. Existing rows take the default, so every old figure holds.
 * - `purchaseInvoices.isImport` (default false): the invoice is for imported goods, for [23a] and [24a].
 *
 * The new `vatKind` value `outOfScope` needs no change here: the column `item_tax_templates.vat_kind` is a string(16). The locked return
 * is a row of `accounting_report_runs` (`report = 'vatReturn'`, `manual` holds the entries), a table of B16 part 1.
 *
 * Self-contained: the collections and the names are written out; `down` drops what `up` made and nothing else.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611292340_accounting_vat_return',
  async up({ builder }) {
    await builder.alterCollection('purchaseInvoiceTaxes', (c) => {
      c.boolean('vatDeductible').notNull().defaultTo(true);
    });
    await builder.alterCollection('purchaseTaxesAndCharges', (c) => {
      c.boolean('vatDeductible').notNull().defaultTo(true);
    });
    await builder.alterCollection('purchaseInvoices', (c) => {
      c.boolean('isImport').notNull().defaultTo(false);
      c.index(['isImport'], { name: 'ix_purchase_invoices_is_import' });
    });
  },
  async down({ builder }) {
    await builder.alterCollection('purchaseInvoices', (c) => {
      c.dropIndex('ix_purchase_invoices_is_import');
    });
    await builder.alterCollection('purchaseInvoices', (c) => {
      c.dropFields('isImport');
    });
    await builder.alterCollection('purchaseTaxesAndCharges', (c) => {
      c.dropFields('vatDeductible');
    });
    await builder.alterCollection('purchaseInvoiceTaxes', (c) => {
      c.dropFields('vatDeductible');
    });
  },
});

export default migration;
