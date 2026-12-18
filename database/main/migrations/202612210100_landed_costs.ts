import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Phân bổ chi phí mua (docs/design/mua-hang-fields/dot-4-tra-hang-va-chi-phi.md, mục 2 and 8): the voucher, the receipts
 * it takes, its charges and what each received line got. Self-contained. No foreign keys.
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
  name: '202612210100_landed_costs',
  async up({ builder, connection }) {
    await builder.createCollection('landedCostReceipts', (c) => {
      lineBase(c, 'landed_cost_receipts');
      c.string('receiptType', { length: 32 }).nullable();
      c.string('receiptId', { length: 64 }).nullable();
      c.string('receiptNumber', { length: 64 }).nullable();
      c.date('receiptDate').nullable();
      c.string('supplierName', { length: 255 }).nullable();
      c.index(['receiptId'], { name: 'ix_landed_cost_receipts_receipt' });
    });
    await builder.createCollection('landedCostCharges', (c) => {
      lineBase(c, 'landed_cost_charges');
      c.string('chargeType', { length: 32 }).nullable();
      c.string('description', { length: 255 }).nullable();
      c.string('sourceKind', { length: 16 }).nullable();
      c.string('purchaseInvoice', { length: 64 }).nullable();
      c.string('purchaseInvoiceItem', { length: 64 }).nullable();
      c.string('invoiceNumber', { length: 64 }).nullable();
      c.string('supplier', { length: 64 }).nullable();
      c.string('payeeName', { length: 255 }).nullable();
      c.string('paymentSource', { length: 64 }).nullable();
      money(c, 'amount');
      c.string('creditAccount', { length: 64 }).nullable();
      c.string('costCenter', { length: 64 }).nullable();
      c.string('paymentNumber', { length: 64 }).nullable();
      c.index(['purchaseInvoiceItem'], {
        name: 'ix_landed_cost_charges_invoice_item',
      });
      c.index(['purchaseInvoice'], { name: 'ix_landed_cost_charges_invoice' });
      c.index(['supplier'], { name: 'ix_landed_cost_charges_supplier' });
    });
    await builder.createCollection('landedCostItems', (c) => {
      lineBase(c, 'landed_cost_items');
      c.string('receiptType', { length: 32 }).nullable();
      c.string('receiptId', { length: 64 }).nullable();
      c.string('receiptItemId', { length: 64 }).nullable();
      c.string('receiptNumber', { length: 64 }).nullable();
      c.string('itemCode', { length: 64 }).nullable();
      c.string('itemName', { length: 255 }).nullable();
      c.string('warehouse', { length: 64 }).nullable();
      c.string('batchNo', { length: 140 }).nullable();
      c.string('uom', { length: 64 }).nullable();
      money(c, 'lineQty');
      c.string('stockUom', { length: 64 }).nullable();
      money(c, 'receivedQty');
      money(c, 'amountBefore');
      money(c, 'remainingQty');
      money(c, 'manualAmount');
      c.text('chargeShares').nullable();
      money(c, 'total');
      money(c, 'toStock');
      money(c, 'toIssued');
      money(c, 'rateBefore');
      money(c, 'rateAfter');
      c.index(['receiptItemId'], { name: 'ix_landed_cost_items_receipt_item' });
    });
    await builder.createCollection('landedCostVouchers', (c) => {
      commonColumns(c);
      c.date('postingDate').nullable();
      c.string('postingTime', { length: 8 }).nullable();
      c.string('distributeBy', { length: 16 }).nullable();
      c.text('remarks').nullable();
      c.string('receiptNumbers', { length: 500 }).nullable();
      money(c, 'totalCharges');
      money(c, 'totalToStock');
      money(c, 'totalToIssued');
      c.boolean('cashConfirmed').notNull().defaultTo(false);
      c.datetimeTz('approvedAt').nullable();
      c.text('booking').nullable();
      c.string('postingStatus', { length: 16 }).nullable();
      c.hasMany('receipts', 'landedCostReceipts', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.hasMany('charges', 'landedCostCharges', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.hasMany('items', 'landedCostItems', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      commonIndexes(c, 'landed_cost_vouchers');
      c.index(['postingDate', 'id'], {
        name: 'ix_landed_cost_vouchers_posting_date_id',
      });
      c.index(['distributeBy'], { name: 'ix_landed_cost_vouchers_distribute' });
      c.index(['postingStatus'], {
        name: 'ix_landed_cost_vouchers_posting_status',
      });
    });
    if (connection.dialect === 'postgres') {
      const knex = await connection.client<Knex>();
      await knex.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm');
      const found = await knex.raw<{ rows: { schema: string }[] }>(
        "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
      );
      const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
      for (const column of [
        'scope_users',
        'scope_units',
        'viewer_users',
        'approver_users',
        'work_units',
        'search_text',
      ])
        await knex.raw(
          `CREATE INDEX IF NOT EXISTS ix_landed_cost_vouchers_${column} ON ?? USING gin (?? ${ops})`,
          ['landed_cost_vouchers', column],
        );
    }
  },
  async down({ builder }) {
    await builder.dropCollection('landedCostVouchers');
    await builder.dropCollection('landedCostItems');
    await builder.dropCollection('landedCostCharges');
    await builder.dropCollection('landedCostReceipts');
  },
});

export default migration;
