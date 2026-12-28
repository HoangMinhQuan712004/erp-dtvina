import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * A work order that makes several items (storage/ui-workflow/qt-bo-o/giao-tao-lenh.md, part B). An order of one item from one
 * sales order line keeps everything on its head, as before, and has none of these rows.
 *
 * - `workOrderProducts`: the finished goods of the order (line table `products` of `workOrder`).
 * - `workOrderProductOrders`: which sales order lines each finished good serves, and for how much.
 * - `workOrderItemShares`: how much of each material row each finished good needs.
 * - `workOrderProductId` on the operation rows, job cards, finished goods entries and costing lines; the operation rows also keep
 *   `productItemId`, by which they are tied to their finished good when both are rewritten together.
 *
 * Self-contained: every column and index is written out. No foreign keys.
 */
const MONEY = { precision: 21, scale: 9 } as const;

const PRODUCT_REF = [
  ['workOrderOperations', 'ix_work_order_operations_product'],
  ['jobCards', 'ix_job_cards_product'],
  ['manufactureEntries', 'ix_manufacture_entries_product'],
  ['productionCostingLines', 'ix_production_costing_lines_product'],
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612302300_manufacturing_work_order_products',

  async up({ builder }) {
    await builder.createCollection('workOrderProducts', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('itemId', { length: 64 }).nullable();
      c.string('itemName', { length: 255 }).nullable();
      c.string('bomId', { length: 64 }).nullable();
      c.decimal('qty', MONEY).notNull().defaultTo(0);
      c.string('uomId', { length: 64 }).nullable();
      c.decimal('producedQty', MONEY).notNull().defaultTo(0);
      c.decimal('processLossQty', MONEY).notNull().defaultTo(0);
      c.string('fgWarehouseId', { length: 64 }).nullable();
      c.decimal('plannedOperatingCost', MONEY).notNull().defaultTo(0);
      c.decimal('actualOperatingCost', MONEY).notNull().defaultTo(0);
      c.text('orderParts').nullable();
      c.primary('id', { name: 'pk_work_order_products' });
      c.index(['documentId'], { name: 'ix_work_order_products_document' });
      c.index(['itemId', 'documentId'], { name: 'ix_work_order_products_item' });
      c.index(['bomId', 'documentId'], { name: 'ix_work_order_products_bom' });
    });

    await builder.createCollection('workOrderProductOrders', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.string('productId', { length: 64 }).nullable();
      c.string('itemId', { length: 64 }).notNull();
      c.string('salesOrderId', { length: 64 }).notNull();
      c.string('salesOrderLineId', { length: 64 }).notNull();
      c.decimal('qty', MONEY).notNull().defaultTo(0);
      c.integer('sort').nullable();
      c.primary('id', { name: 'pk_work_order_product_orders' });
      c.index(['documentId'], {
        name: 'ix_work_order_product_orders_document',
      });
      c.index(['productId'], { name: 'ix_work_order_product_orders_product' });
      c.index(['salesOrderId'], { name: 'ix_work_order_product_orders_order' });
      c.index(['salesOrderLineId'], {
        name: 'ix_work_order_product_orders_line',
      });
    });

    await builder.createCollection('workOrderItemShares', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.string('workOrderItemId', { length: 64 }).notNull();
      c.string('productId', { length: 64 }).notNull();
      c.decimal('requiredQty', MONEY).notNull().defaultTo(0);
      c.decimal('requiredStockQty', MONEY).notNull().defaultTo(0);
      c.primary('id', { name: 'pk_work_order_item_shares' });
      c.index(['documentId'], { name: 'ix_work_order_item_shares_document' });
      c.index(['workOrderItemId'], { name: 'ix_work_order_item_shares_item' });
      c.index(['productId'], { name: 'ix_work_order_item_shares_product' });
    });

    await builder.alterCollection('workOrders', (c) => {
      c.hasMany('products', 'workOrderProducts', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
    });
    await builder.alterCollection('workOrderItems', (c) => {
      c.text('usedByItemIds').nullable();
    });
    await builder.alterCollection('workOrderOperations', (c) => {
      c.string('productItemId', { length: 64 }).nullable();
    });
    for (const [collection, index] of PRODUCT_REF)
      await builder.alterCollection(collection, (c) => {
        c.string('workOrderProductId', { length: 64 }).nullable();
        c.index(['workOrderProductId'], { name: index });
      });
    // A costing has one line for each finished good of an order.
    await builder.alterCollection('productionCostingLines', (c) => {
      // Project edition: dtvina. A unique constraint: PostgreSQL refuses to drop it as an index.
      c.dropConstraint('uq_production_costing_lines_order');
      c.unique(['documentId', 'workOrderId', 'workOrderProductId'], {
        name: 'uq_production_costing_lines_product',
      });
    });
  },

  async down({ builder, connection }) {
    const knex = await connection.client<Knex>();
    await knex('production_costing_lines')
      .whereNotNull('work_order_product_id')
      .delete();
    await builder.alterCollection('productionCostingLines', (c) => {
      // Project edition: dtvina. A unique constraint: PostgreSQL refuses to drop it as an index.
      c.dropConstraint('uq_production_costing_lines_product');
      c.unique(['documentId', 'workOrderId'], {
        name: 'uq_production_costing_lines_order',
      });
    });
    // Each change on its own: on SQLite one that also drops columns rebuilds the table first.
    for (const [collection, index] of PRODUCT_REF) {
      await builder.alterCollection(collection, (c) => {
        c.dropIndex(index);
      });
      await builder.alterCollection(collection, (c) => {
        c.dropFields('workOrderProductId');
      });
    }
    await builder.alterCollection('workOrderOperations', (c) => {
      c.dropFields('productItemId');
    });
    await builder.alterCollection('workOrderItems', (c) => {
      c.dropFields('usedByItemIds');
    });
    await builder.alterCollection('workOrders', (c) => {
      c.dropFields('products');
    });
    await builder.dropCollection('workOrderItemShares');
    await builder.dropCollection('workOrderProductOrders');
    await builder.dropCollection('workOrderProducts');
  },
});

export default migration;
