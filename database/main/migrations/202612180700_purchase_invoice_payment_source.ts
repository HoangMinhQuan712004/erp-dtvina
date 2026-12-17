import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * "Trả tiền luôn" on a purchase invoice says where the money comes from in one choice (`cash` or a bank account id), as a
 * payment entry does, so that Mua hàng offers it with Kế toán off; the cash or bank ledger account follows from it.
 * A new nullable column: no stored row is rewritten.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612180700_purchase_invoice_payment_source',
  async up({ builder }) {
    await builder.alterCollection('purchaseInvoices', (c) => {
      c.string('paymentSource', { length: 64 }).nullable();
    });
  },
  async down({ builder }) {
    await builder.alterCollection('purchaseInvoices', (c) => {
      c.dropFields('paymentSource');
    });
  },
});

export default migration;
