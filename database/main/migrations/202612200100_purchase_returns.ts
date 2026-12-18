import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Returns to a supplier (docs/design/mua-hang-fields/dot-4-tra-hang-va-chi-phi.md, mục 1 and 8): a goods receipt or a
 * purchase invoice with the return flag. The columns hold what the server keeps of a return, so that its entries are built
 * again the same. New nullable columns only: no stored row is rewritten.
 */
const MONEY = { precision: 21, scale: 9 } as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612200100_purchase_returns',
  async up({ builder }) {
    await builder.alterCollection('purchaseReceipts', (c) => {
      c.boolean('isReturn').nullable();
      c.string('returnAgainst', { length: 64 }).nullable();
      c.string('returnDocumentNo', { length: 140 }).nullable();
      c.string('collectedBy', { length: 140 }).nullable();
      c.decimal('progressReturned', { precision: 7, scale: 2 }).nullable();
      // What revaluations had added to the debt the return takes off (company currency).
      c.decimal('returnExchange', MONEY).nullable();
      c.index(['returnAgainst'], { name: 'pr_return_against' });
    });
    await builder.alterCollection('purchaseReceiptItems', (c) => {
      c.string('returnAgainstItem', { length: 64 }).nullable();
      c.string('returnReason', { length: 140 }).nullable();
      c.decimal('returnedQty', MONEY).nullable();
      // Of a return row: the part of a surplus of unknown cause, and what the stock ledger took out.
      c.decimal('returnSurplusAmount', MONEY).nullable();
      c.decimal('returnStockValue', MONEY).nullable();
      c.index(['returnAgainstItem'], { name: 'pri_return_item' });
    });
    await builder.alterCollection('purchaseInvoices', (c) => {
      c.string('returnDocumentNo', { length: 140 }).nullable();
      c.string('collectedBy', { length: 140 }).nullable();
      c.string('adjustmentBy', { length: 16 }).nullable();
      c.date('adjustmentReceivedDate').nullable();
      c.decimal('offsetAmount', MONEY).nullable();
      c.text('returnBooking').nullable();
      c.index(['adjustmentReceivedDate'], { name: 'pi_adjustment_date' });
    });
    await builder.alterCollection('purchaseInvoiceItems', (c) => {
      c.string('returnAgainstItem', { length: 64 }).nullable();
      c.string('returnReason', { length: 140 }).nullable();
      c.text('returnShares').nullable();
      c.index(['returnAgainstItem'], { name: 'pii_return_item' });
    });
  },
  async down({ builder }) {
    await builder.alterCollection('purchaseInvoiceItems', (c) => {
      c.dropIndex('pii_return_item');
    });
    await builder.alterCollection('purchaseInvoiceItems', (c) => {
      c.dropFields('returnAgainstItem', 'returnReason', 'returnShares');
    });
    await builder.alterCollection('purchaseInvoices', (c) => {
      c.dropIndex('pi_adjustment_date');
    });
    await builder.alterCollection('purchaseInvoices', (c) => {
      c.dropFields(
        'returnDocumentNo',
        'collectedBy',
        'adjustmentBy',
        'adjustmentReceivedDate',
        'offsetAmount',
        'returnBooking',
      );
    });
    await builder.alterCollection('purchaseReceiptItems', (c) => {
      c.dropIndex('pri_return_item');
    });
    await builder.alterCollection('purchaseReceiptItems', (c) => {
      c.dropFields(
        'returnAgainstItem',
        'returnReason',
        'returnedQty',
        'returnSurplusAmount',
        'returnStockValue',
      );
    });
    await builder.alterCollection('purchaseReceipts', (c) => {
      c.dropIndex('pr_return_against');
    });
    await builder.alterCollection('purchaseReceipts', (c) => {
      c.dropFields(
        'isReturn',
        'returnAgainst',
        'returnDocumentNo',
        'collectedBy',
        'progressReturned',
        'returnExchange',
      );
    });
  },
});

export default migration;
