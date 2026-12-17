import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';

/**
 * Yêu cầu vật tư (docs/design/mua-hang-fields/dot-3-yeu-cau-va-hoi-gia.md, mục 1): the header, its lines and the link
 * columns of the purchase order and the stock entry. Self-contained; no foreign keys.
 */
const MONEY = { precision: 21, scale: 9 } as const;
const money = (c: CollectionDefinitionBuilder, name: string): void => {
  c.decimal(name, MONEY).nullable();
};

const migration: MigrationDefinition = defineMigration({
  name: '202612190100_material_requests',
  async up({ builder }) {
    await builder.createCollection('materialRequestItems', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('itemCode', { length: 64 }).nullable();
      c.string('itemName', { length: 255 }).nullable();
      c.text('description').nullable();
      c.string('itemGroup', { length: 255 }).nullable();
      money(c, 'qty');
      c.string('uom', { length: 64 }).nullable();
      money(c, 'conversionFactor');
      c.string('stockUom', { length: 64 }).nullable();
      money(c, 'stockQty');
      c.string('warehouse', { length: 64 }).nullable();
      c.string('fromWarehouse', { length: 64 }).nullable();
      c.date('scheduleDate').nullable();
      c.string('supplier', { length: 64 }).nullable();
      money(c, 'onHandQty');
      money(c, 'reorderLevel');
      money(c, 'reorderQty');
      money(c, 'projectedQty');
      money(c, 'orderedQty');
      money(c, 'receivedQty');
      c.string('expenseAccount', { length: 64 }).nullable();
      c.string('costCenter', { length: 64 }).nullable();
      c.string('project', { length: 64 }).nullable();
      c.primary('id', { name: 'pk_material_request_items' });
      c.index(['documentId'], { name: 'ix_material_request_items_document' });
      c.index(['itemCode', 'warehouse'], {
        name: 'ix_material_request_items_item_warehouse',
      });
    });

    await builder.createCollection('materialRequests', (c) => {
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
      c.string('purpose', { length: 16 }).notNull().defaultTo('purchase');
      c.date('transactionDate').nullable();
      c.date('scheduleDate').nullable();
      c.string('setWarehouse', { length: 64 }).nullable();
      c.string('setFromWarehouse', { length: 64 }).nullable();
      c.string('itemSummary', { length: 500 }).nullable();
      c.boolean('autoReorder').notNull().defaultTo(false);
      c.string('reorderKey', { length: 200 }).nullable();
      // The day the people of the automatic request were told of it (mục 2.4).
      c.datetimeTz('reorderNotifiedAt').nullable();
      c.text('remarks').nullable();
      c.decimal('progressOrdered', { precision: 7, scale: 2 })
        .notNull()
        .defaultTo(0);
      c.decimal('progressReceived', { precision: 7, scale: 2 })
        .notNull()
        .defaultTo(0);
      c.primary('id', { name: 'pk_material_requests' });
      c.index(['createdAt', 'id'], { name: 'ix_material_requests_created' });
      c.index(['status'], { name: 'ix_material_requests_status' });
      c.index(['number'], { name: 'ix_material_requests_number' });
      c.index(['ownerId'], { name: 'ix_material_requests_owner' });
      c.index(['unitId'], { name: 'ix_material_requests_unit' });
      c.index(['purpose', 'status'], { name: 'ix_material_requests_purpose' });
      c.index(['transactionDate', 'id'], {
        name: 'ix_material_requests_date',
      });
      c.index(['scheduleDate'], { name: 'ix_material_requests_schedule' });
      c.index(['progressOrdered'], { name: 'ix_material_requests_ordered' });
      c.index(['autoReorder', 'reorderNotifiedAt'], {
        name: 'ix_material_requests_notify',
      });
      c.unique(['reorderKey'], { name: 'uq_material_requests_reorder_key' });
    });

    await builder.alterCollection('purchaseOrderItems', (c) => {
      c.string('materialRequest', { length: 64 }).nullable();
      c.string('materialRequestItem', { length: 64 }).nullable();
      c.string('supplierQuotation', { length: 64 }).nullable();
      c.string('supplierQuotationItem', { length: 64 }).nullable();
      c.index(['materialRequestItem'], {
        name: 'ix_purchase_order_items_material_request_item',
      });
      c.index(['supplierQuotationItem'], {
        name: 'ix_purchase_order_items_supplier_quotation_item',
      });
    });
    await builder.alterCollection('stockEntryItems', (c) => {
      c.string('materialRequest', { length: 64 }).nullable();
      c.string('materialRequestItem', { length: 64 }).nullable();
      c.index(['materialRequestItem'], {
        name: 'ix_stock_entry_items_material_request_item',
      });
    });
  },
  async down({ builder }) {
    // Each index goes in its own change: on SQLite one that also drops columns rebuilds the table first.
    await builder.alterCollection('stockEntryItems', (c) => {
      c.dropIndex('ix_stock_entry_items_material_request_item');
    });
    await builder.alterCollection('stockEntryItems', (c) => {
      c.dropFields('materialRequest', 'materialRequestItem');
    });
    await builder.alterCollection('purchaseOrderItems', (c) => {
      c.dropIndex('ix_purchase_order_items_supplier_quotation_item');
      c.dropIndex('ix_purchase_order_items_material_request_item');
    });
    await builder.alterCollection('purchaseOrderItems', (c) => {
      c.dropFields(
        'materialRequest',
        'materialRequestItem',
        'supplierQuotation',
        'supplierQuotationItem',
      );
    });
    await builder.dropCollection('materialRequests');
    await builder.dropCollection('materialRequestItems');
  },
});

export default migration;
