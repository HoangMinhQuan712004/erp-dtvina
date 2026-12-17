/**
 * The part of a receipt's goods, in the order's currency, that money paid in advance covered: the next receipts of the
 * order take only what is left of the advance (docs/design/mua-hang-fields/dot-1-don-va-nhan.md, mục 5.4).
 */
import { defineMigration, type MigrationDefinition } from '@nocobase/db';

const migration: MigrationDefinition = defineMigration({
  name: '202612170800_purchase_receipt_advance',
  async up({ builder }) {
    await builder.alterCollection('purchaseReceipts', (c) => {
      c.decimal('advanceAmount', { precision: 21, scale: 9 }).nullable();
    });
  },
  async down({ builder }) {
    await builder.alterCollection('purchaseReceipts', (c) => {
      c.dropFields('advanceAmount');
    });
  },
});

export default migration;
