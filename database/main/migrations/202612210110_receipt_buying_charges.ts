import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';

/**
 * Chi phí gõ thẳng trên phiếu nhận (dot-4 mục 2.5): the charge lines, how they are split, and each line's share. New
 * tables and nullable columns only: no stored row is rewritten.
 */
const MONEY = { precision: 21, scale: 9 } as const;
const money = (c: CollectionDefinitionBuilder, name: string): void => {
  c.decimal(name, MONEY).nullable();
};

const migration: MigrationDefinition = defineMigration({
  name: '202612210110_receipt_buying_charges',
  async up({ builder }) {
    await builder.createCollection('purchaseReceiptCharges', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('chargeType', { length: 32 }).nullable();
      c.string('description', { length: 255 }).nullable();
      c.string('supplier', { length: 64 }).nullable();
      c.string('payeeName', { length: 255 }).nullable();
      c.string('paymentSource', { length: 64 }).nullable();
      money(c, 'amount');
      c.string('creditAccount', { length: 64 }).nullable();
      c.string('paymentNumber', { length: 64 }).nullable();
      c.primary('id', { name: 'pk_purchase_receipt_charges' });
      c.index(['documentId'], {
        name: 'ix_purchase_receipt_charges_document',
      });
      c.index(['supplier'], { name: 'ix_purchase_receipt_charges_supplier' });
    });
    await builder.alterCollection('purchaseReceipts', (c) => {
      c.string('chargeDistributeBy', { length: 16 }).nullable();
      c.boolean('cashConfirmed').nullable();
      c.hasMany('charges', 'purchaseReceiptCharges', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
    });
    await builder.alterCollection('purchaseReceiptItems', (c) => {
      money(c, 'landedCharge');
      c.text('chargeShares').nullable();
    });
  },
  async down({ builder }) {
    await builder.alterCollection('purchaseReceiptItems', (c) => {
      c.dropFields('landedCharge', 'chargeShares');
    });
    await builder.alterCollection('purchaseReceipts', (c) => {
      c.dropFields('charges', 'chargeDistributeBy', 'cashConfirmed');
    });
    await builder.dropCollection('purchaseReceiptCharges');
  },
});

export default migration;
