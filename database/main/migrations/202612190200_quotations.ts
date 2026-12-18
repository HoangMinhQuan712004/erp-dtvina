import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';

/**
 * Yêu cầu báo giá and Báo giá nhà cung cấp (docs/design/mua-hang-fields/dot-3-yeu-cau-va-hoi-gia.md, mục 3 and 4).
 * Self-contained; no foreign keys. The order lines already name a quotation (202612190100).
 */
const MONEY = { precision: 21, scale: 9 } as const;
const PERCENT = { precision: 9, scale: 4 } as const;
const PROGRESS = { precision: 7, scale: 2 } as const;
const money = (c: CollectionDefinitionBuilder, ...names: string[]): void => {
  for (const name of names) c.decimal(name, MONEY).nullable();
};
const text64 = (
  c: CollectionDefinitionBuilder,
  ...names: string[]
): void => {
  for (const name of names) c.string(name, { length: 64 }).nullable();
};

const header = (c: CollectionDefinitionBuilder): void => {
  c.string('id', { length: 64 }).notNull();
  text64(c, 'number', 'numberingSeriesId');
  c.string('referenceNo', { length: 100 }).nullable();
  text64(c, 'unitId');
  c.string('status', { length: 32 }).notNull().defaultTo('draft');
  c.text('scopeUsers').nullable();
  c.text('scopeUnits').nullable();
  c.text('viewerUsers').nullable();
  c.text('approverUsers').nullable();
  c.text('workUnits').nullable();
  text64(c, 'paramVersionId');
  c.integer('lifecycleVersion').nullable();
  c.datetimeTz('statusChangedAt').nullable();
  c.string('processDefinition', { length: 100 }).nullable();
  text64(c, 'ownerId', 'createdById', 'updatedById');
  c.text('searchText').nullable();
  c.datetime('createdAt').notNull();
  c.datetime('updatedAt').notNull();
};

const line = (c: CollectionDefinitionBuilder, table: string): void => {
  c.string('id', { length: 64 }).notNull();
  c.string('documentId', { length: 64 }).notNull();
  c.integer('sort').nullable();
  c.primary('id', { name: `pk_${table}` });
  c.index(['documentId'], { name: `ix_${table}_document` });
};

const headerIndexes = (
  c: CollectionDefinitionBuilder,
  table: string,
): void => {
  c.primary('id', { name: `pk_${table}` });
  c.index(['createdAt', 'id'], { name: `ix_${table}_created` });
  c.index(['status'], { name: `ix_${table}_status` });
  c.index(['number'], { name: `ix_${table}_number` });
  c.index(['ownerId'], { name: `ix_${table}_owner` });
  c.index(['unitId'], { name: `ix_${table}_unit` });
  c.index(['transactionDate', 'id'], { name: `ix_${table}_date` });
};

const migration: MigrationDefinition = defineMigration({
  name: '202612190200_quotations',
  async up({ builder }) {
    await builder.createCollection('requestForQuotationItems', (c) => {
      line(c, 'rfq_items');
      text64(c, 'itemCode');
      c.string('itemName', { length: 255 }).nullable();
      c.text('description').nullable();
      money(c, 'qty');
      text64(c, 'uom');
      money(c, 'conversionFactor');
      text64(c, 'stockUom');
      money(c, 'stockQty');
      text64(c, 'warehouse');
      c.date('scheduleDate').nullable();
      text64(c, 'materialRequest', 'materialRequestItem');
      c.index(['itemCode', 'documentId'], { name: 'ix_rfq_items_item' });
      c.index(['materialRequest'], { name: 'ix_rfq_items_material_request' });
    });
    await builder.createCollection('requestForQuotationSuppliers', (c) => {
      line(c, 'rfq_suppliers');
      text64(c, 'supplier');
      c.string('supplierName', { length: 255 }).nullable();
      c.string('contactPerson', { length: 255 }).nullable();
      c.string('email', { length: 255 }).nullable();
      c.boolean('sendEmail').notNull().defaultTo(true);
      c.datetimeTz('emailSentAt').nullable();
      text64(c, 'emailKey');
      c.string('quoteStatus', { length: 16 }).notNull().defaultTo('pending');
    });
    await builder.createCollection('requestForQuotations', (c) => {
      header(c);
      c.date('transactionDate').nullable();
      c.date('scheduleDate').nullable();
      text64(c, 'deliveryWarehouse');
      c.string('subject', { length: 255 }).nullable();
      c.text('messageToSupplier').nullable();
      text64(c, 'tcName');
      c.text('terms').nullable();
      c.text('remarks').nullable();
      c.string('itemSummary', { length: 500 }).nullable();
      c.string('supplierSummary', { length: 500 }).nullable();
      c.integer('supplierCount').nullable();
      c.decimal('progressQuoted', PROGRESS).notNull().defaultTo(0);
      headerIndexes(c, 'rfqs');
      c.index(['progressQuoted'], { name: 'ix_rfqs_quoted' });
    });

    await builder.createCollection('supplierQuotationItems', (c) => {
      line(c, 'sq_items');
      text64(c, 'itemCode');
      c.string('itemName', { length: 255 }).nullable();
      c.text('description').nullable();
      c.string('itemGroup', { length: 255 }).nullable();
      money(c, 'qty');
      text64(c, 'uom');
      money(c, 'conversionFactor');
      text64(c, 'stockUom');
      money(c, 'stockQty', 'priceListRate');
      c.decimal('discountPercentage', PERCENT).nullable();
      money(
        c,
        'discountAmount',
        'rate',
        'amount',
        'netRate',
        'netAmount',
        'baseRate',
        'baseAmount',
        'baseNetRate',
        'baseNetAmount',
      );
      text64(c, 'itemTaxTemplate');
      c.text('itemTaxRate').nullable();
      c.integer('leadTimeDays').nullable();
      text64(
        c,
        'requestForQuotationItem',
        'materialRequest',
        'materialRequestItem',
      );
      money(c, 'orderedQty');
      c.index(['itemCode', 'documentId'], { name: 'ix_sq_items_item' });
      c.index(['requestForQuotationItem'], { name: 'ix_sq_items_rfq_item' });
      c.index(['materialRequest'], { name: 'ix_sq_items_material_request' });
    });
    await builder.createCollection('supplierQuotationTaxes', (c) => {
      line(c, 'sq_taxes');
      c.string('category', { length: 32 }).notNull().defaultTo('total');
      c.string('addDeductTax', { length: 32 }).notNull().defaultTo('add');
      c.string('chargeType', { length: 32 }).nullable();
      c.integer('rowId').nullable();
      c.boolean('includedInPrintRate').notNull().defaultTo(false);
      text64(c, 'accountHead', 'costCenter');
      c.text('description').nullable();
      money(
        c,
        'rate',
        'taxAmount',
        'taxAmountAfterDiscountAmount',
        'total',
        'baseTaxAmount',
        'baseTotal',
        'baseTaxAmountAfterDiscountAmount',
      );
      c.string('accountCurrency', { length: 8 }).nullable();
      money(c, 'netAmount', 'baseNetAmount');
      c.boolean('setByItemTaxTemplate').notNull().defaultTo(false);
      c.boolean('dontRecomputeTax').notNull().defaultTo(false);
      c.boolean('vatDeductible').notNull().defaultTo(true);
    });
    await builder.createCollection('supplierQuotations', (c) => {
      header(c);
      text64(c, 'supplier');
      c.string('supplierName', { length: 255 }).nullable();
      c.date('transactionDate').nullable();
      c.date('validTill').nullable();
      // The last day of the price, 9999-12-31 when there is none: "Hết hạn" is one comparison with today.
      c.date('validThrough').nullable();
      c.string('quotationNumber', { length: 140 }).nullable();
      text64(c, 'requestForQuotation', 'rfqNumber');
      c.string('currency', { length: 8 }).nullable();
      money(c, 'conversionRate');
      c.integer('deliveryDays').nullable();
      text64(c, 'paymentTermsTemplate', 'taxCategory', 'taxesAndCharges');
      c.string('applyDiscountOn', { length: 16 }).nullable();
      c.decimal('additionalDiscountPercentage', PERCENT).nullable();
      money(c, 'discountAmount', 'baseDiscountAmount');
      text64(c, 'tcName');
      c.text('terms').nullable();
      c.text('remarks').nullable();
      money(
        c,
        'totalQty',
        'total',
        'baseTotal',
        'netTotal',
        'baseNetTotal',
        'totalTaxesAndCharges',
        'baseTotalTaxesAndCharges',
        'grandTotal',
        'baseGrandTotal',
        'roundingAdjustment',
        'baseRoundingAdjustment',
        'roundedTotal',
        'baseRoundedTotal',
      );
      c.text('inWords').nullable();
      c.text('baseInWords').nullable();
      c.decimal('progressOrdered', PROGRESS).notNull().defaultTo(0);
      headerIndexes(c, 'sqs');
      c.index(['status', 'validThrough'], { name: 'ix_sqs_valid' });
      c.index(['progressOrdered'], { name: 'ix_sqs_ordered' });
      c.index(['requestForQuotation'], { name: 'ix_sqs_rfq' });
      c.index(['supplier', 'transactionDate'], { name: 'ix_sqs_supplier' });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('supplierQuotations');
    await builder.dropCollection('supplierQuotationTaxes');
    await builder.dropCollection('supplierQuotationItems');
    await builder.dropCollection('requestForQuotations');
    await builder.dropCollection('requestForQuotationSuppliers');
    await builder.dropCollection('requestForQuotationItems');
  },
});

export default migration;
