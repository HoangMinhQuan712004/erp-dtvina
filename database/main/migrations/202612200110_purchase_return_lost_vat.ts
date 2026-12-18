import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The tax of the returned goods that a cash payment had already made a cost: the VAT return counted it off with the
 * payment, so the return of the goods gives it back.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612200110_purchase_return_lost_vat',
  async up({ builder }) {
    await builder.alterCollection('purchaseInvoices', (c) => {
      c.decimal('returnLostVat', { precision: 21, scale: 9 }).nullable();
    });
  },
  async down({ builder }) {
    await builder.alterCollection('purchaseInvoices', (c) => {
      c.dropFields('returnLostVat');
    });
  },
});

export default migration;
