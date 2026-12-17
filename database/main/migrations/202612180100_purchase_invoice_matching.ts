import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';

/**
 * The purchase invoice joins the orders and the receipts (docs/design/mua-hang-fields/dot-2-hoa-don-va-tra-tien.md 1.1 and
 * 1.2, and the coordinator's decisions there): goods received with the invoice, what is matched to a receipt, what is still
 * on its way, a supplier's adjusting invoice. Columns marked "captured" are written when the invoice is approved, so that a
 * ledger built again reads the same. The company's VAT method (decision 11) is `companies.vatMethod`: `deduction` for
 * every company that exists. Nullable or defaulted columns only: no row is rewritten.
 */
const MONEY = { precision: 21, scale: 9 } as const;
const money = (c: CollectionDefinitionBuilder, name: string): void => {
  c.decimal(name, MONEY).nullable();
};
const HEAD = [
  'updateStock',
  'setWarehouse',
  'progressReceived',
  'awaitingAdjustment',
  'isSupplierAdjustment',
  'goodsCaptured',
  'vatDirect',
] as const;
const LINE = [
  'purchaseOrder',
  'purchaseOrderItem',
  'purchaseReceipt',
  'purchaseReceiptItem',
  'warehouse',
  'batchNo',
  'documentQty',
  'rejectedQty',
  'rejectedReason',
  'surplusQty',
  'surplusHandling',
  'missingHandling',
  'orderRate',
  'matchedQty',
  'provisionalAmount',
  'provisionalDocAmount',
  'missingQty',
  'awaitingQty',
  'taxShares',
  'stockSpread',
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612180100_purchase_invoice_matching',
  async up({ builder }) {
    await builder.alterCollection('purchaseInvoices', (c) => {
      c.boolean('updateStock').notNull().defaultTo(false);
      c.string('setWarehouse', { length: 64 }).nullable();
      c.decimal('progressReceived', { precision: 7, scale: 2 }).nullable();
      c.boolean('awaitingAdjustment').notNull().defaultTo(false);
      c.boolean('isSupplierAdjustment').notNull().defaultTo(false);
      c.boolean('goodsCaptured').notNull().defaultTo(false);
      c.boolean('vatDirect').notNull().defaultTo(false);
      c.index(['progressReceived'], { name: 'ix_purchase_invoices_received' });
      c.index(['setWarehouse'], {
        name: 'ix_purchase_invoices_set_warehouse',
      });
      c.index(['awaitingAdjustment'], {
        name: 'ix_purchase_invoices_awaiting_adjustment',
      });
    });
    await builder.alterCollection('purchaseInvoiceItems', (c) => {
      c.string('purchaseOrder', { length: 64 }).nullable();
      c.string('purchaseOrderItem', { length: 64 }).nullable();
      c.string('purchaseReceipt', { length: 64 }).nullable();
      c.string('purchaseReceiptItem', { length: 64 }).nullable();
      c.string('warehouse', { length: 64 }).nullable();
      c.string('batchNo', { length: 140 }).nullable();
      money(c, 'documentQty');
      money(c, 'rejectedQty');
      c.string('rejectedReason', { length: 255 }).nullable();
      money(c, 'surplusQty');
      c.string('surplusHandling', { length: 32 }).nullable();
      c.string('missingHandling', { length: 32 }).nullable();
      money(c, 'orderRate');
      money(c, 'matchedQty');
      money(c, 'provisionalAmount');
      money(c, 'provisionalDocAmount');
      money(c, 'missingQty');
      money(c, 'awaitingQty');
      c.text('taxShares').nullable();
      c.text('stockSpread').nullable();
      c.index(['purchaseOrderItem'], {
        name: 'ix_purchase_invoice_items_order_item',
      });
      c.index(['purchaseReceiptItem'], {
        name: 'ix_purchase_invoice_items_receipt_item',
      });
      c.index(['awaitingQty'], { name: 'ix_purchase_invoice_items_awaiting' });
      c.index(['warehouse', 'documentId'], {
        name: 'ix_purchase_invoice_items_warehouse',
      });
    });
    // A receipt made from an invoice whose goods were on their way.
    await builder.alterCollection('purchaseReceiptItems', (c) => {
      money(c, 'transitAmount');
      c.text('taxShares').nullable();
    });
    await builder.alterCollection('companies', (c) => {
      c.string('vatMethod', { length: 16 }).notNull().defaultTo('deduction');
    });
  },
  async down({ builder }) {
    await builder.alterCollection('companies', (c) => {
      c.dropFields('vatMethod');
    });
    await builder.alterCollection('purchaseReceiptItems', (c) => {
      c.dropFields('transitAmount', 'taxShares');
    });
    // The indexes go first, on their own: dropping the columns in the same change would take them along.
    await builder.alterCollection('purchaseInvoiceItems', (c) => {
      c.dropIndex('ix_purchase_invoice_items_order_item');
      c.dropIndex('ix_purchase_invoice_items_receipt_item');
      c.dropIndex('ix_purchase_invoice_items_awaiting');
      c.dropIndex('ix_purchase_invoice_items_warehouse');
    });
    await builder.alterCollection('purchaseInvoiceItems', (c) => {
      c.dropFields(...LINE);
    });
    await builder.alterCollection('purchaseInvoices', (c) => {
      c.dropIndex('ix_purchase_invoices_received');
      c.dropIndex('ix_purchase_invoices_set_warehouse');
      c.dropIndex('ix_purchase_invoices_awaiting_adjustment');
    });
    await builder.alterCollection('purchaseInvoices', (c) => {
      c.dropFields(...HEAD);
    });
  },
});

export default migration;
