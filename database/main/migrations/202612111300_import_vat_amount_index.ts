import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The purchase list filters on the import VAT of a row: the warning of the 01/GTGT opens the invoices of imported goods that
 * still have import VAT to pay, so an invoice that is not subject to VAT stays out. A column a list filters on is indexed.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612111300_import_vat_amount_index',
  async up({ builder }) {
    await builder.alterCollection('purchaseInvoiceItems', (c) => {
      c.index(['importVatAmount'], {
        name: 'ix_purchase_invoice_items_import_vat_amount',
      });
    });
  },
  async down({ builder }) {
    await builder.alterCollection('purchaseInvoiceItems', (c) => {
      c.dropIndex('ix_purchase_invoice_items_import_vat_amount');
    });
  },
});

export default migration;
