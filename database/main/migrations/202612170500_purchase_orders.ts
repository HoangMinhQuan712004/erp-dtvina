import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Đơn mua hàng (docs/design/mua-hang-fields/dot-1-don-va-nhan.md): the header and its item, tax, payment schedule and
 * item tax detail tables. Self-contained: every column is written out here. No foreign keys.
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
  name: '202612170500_purchase_orders',
  async up({ builder, connection }) {
    await builder.createCollection('purchaseOrderItems', (c) => {
      lineBase(c, 'purchase_order_items');
      c.string('itemCode', { length: 64 }).nullable();
      c.string('itemName', { length: 255 }).nullable();
      c.text('description').nullable();
      c.string('itemGroup', { length: 255 }).nullable();
      c.date('scheduleDate').nullable();
      c.string('warehouse', { length: 64 }).nullable();
      money(c, 'qty');
      c.string('uom', { length: 64 }).nullable();
      money(c, 'conversionFactor');
      c.string('stockUom', { length: 64 }).nullable();
      money(c, 'stockQty');
      money(c, 'priceListRate');
      money(c, 'basePriceListRate');
      c.decimal('discountPercentage', { precision: 9, scale: 4 }).nullable();
      money(c, 'discountAmount');
      money(c, 'rate');
      money(c, 'amount');
      money(c, 'netRate');
      money(c, 'netAmount');
      money(c, 'baseRate');
      money(c, 'baseAmount');
      money(c, 'baseNetRate');
      money(c, 'baseNetAmount');
      money(c, 'lastPurchaseRate');
      c.string('itemTaxTemplate', { length: 64 }).nullable();
      c.text('itemTaxRate').nullable();
      c.string('expenseAccount', { length: 64 }).nullable();
      c.string('costCenter', { length: 64 }).nullable();
      c.string('project', { length: 64 }).nullable();
      money(c, 'receivedQty');
      money(c, 'invoicedQty');
      c.index(['itemCode', 'documentId'], { name: 'ix_purchase_order_items_item_code_document_id' });
      c.index(['warehouse', 'documentId'], { name: 'ix_purchase_order_items_warehouse_document_id' });
    });
    await builder.createCollection('purchaseOrderTaxes', (c) => {
      lineBase(c, 'purchase_order_taxes');
      c.string('category', { length: 32 }).notNull().defaultTo('total');
      c.string('addDeductTax', { length: 32 }).notNull().defaultTo('add');
      c.string('chargeType', { length: 32 }).nullable();
      c.integer('rowId').nullable();
      c.boolean('includedInPrintRate').notNull().defaultTo(false);
      c.string('accountHead', { length: 64 }).nullable();
      c.string('costCenter', { length: 64 }).nullable();
      c.text('description').nullable();
      money(c, 'rate');
      money(c, 'taxAmount');
      money(c, 'taxAmountAfterDiscountAmount');
      money(c, 'total');
      money(c, 'baseTaxAmount');
      money(c, 'baseTotal');
      money(c, 'baseTaxAmountAfterDiscountAmount');
      c.string('accountCurrency', { length: 8 }).nullable();
      money(c, 'netAmount');
      money(c, 'baseNetAmount');
      c.boolean('setByItemTaxTemplate').notNull().defaultTo(false);
      c.boolean('dontRecomputeTax').notNull().defaultTo(false);
      c.boolean('vatDeductible').notNull().defaultTo(true);
    });
    await builder.createCollection('purchaseOrderPaymentSchedules', (c) => {
      lineBase(c, 'purchase_order_payment_schedules');
      c.string('paymentTerm', { length: 64 }).nullable();
      c.text('description').nullable();
      c.date('dueDate').nullable();
      c.decimal('invoicePortion', { precision: 9, scale: 4 }).nullable();
      money(c, 'paymentAmount');
      c.string('modeOfPayment', { length: 64 }).nullable();
      money(c, 'paidAmount');
      money(c, 'discountedAmount');
      money(c, 'outstanding');
      c.date('discountDate').nullable();
      c.string('discountType', { length: 32 }).notNull().defaultTo('percentage');
      money(c, 'discount');
      money(c, 'basePaymentAmount');
      money(c, 'baseOutstanding');
      money(c, 'basePaidAmount');
      c.string('dueDateBasedOn', { length: 32 }).nullable();
      c.integer('creditDays').nullable();
      c.integer('creditMonths').nullable();
      c.string('discountValidityBasedOn', { length: 32 }).nullable();
      c.integer('discountValidity').nullable();
    });
    await builder.createCollection('purchaseOrderItemTaxDetails', (c) => {
      lineBase(c, 'purchase_order_item_tax_details');
      c.string('itemRow', { length: 64 }).nullable();
      c.string('taxRow', { length: 64 }).nullable();
      money(c, 'rate');
      money(c, 'amount');
      money(c, 'taxableAmount');
    });
    await builder.createCollection('purchaseOrders', (c) => {
      commonColumns(c);
      c.string('supplier', { length: 64 }).nullable();
      c.string('supplierName', { length: 255 }).nullable();
      c.date('transactionDate').nullable();
      c.date('scheduleDate').nullable();
      c.string('setWarehouse', { length: 64 }).nullable();
      c.string('orderConfirmationNo', { length: 140 }).nullable();
      c.date('orderConfirmationDate').nullable();
      c.string('contactPerson', { length: 255 }).nullable();
      c.text('shippingAddress').nullable();
      c.string('currency', { length: 8 }).nullable();
      money(c, 'conversionRate');
      c.string('buyingPriceList', { length: 64 }).nullable();
      c.string('priceListCurrency', { length: 8 }).nullable();
      money(c, 'plcConversionRate');
      c.string('taxCategory', { length: 64 }).nullable();
      c.string('taxesAndCharges', { length: 64 }).nullable();
      c.string('applyDiscountOn', { length: 32 }).notNull().defaultTo('grandTotal');
      c.decimal('additionalDiscountPercentage', { precision: 9, scale: 4 }).nullable();
      money(c, 'discountAmount');
      money(c, 'baseDiscountAmount');
      c.string('paymentTermsTemplate', { length: 64 }).nullable();
      c.string('tcName', { length: 64 }).nullable();
      c.text('terms').nullable();
      c.text('remarks').nullable();
      c.string('costCenter', { length: 64 }).nullable();
      c.string('project', { length: 64 }).nullable();
      money(c, 'totalQty');
      money(c, 'total');
      money(c, 'baseTotal');
      money(c, 'netTotal');
      money(c, 'baseNetTotal');
      money(c, 'totalTaxesAndCharges');
      money(c, 'baseTotalTaxesAndCharges');
      money(c, 'grandTotal');
      money(c, 'baseGrandTotal');
      money(c, 'roundingAdjustment');
      money(c, 'baseRoundingAdjustment');
      money(c, 'roundedTotal');
      money(c, 'baseRoundedTotal');
      c.text('inWords').nullable();
      c.text('baseInWords').nullable();
      money(c, 'advancePaid');
      c.string('partyAccountCurrency', { length: 8 }).nullable();
      c.decimal('progressReceived', { precision: 7, scale: 2 }).nullable();
      c.decimal('progressInvoiced', { precision: 7, scale: 2 }).nullable();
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
      c.belongsTo('taxCategoryRecord', 'taxCategories', {
        foreignKey: 'taxCategory',
        targetKey: 'id',
        constraints: false,
      });
      c.belongsTo('taxesAndChargesRecord', 'purchaseTaxesAndChargesTemplates', {
        foreignKey: 'taxesAndCharges',
        targetKey: 'id',
        constraints: false,
      });
      c.belongsTo('paymentTermsTemplateRecord', 'paymentTermsTemplates', {
        foreignKey: 'paymentTermsTemplate',
        targetKey: 'id',
        constraints: false,
      });
      c.belongsTo('tcNameRecord', 'termsAndConditions', {
        foreignKey: 'tcName',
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
      c.hasMany('items', 'purchaseOrderItems', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.hasMany('taxes', 'purchaseOrderTaxes', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.hasMany('paymentSchedule', 'purchaseOrderPaymentSchedules', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.hasMany('itemWiseTaxDetails', 'purchaseOrderItemTaxDetails', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      commonIndexes(c, 'purchase_orders');
      c.index(['supplier', 'status'], { name: 'ix_purchase_orders_supplier_status' });
      c.index(['transactionDate', 'id'], { name: 'ix_purchase_orders_transaction_date_id' });
      c.index(['scheduleDate'], { name: 'ix_purchase_orders_schedule_date' });
      c.index(['progressReceived'], { name: 'ix_purchase_orders_progress_received' });
      c.index(['progressInvoiced'], { name: 'ix_purchase_orders_progress_invoiced' });
      c.index(['grandTotal'], { name: 'ix_purchase_orders_grand_total' });
      c.index(['setWarehouse'], { name: 'ix_purchase_orders_set_warehouse' });
      c.index(['currency'], { name: 'ix_purchase_orders_currency' });
      c.index(['buyingPriceList'], { name: 'ix_purchase_orders_buying_price_list' });
      c.index(['taxCategory'], { name: 'ix_purchase_orders_tax_category' });
      c.index(['taxesAndCharges'], { name: 'ix_purchase_orders_taxes_and_charges' });
      c.index(['paymentTermsTemplate'], { name: 'ix_purchase_orders_payment_terms_template' });
      c.index(['costCenter'], { name: 'ix_purchase_orders_cost_center' });
      c.index(['project'], { name: 'ix_purchase_orders_project' });
      c.index(['tcName'], { name: 'ix_purchase_orders_tc_name' });
    });
    if (connection.dialect === 'postgres') {
      const knex = await connection.client<Knex>();
      await knex.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm');
      const found = await knex.raw<{ rows: { schema: string }[] }>(
        "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
      );
      const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
      for (const table of ['purchase_orders'])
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
    await builder.dropCollection('purchaseOrders');
    await builder.dropCollection('purchaseOrderItemTaxDetails');
    await builder.dropCollection('purchaseOrderPaymentSchedules');
    await builder.dropCollection('purchaseOrderTaxes');
    await builder.dropCollection('purchaseOrderItems');
  },
});

export default migration;
