import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * A payment slip made by a confirmation keeps its number on the charge line, and every number typed by hand on a payment
 * entry is checked against them: found by index. No stored row is changed.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612210120_payment_slip_number_indexes',
  async up({ builder }) {
    await builder.alterCollection('landedCostCharges', (c) => {
      c.index(['paymentNumber'], { name: 'ix_landed_cost_charges_slip' });
    });
    await builder.alterCollection('purchaseReceiptCharges', (c) => {
      c.index(['paymentNumber'], { name: 'ix_purchase_receipt_charges_slip' });
    });
  },
  async down({ builder }) {
    await builder.alterCollection('purchaseReceiptCharges', (c) => {
      c.dropIndex('ix_purchase_receipt_charges_slip');
    });
    await builder.alterCollection('landedCostCharges', (c) => {
      c.dropIndex('ix_landed_cost_charges_slip');
    });
  },
});
export default migration;
