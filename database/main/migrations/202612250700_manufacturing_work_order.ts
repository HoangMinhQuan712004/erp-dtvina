import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';

/**
 * Sản xuất đợt 2, Lệnh sản xuất (docs/design/san-xuat-fields/dot-2-lenh-san-xuat.md): the columns of the work order head on the shell
 * `workOrders` that `202612250100_manufacturing_foundation` made, the two line tables `workOrderItems` (the materials a work order
 * needs) and `workOrderOperations`, the progress column the execution part reads, and the two read-only quantities on the lines of a
 * sales order (`workOrderQty`, `producedQty`; sales_order_item.json:722, :777).
 *
 * Self-contained: every column and index is written out. No foreign keys. The business key of a work order is its number, unique
 * through the registry's `(type, number)`; a line carries `documentId` and is read by it.
 */
const MONEY = { precision: 21, scale: 9 } as const;
const money = (c: CollectionDefinitionBuilder, name: string): void => {
  c.decimal(name, MONEY).nullable();
};
const moneyZero = (c: CollectionDefinitionBuilder, name: string): void => {
  c.decimal(name, MONEY).notNull().defaultTo(0);
};

const HEAD_INDEXES = [
  ['ix_work_orders_item', ['itemId']],
  ['ix_work_orders_bom', ['bomId']],
  ['ix_work_orders_sales_order', ['salesOrderId']],
  ['ix_work_orders_sales_order_line', ['salesOrderLineId']],
  ['ix_work_orders_wip_warehouse', ['wipWarehouseId']],
  ['ix_work_orders_fg_warehouse', ['fgWarehouseId']],
  ['ix_work_orders_source_warehouse', ['sourceWarehouseId']],
  ['ix_work_orders_uom', ['uomId']],
  ['ix_work_orders_expected_end', ['expectedEndDate']],
  ['ix_work_orders_progress_produced', ['progressProduced']],
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612250700_manufacturing_work_order',
  async up({ builder }) {
    await builder.createCollection('workOrderItems', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('itemId', { length: 64 }).nullable();
      c.string('itemName', { length: 255 }).nullable();
      money(c, 'requiredQty');
      c.string('uomId', { length: 64 }).nullable();
      money(c, 'conversionFactor');
      c.string('stockUomId', { length: 64 }).nullable();
      money(c, 'requiredStockQty');
      moneyZero(c, 'transferredQty');
      moneyZero(c, 'consumedQty');
      moneyZero(c, 'returnedQty');
      c.string('sourceWarehouseId', { length: 64 }).nullable();
      c.string('operationId', { length: 64 }).nullable();
      c.boolean('includeItemInManufacturing').notNull().defaultTo(true);
      money(c, 'rate');
      c.primary('id', { name: 'pk_work_order_items' });
      c.index(['documentId'], { name: 'ix_work_order_items_document' });
      c.index(['itemId', 'documentId'], { name: 'ix_work_order_items_item' });
      c.index(['uomId', 'documentId'], { name: 'ix_work_order_items_uom' });
      c.index(['sourceWarehouseId', 'documentId'], {
        name: 'ix_work_order_items_source_warehouse',
      });
      c.index(['operationId', 'documentId'], {
        name: 'ix_work_order_items_operation',
      });
    });

    await builder.createCollection('workOrderOperations', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.integer('sequence').nullable();
      c.string('operationId', { length: 64 }).nullable();
      c.string('workstationId', { length: 64 }).nullable();
      money(c, 'timeInMins');
      money(c, 'hourRate');
      money(c, 'plannedOperatingCost');
      moneyZero(c, 'actualOperatingCost');
      moneyZero(c, 'completedQty');
      moneyZero(c, 'processLossQty');
      c.string('status', { length: 16 }).notNull().defaultTo('pending');
      c.primary('id', { name: 'pk_work_order_operations' });
      c.index(['documentId'], { name: 'ix_work_order_operations_document' });
      c.index(['operationId', 'documentId'], {
        name: 'ix_work_order_operations_operation',
      });
      c.index(['workstationId', 'documentId'], {
        name: 'ix_work_order_operations_workstation',
      });
    });

    await builder.alterCollection('workOrders', (c) => {
      c.string('itemId', { length: 64 }).nullable();
      c.string('itemName', { length: 255 }).nullable();
      c.string('bomId', { length: 64 }).nullable();
      c.decimal('qty', MONEY).notNull().defaultTo(0);
      c.string('uomId', { length: 64 }).nullable();
      c.decimal('producedQty', MONEY).notNull().defaultTo(0);
      c.decimal('processLossQty', MONEY).notNull().defaultTo(0);
      c.decimal('materialTransferredForManufacturing', MONEY)
        .notNull()
        .defaultTo(0);
      c.decimal('additionalTransferredQty', MONEY).notNull().defaultTo(0);
      c.string('wipWarehouseId', { length: 64 }).nullable();
      c.string('fgWarehouseId', { length: 64 }).nullable();
      c.string('sourceWarehouseId', { length: 64 }).nullable();
      c.boolean('skipTransfer').notNull().defaultTo(false);
      c.string('transferMaterialAgainst', { length: 16 })
        .notNull()
        .defaultTo('workOrder');
      c.boolean('withOperations').notNull().defaultTo(false);
      c.date('plannedStartDate').nullable();
      c.date('expectedEndDate').nullable();
      c.decimal('plannedOperatingCost', MONEY).notNull().defaultTo(0);
      c.decimal('actualOperatingCost', MONEY).notNull().defaultTo(0);
      c.decimal('additionalOperatingCost', MONEY).notNull().defaultTo(0);
      c.decimal('totalOperatingCost', MONEY).notNull().defaultTo(0);
      c.string('salesOrderId', { length: 64 }).nullable();
      c.string('salesOrderLineId', { length: 64 }).nullable();
      c.integer('operationCount').notNull().defaultTo(0);
      c.decimal('progressProduced', { precision: 7, scale: 2 }).nullable();
      c.hasMany('items', 'workOrderItems', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.hasMany('operations', 'workOrderOperations', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      for (const [name, columns] of HEAD_INDEXES)
        c.index([...columns], { name });
    });

    await builder.alterCollection('salesOrderItems', (c) => {
      c.decimal('workOrderQty', MONEY).notNull().defaultTo(0);
      c.decimal('producedQty', MONEY).notNull().defaultTo(0);
    });
  },
  async down({ builder }) {
    await builder.alterCollection('salesOrderItems', (c) => {
      c.dropFields('workOrderQty', 'producedQty');
    });
    // Each change on its own: on SQLite one that also drops columns rebuilds the table first.
    await builder.alterCollection('workOrders', (c) => {
      for (const [name] of [...HEAD_INDEXES].reverse()) c.dropIndex(name);
    });
    await builder.alterCollection('workOrders', (c) => {
      c.dropFields(
        'items',
        'operations',
        'itemId',
        'itemName',
        'bomId',
        'qty',
        'uomId',
        'producedQty',
        'processLossQty',
        'materialTransferredForManufacturing',
        'additionalTransferredQty',
        'wipWarehouseId',
        'fgWarehouseId',
        'sourceWarehouseId',
        'skipTransfer',
        'transferMaterialAgainst',
        'withOperations',
        'plannedStartDate',
        'expectedEndDate',
        'plannedOperatingCost',
        'actualOperatingCost',
        'additionalOperatingCost',
        'totalOperatingCost',
        'salesOrderId',
        'salesOrderLineId',
        'operationCount',
        'progressProduced',
      );
    });
    await builder.dropCollection('workOrderOperations');
    await builder.dropCollection('workOrderItems');
  },
});

export default migration;
