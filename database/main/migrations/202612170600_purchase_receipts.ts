import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Phiếu nhận hàng (docs/design/mua-hang-fields/dot-1-don-va-nhan.md): the header, its lines, the record of goods handed
 * back to the supplier, and the flag of a provisional payable on the payment ledger. Self-contained. No foreign keys.
 */
const MONEY = { precision: 21, scale: 9 } as const;
const money = (c: CollectionDefinitionBuilder, name: string): void => {
  c.decimal(name, MONEY).nullable();
};

const commonColumns = (c: CollectionDefinitionBuilder): void => {
  c.string('id', { length: 64 }).notNull();
  c.string('number', { length: 64 }).nullable();
  c.string('numberingSeriesId', { length: 64 }).nullable();
  c.string('referenceNo', { length: 100 }).nullable();
  c.string('unitId', { length: 64 }).nullable();
  c.string('status', { length: 32 }).notNull().defaultTo('draft');
  c.text('scopeUsers').nullable();
  c.text('scopeUnits').nullable();
  c.text('viewerUsers').nullable();
  c.text('approverUsers').nullable();
  c.text('workUnits').nullable();
  c.string('paramVersionId', { length: 64 }).nullable();
  c.integer('lifecycleVersion').nullable();
  c.datetimeTz('statusChangedAt').nullable();
  c.string('processDefinition', { length: 100 }).nullable();
  c.string('ownerId', { length: 64 }).nullable();
  c.string('createdById', { length: 64 }).nullable();
  c.string('updatedById', { length: 64 }).nullable();
  c.text('searchText').nullable();
  c.datetime('createdAt').notNull();
  c.datetime('updatedAt').notNull();
};

const commonIndexes = (
  c: CollectionDefinitionBuilder,
  table: string,
): void => {
  c.primary('id', { name: `pk_${table}` });
  c.index(['createdAt', 'id'], { name: `ix_${table}_created` });
  c.index(['status'], { name: `ix_${table}_status` });
  c.index(['number'], { name: `ix_${table}_number` });
  c.index(['ownerId'], { name: `ix_${table}_owner` });
  c.index(['unitId'], { name: `ix_${table}_unit` });
};

const lineBase = (c: CollectionDefinitionBuilder, table: string): void => {
  c.string('id', { length: 64 }).notNull();
  c.string('documentId', { length: 64 }).notNull();
  c.integer('sort').nullable();
  c.primary('id', { name: `pk_${table}` });
  c.index(['documentId'], { name: `ix_${table}_document` });
};

const migration: MigrationDefinition = defineMigration({
  name: '202612170600_purchase_receipts',
  async up({ builder, connection }) {
    await builder.createCollection('purchaseReceiptItems', (c) => {
      lineBase(c, 'purchase_receipt_items');
      c.string('itemCode', { length: 64 }).nullable();
      c.string('itemName', { length: 255 }).nullable();
      c.text('description').nullable();
      c.string('itemGroup', { length: 255 }).nullable();
      money(c, 'documentQty');
      money(c, 'qty');
      money(c, 'rejectedQty');
      c.string('rejectedReason', { length: 255 }).nullable();
      money(c, 'surplusQty');
      c.string('surplusHandling', { length: 32 }).nullable();
      money(c, 'returnedToSupplierQty');
      c.string('uom', { length: 64 }).nullable();
      money(c, 'conversionFactor');
      c.string('stockUom', { length: 64 }).nullable();
      money(c, 'stockQty');
      money(c, 'rejectedStockQty');
      money(c, 'surplusStockQty');
      c.string('warehouse', { length: 64 }).nullable();
      c.string('batchNo', { length: 140 }).nullable();
      money(c, 'priceListRate');
      c.decimal('discountPercentage', { precision: 9, scale: 4 }).nullable();
      money(c, 'discountAmount');
      money(c, 'rate');
      money(c, 'netRate');
      money(c, 'amount');
      money(c, 'netAmount');
      money(c, 'baseRate');
      money(c, 'baseAmount');
      money(c, 'baseNetRate');
      money(c, 'baseNetAmount');
      money(c, 'valuationRate');
      c.string('itemTaxTemplate', { length: 64 }).nullable();
      c.string('purchaseOrder', { length: 64 }).nullable();
      c.string('purchaseOrderItem', { length: 64 }).nullable();
      c.string('purchaseInvoice', { length: 64 }).nullable();
      c.string('purchaseInvoiceItem', { length: 64 }).nullable();
      money(c, 'invoicedQty');
      c.string('expenseAccount', { length: 64 }).nullable();
      c.string('costCenter', { length: 64 }).nullable();
      c.string('project', { length: 64 }).nullable();
      c.index(['itemCode', 'documentId'], { name: 'ix_purchase_receipt_items_item_code_document_id' });
      c.index(['warehouse', 'documentId'], { name: 'ix_purchase_receipt_items_warehouse_document_id' });
      c.index(['purchaseOrderItem'], { name: 'ix_purchase_receipt_items_purchase_order_item' });
      c.index(['purchaseInvoiceItem'], { name: 'ix_purchase_receipt_items_purchase_invoice_item' });
      c.index(['purchaseOrder', 'documentId'], { name: 'ix_purchase_receipt_items_purchase_order_document_id' });
    });
    await builder.createCollection('purchaseReceipts', (c) => {
      commonColumns(c);
      c.string('supplier', { length: 64 }).nullable();
      c.string('supplierName', { length: 255 }).nullable();
      c.date('postingDate').nullable();
      c.string('postingTime', { length: 8 }).nullable();
      c.boolean('setPostingTime').notNull().defaultTo(false);
      c.string('supplierDeliveryNote', { length: 140 }).nullable();
      c.string('deliveredBy', { length: 255 }).nullable();
      c.string('transporterName', { length: 255 }).nullable();
      c.string('lrNo', { length: 64 }).nullable();
      c.string('setWarehouse', { length: 64 }).nullable();
      c.string('currency', { length: 8 }).nullable();
      money(c, 'conversionRate');
      c.string('buyingPriceList', { length: 64 }).nullable();
      c.string('taxesAndCharges', { length: 64 }).nullable();
      c.string('costCenter', { length: 64 }).nullable();
      c.string('project', { length: 64 }).nullable();
      c.text('remarks').nullable();
      money(c, 'totalQty');
      money(c, 'total');
      money(c, 'baseTotal');
      money(c, 'netTotal');
      money(c, 'baseNetTotal');
      money(c, 'totalTaxesAndCharges');
      money(c, 'baseTotalTaxesAndCharges');
      money(c, 'grandTotal');
      money(c, 'baseGrandTotal');
      c.string('partyAccountCurrency', { length: 8 }).nullable();
      c.string('orderNumbers', { length: 500 }).nullable();
      c.boolean('returnPending').notNull().defaultTo(false);
      c.string('returnPendingText', { length: 500 }).nullable();
      c.decimal('progressInvoiced', { precision: 7, scale: 2 }).nullable();
      c.string('postingStatus', { length: 16 }).nullable();
      c.belongsTo('supplierRecord', 'suppliers', {
        foreignKey: 'supplier',
        targetKey: 'id',
        constraints: false,
      });
      c.belongsTo('setWarehouseRecord', 'warehouses', {
        foreignKey: 'setWarehouse',
        targetKey: 'id',
        constraints: false,
      });
      c.belongsTo('buyingPriceListRecord', 'priceLists', {
        foreignKey: 'buyingPriceList',
        targetKey: 'id',
        constraints: false,
      });
      c.belongsTo('taxesAndChargesRecord', 'purchaseTaxesAndChargesTemplates', {
        foreignKey: 'taxesAndCharges',
        targetKey: 'id',
        constraints: false,
      });
      c.belongsTo('costCenterRecord', 'costCenters', {
        foreignKey: 'costCenter',
        targetKey: 'id',
        constraints: false,
      });
      c.belongsTo('projectRecord', 'projects', {
        foreignKey: 'project',
        targetKey: 'id',
        constraints: false,
      });
      c.hasMany('items', 'purchaseReceiptItems', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      commonIndexes(c, 'purchase_receipts');
      c.index(['supplier', 'status'], { name: 'ix_purchase_receipts_supplier_status' });
      c.index(['postingDate', 'id'], { name: 'ix_purchase_receipts_posting_date_id' });
      c.index(['progressInvoiced'], { name: 'ix_purchase_receipts_progress_invoiced' });
      c.index(['postingStatus'], { name: 'ix_purchase_receipts_posting_status' });
      c.index(['returnPending'], { name: 'ix_purchase_receipts_return_pending' });
      c.index(['setWarehouse'], { name: 'ix_purchase_receipts_set_warehouse' });
      c.index(['currency'], { name: 'ix_purchase_receipts_currency' });
      c.index(['buyingPriceList'], { name: 'ix_purchase_receipts_buying_price_list' });
      c.index(['taxesAndCharges'], { name: 'ix_purchase_receipts_taxes_and_charges' });
      c.index(['costCenter'], { name: 'ix_purchase_receipts_cost_center' });
      c.index(['project'], { name: 'ix_purchase_receipts_project' });
    });
    // "Đã trả người bán": what was handed back of the rejected and surplus goods the company only held (never in stock).
    await builder.createCollection('purchaseReceiptReturns', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('receiptId', { length: 64 }).notNull();
      c.string('lineId', { length: 64 }).notNull();
      money(c, 'qty');
      c.date('returnDate').notNull();
      c.string('slipNumber', { length: 140 }).nullable();
      c.string('createdById', { length: 64 }).nullable();
      c.datetime('createdAt').notNull();
      c.primary('id', { name: 'pk_purchase_receipt_returns' });
      c.index(['receiptId', 'createdAt'], {
        name: 'ix_purchase_receipt_returns_receipt',
      });
    });
    // A goods receipt's payable is a provisional one: it cannot be paid before the invoice.
    await builder.alterCollection('paymentLedgerEntries', (c) => {
      c.boolean('isProvisional').notNull().defaultTo(false);
    });
    if (connection.dialect === 'postgres') {
      const knex = await connection.client<Knex>();
      await knex.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm');
      const found = await knex.raw<{ rows: { schema: string }[] }>(
        "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
      );
      const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
      for (const table of ['purchase_receipts'])
        for (const column of [
          'scope_users',
          'scope_units',
          'viewer_users',
          'approver_users',
          'work_units',
          'search_text',
        ])
          await knex.raw(
            `CREATE INDEX IF NOT EXISTS ix_${table}_${column} ON ?? USING gin (?? ${ops})`,
            [table, column],
          );
    }
  },
  async down({ builder }) {
    await builder.alterCollection('paymentLedgerEntries', (c) => {
      c.dropFields('isProvisional');
    });
    await builder.dropCollection('purchaseReceiptReturns');
    await builder.dropCollection('purchaseReceipts');
    await builder.dropCollection('purchaseReceiptItems');
  },
});

export default migration;
