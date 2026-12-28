import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Phiếu nhập kho and Phiếu xuất kho of DT Vina (docs/superpowers/specs/2026-12-28-dtvina-design.md, 3.3): `dtvGoodsReceipts`
 * and `dtvGoodsIssues` with their lines. `hiddenType` and `hiddenId` name the core voucher the server wrote for the slip;
 * `hiddenId` is unique, so one voucher never stands behind two slips, and empty on a draft.
 *
 * Self-contained: every column is written out. No foreign keys. `down` drops exactly what `up` made.
 */
const MONEY = { precision: 21, scale: 9 } as const;

function link(
  c: CollectionDefinitionBuilder,
  field: string,
  target: string,
): void {
  c.string(field, { length: 64 }).nullable();
  c.belongsTo(`${field}Record`, target, {
    foreignKey: field,
    targetKey: 'id',
    constraints: false,
  });
}

function slipColumns(c: CollectionDefinitionBuilder, table: string): void {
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
  c.date('postingDate').nullable();
  link(c, 'warehouseId', 'warehouses');
  c.text('remarks').nullable();
  c.decimal('totalAmount', MONEY).nullable();
  c.string('hiddenType', { length: 64 }).nullable();
  c.string('hiddenId', { length: 64 }).nullable();
  c.primary('id', { name: `pk_${table}` });
  c.index(['createdAt', 'id'], { name: `ix_${table}_created` });
  c.index(['status'], { name: `ix_${table}_status` });
  c.index(['number'], { name: `ix_${table}_number` });
  c.index(['ownerId'], { name: `ix_${table}_owner` });
  c.index(['unitId'], { name: `ix_${table}_unit` });
  c.index(['postingDate', 'id'], { name: `ix_${table}_date` });
  c.index(['warehouseId'], { name: `ix_${table}_warehouse` });
  c.unique(['hiddenId'], { name: `uq_${table}_hidden` });
}

function lineColumns(c: CollectionDefinitionBuilder, table: string): void {
  c.string('id', { length: 64 }).notNull();
  c.string('documentId', { length: 64 }).notNull();
  c.integer('sort').nullable();
  c.string('itemId', { length: 64 }).nullable();
  c.decimal('qty', MONEY).nullable();
  c.decimal('rate', MONEY).nullable();
  c.decimal('vatPercent', { precision: 9, scale: 4 }).nullable();
  c.string('warehouseId', { length: 64 }).nullable();
  c.primary('id', { name: `pk_${table}` });
  c.index(['documentId'], { name: `ix_${table}_document` });
  c.index(['itemId', 'documentId'], { name: `ix_${table}_item` });
  c.index(['warehouseId', 'documentId'], { name: `ix_${table}_warehouse` });
}

const lines = (c: CollectionDefinitionBuilder, collection: string): void => {
  c.hasMany('items', collection, {
    foreignKey: 'documentId',
    sourceKey: 'id',
    constraints: false,
  });
};

/** A free-text id column a list filters on: PostgreSQL compiles "contains" as `lower(col) like lower(?)`. */
const TEXT_FILTERS = [
  ['dtv_goods_receipts', 'purchase_order_id'],
  ['dtv_goods_issues', 'sales_order_id'],
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612310900_dtv_goods_slips',
  async up({ builder, connection }) {
    await builder.createCollection('dtvGoodsReceiptItems', (c) => {
      lineColumns(c, 'dtv_goods_receipt_items');
      c.string('purchaseOrderId', { length: 64 }).nullable();
      c.string('purchaseOrderItemId', { length: 64 }).nullable();
      c.index(['purchaseOrderItemId'], {
        name: 'ix_dtv_goods_receipt_items_order_line',
      });
    });
    await builder.createCollection('dtvGoodsReceipts', (c) => {
      slipColumns(c, 'dtv_goods_receipts');
      link(c, 'supplierId', 'suppliers');
      c.string('purchaseOrderId', { length: 64 }).nullable();
      lines(c, 'dtvGoodsReceiptItems');
      c.index(['supplierId'], { name: 'ix_dtv_goods_receipts_supplier' });
      c.index(['purchaseOrderId'], { name: 'ix_dtv_goods_receipts_order' });
    });
    await builder.createCollection('dtvGoodsIssueItems', (c) => {
      lineColumns(c, 'dtv_goods_issue_items');
      c.string('salesOrderId', { length: 64 }).nullable();
      c.string('salesOrderItemId', { length: 64 }).nullable();
      c.index(['salesOrderItemId'], {
        name: 'ix_dtv_goods_issue_items_order_line',
      });
    });
    await builder.createCollection('dtvGoodsIssues', (c) => {
      slipColumns(c, 'dtv_goods_issues');
      link(c, 'customerId', 'customers');
      c.string('salesOrderId', { length: 64 }).nullable();
      c.text('address').nullable();
      lines(c, 'dtvGoodsIssueItems');
      c.index(['customerId'], { name: 'ix_dtv_goods_issues_customer' });
      c.index(['salesOrderId'], { name: 'ix_dtv_goods_issues_order' });
    });

    if (connection.dialect !== 'postgres') return;
    const knex = await connection.client<Knex>();
    await knex.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm');
    const found = await knex.raw<{ rows: { schema: string }[] }>(
      "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
    );
    const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
    for (const table of ['dtv_goods_receipts', 'dtv_goods_issues'])
      for (const column of [
        'scope_users',
        'scope_units',
        'viewer_users',
        'approver_users',
        'work_units',
        'search_text',
      ])
        await knex.raw(
          `CREATE INDEX ix_${table}_${column} ON ?? USING gin (?? ${ops})`,
          [table, column],
        );
    for (const [table, column] of TEXT_FILTERS)
      await knex.raw(
        `CREATE INDEX ix_${table}_${column}_trgm ON ?? USING gin (lower(??) ${ops})`,
        [table, column],
      );
  },
  async down({ builder }) {
    // The indexes go with the tables.
    await builder.dropCollection('dtvGoodsIssues');
    await builder.dropCollection('dtvGoodsIssueItems');
    await builder.dropCollection('dtvGoodsReceipts');
    await builder.dropCollection('dtvGoodsReceiptItems');
  },
});

export default migration;
