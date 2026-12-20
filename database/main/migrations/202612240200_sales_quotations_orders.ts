import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';

/**
 * Bán hàng dot 1 (docs/design/ban-hang-fields/dot-1-bao-gia-va-don.md 6): the quotation and the sales order get their own fields and
 * their line tables on top of the shells of `202612240110_sales_document_shells` (which already hold the columns every document has,
 * `customer`, `customerName`, `remarks`, and for the order `baseGrandTotal`, `progressDelivered`, `progressInvoiced`). Self-contained:
 * every column is written out here; no foreign keys. `down` drops exactly what `up` adds.
 *
 * The business key of both documents is `number`; it is unique in the registry (`uq_doc_registry_number`), as for every document, so a
 * second document with a number taken answers `ALREADY_EXISTS` there. The customer's own order number is a rule of the order
 * (`SALES_PO_DUPLICATE`), checked under the customer's lock, because the setting `allowAgainstMultiplePo` decides whether it may repeat.
 */
const MONEY = { precision: 21, scale: 9 } as const;
const PERCENT = { precision: 9, scale: 4 } as const;
const PROGRESS = { precision: 7, scale: 2 } as const;
const money = (c: CollectionDefinitionBuilder, ...names: string[]): void => {
  for (const name of names) c.decimal(name, MONEY).nullable();
};
const ref = (c: CollectionDefinitionBuilder, ...names: string[]): void => {
  for (const name of names) c.string(name, { length: 64 }).nullable();
};

const lineBase = (c: CollectionDefinitionBuilder, table: string): void => {
  c.string('id', { length: 64 }).notNull();
  c.string('documentId', { length: 64 }).notNull();
  c.integer('sort').nullable();
  c.primary('id', { name: `pk_${table}` });
  c.index(['documentId'], { name: `ix_${table}_document` });
};

/** What both documents hold in the head: the party's defaults, the price list, the taxes, the discount and the money. */
const headColumns = (c: CollectionDefinitionBuilder): void => {
  c.string('currency', { length: 8 }).nullable();
  money(c, 'conversionRate');
  ref(c, 'sellingPriceList');
  c.string('priceListCurrency', { length: 8 }).nullable();
  money(c, 'plcConversionRate');
  ref(c, 'taxCategory', 'taxesAndCharges');
  c.string('applyDiscountOn', { length: 32 }).notNull().defaultTo('grandTotal');
  c.decimal('additionalDiscountPercentage', PERCENT).nullable();
  money(c, 'discountAmount', 'baseDiscountAmount');
  ref(c, 'paymentTermsTemplate', 'tcName');
  c.text('terms').nullable();
  c.text('customerAddress').nullable();
  c.text('shippingAddress').nullable();
  c.string('contactPerson', { length: 255 }).nullable();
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
    'roundingAdjustment',
    'baseRoundingAdjustment',
    'roundedTotal',
    'baseRoundedTotal',
  );
  c.text('inWords').nullable();
  c.text('baseInWords').nullable();
  c.string('partyAccountCurrency', { length: 8 }).nullable();
};

const itemColumns = (c: CollectionDefinitionBuilder): void => {
  ref(c, 'itemCode');
  c.string('itemName', { length: 255 }).nullable();
  c.text('description').nullable();
  c.string('itemGroup', { length: 255 }).nullable();
  ref(c, 'warehouse');
  money(c, 'qty');
  ref(c, 'uom');
  money(c, 'conversionFactor');
  c.string('stockUom', { length: 64 }).nullable();
  money(
    c,
    'stockQty',
    'priceListRate',
    'basePriceListRate',
  );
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
  ref(c, 'itemTaxTemplate');
  c.text('itemTaxRate').nullable();
  money(c, 'projectedQty', 'actualQty');
};

const taxColumns = (c: CollectionDefinitionBuilder): void => {
  c.string('category', { length: 32 }).notNull().defaultTo('total');
  c.string('addDeductTax', { length: 32 }).notNull().defaultTo('add');
  c.string('chargeType', { length: 32 }).nullable();
  c.integer('rowId').nullable();
  c.boolean('includedInPrintRate').notNull().defaultTo(false);
  ref(c, 'accountHead', 'costCenter');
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
};

const scheduleColumns = (c: CollectionDefinitionBuilder): void => {
  ref(c, 'paymentTerm');
  c.text('description').nullable();
  c.date('dueDate').nullable();
  c.decimal('invoicePortion', PERCENT).nullable();
  money(c, 'paymentAmount');
  ref(c, 'modeOfPayment');
  money(c, 'paidAmount', 'discountedAmount', 'outstanding');
  c.date('discountDate').nullable();
  c.string('discountType', { length: 32 }).notNull().defaultTo('percentage');
  money(c, 'discount', 'basePaymentAmount', 'baseOutstanding', 'basePaidAmount');
  c.string('dueDateBasedOn', { length: 32 }).nullable();
  c.integer('creditDays').nullable();
  c.integer('creditMonths').nullable();
  c.string('discountValidityBasedOn', { length: 32 }).nullable();
  c.integer('discountValidity').nullable();
};

const detailColumns = (c: CollectionDefinitionBuilder): void => {
  ref(c, 'itemRow', 'taxRow');
  money(c, 'rate', 'amount', 'taxableAmount');
};

/** Every table that is new: the line tables of both documents. */
const LINE_TABLES = [
  'quotationItems',
  'quotationTaxes',
  'quotationPaymentSchedules',
  'quotationItemTaxDetails',
  'quotationLostReasons',
  'salesOrderItems',
  'salesOrderTaxes',
  'salesOrderPaymentSchedules',
  'salesOrderItemTaxDetails',
] as const;

const QUOTATION_COLUMNS = [
  'validTill',
  'currency',
  'conversionRate',
  'sellingPriceList',
  'priceListCurrency',
  'plcConversionRate',
  'taxCategory',
  'taxesAndCharges',
  'applyDiscountOn',
  'additionalDiscountPercentage',
  'discountAmount',
  'baseDiscountAmount',
  'paymentTermsTemplate',
  'tcName',
  'terms',
  'customerAddress',
  'shippingAddress',
  'contactPerson',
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
  'inWords',
  'baseInWords',
  'partyAccountCurrency',
  'progressOrdered',
  'isLost',
  'lostAt',
  'lostNote',
  'isExpired',
] as const;

const ORDER_COLUMNS = [
  'deliveryDate',
  'poNo',
  'poDate',
  'currency',
  'conversionRate',
  'sellingPriceList',
  'priceListCurrency',
  'plcConversionRate',
  'taxCategory',
  'taxesAndCharges',
  'applyDiscountOn',
  'additionalDiscountPercentage',
  'discountAmount',
  'baseDiscountAmount',
  'paymentTermsTemplate',
  'tcName',
  'terms',
  'customerAddress',
  'shippingAddress',
  'contactPerson',
  'setWarehouse',
  'skipDeliveryNote',
  'advancePaid',
  'bypassCreditLimitCheck',
  'totalQty',
  'total',
  'baseTotal',
  'netTotal',
  'baseNetTotal',
  'totalTaxesAndCharges',
  'baseTotalTaxesAndCharges',
  'grandTotal',
  'roundingAdjustment',
  'baseRoundingAdjustment',
  'roundedTotal',
  'baseRoundedTotal',
  'inWords',
  'baseInWords',
  'partyAccountCurrency',
] as const;

const QUOTATION_INDEXES = [
  'ix_quotations_valid_till',
  'ix_quotations_progress_ordered',
  'ix_quotations_grand_total',
  'ix_quotations_customer_status',
] as const;
const ORDER_INDEXES = [
  'ix_sales_orders_delivery_date',
  'ix_sales_orders_customer_po_no',
  'ix_sales_orders_progress_delivered',
  'ix_sales_orders_progress_invoiced',
  'ix_sales_orders_grand_total',
  'ix_sales_orders_customer_status',
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612240200_sales_quotations_orders',

  async up({ builder }) {
    await builder.createCollection('quotationItems', (c) => {
      lineBase(c, 'quotation_items');
      itemColumns(c);
      money(c, 'orderedQty');
      c.index(['itemCode', 'documentId'], {
        name: 'ix_quotation_items_item_code_document_id',
      });
    });
    await builder.createCollection('quotationTaxes', (c) => {
      lineBase(c, 'quotation_taxes');
      taxColumns(c);
    });
    await builder.createCollection('quotationPaymentSchedules', (c) => {
      lineBase(c, 'quotation_payment_schedules');
      scheduleColumns(c);
    });
    await builder.createCollection('quotationItemTaxDetails', (c) => {
      lineBase(c, 'quotation_item_tax_details');
      detailColumns(c);
    });
    // The reasons a quotation was lost (quotation.py `lost_reasons`): one row per reason, at least one when it is marked lost.
    await builder.createCollection('quotationLostReasons', (c) => {
      lineBase(c, 'quotation_lost_reasons');
      c.string('lostReason', { length: 255 }).nullable();
    });
    await builder.createCollection('salesOrderItems', (c) => {
      lineBase(c, 'sales_order_items');
      itemColumns(c);
      c.date('deliveryDate').nullable();
      ref(c, 'quotation', 'quotationItem');
      money(c, 'deliveredQty', 'invoicedQty', 'returnedQty');
      c.index(['itemCode', 'documentId'], {
        name: 'ix_sales_order_items_item_code_document_id',
      });
      c.index(['quotationItem'], { name: 'ix_sales_order_items_quotation_item' });
      c.index(['warehouse', 'documentId'], {
        name: 'ix_sales_order_items_warehouse_document_id',
      });
    });
    await builder.createCollection('salesOrderTaxes', (c) => {
      lineBase(c, 'sales_order_taxes');
      taxColumns(c);
    });
    await builder.createCollection('salesOrderPaymentSchedules', (c) => {
      lineBase(c, 'sales_order_payment_schedules');
      scheduleColumns(c);
    });
    await builder.createCollection('salesOrderItemTaxDetails', (c) => {
      lineBase(c, 'sales_order_item_tax_details');
      detailColumns(c);
    });

    await builder.alterCollection('quotations', (c) => {
      c.date('validTill').nullable();
      headColumns(c);
      money(c, 'baseGrandTotal');
      c.decimal('progressOrdered', PROGRESS).notNull().defaultTo(0);
      c.boolean('isLost').notNull().defaultTo(false);
      c.datetimeTz('lostAt').nullable();
      c.text('lostNote').nullable();
      // Set by the nightly job (quotation.py `set_expired_status`) and cleared when the last day is moved forward.
      c.boolean('isExpired').notNull().defaultTo(false);
      c.index(['validTill'], { name: 'ix_quotations_valid_till' });
      c.index(['progressOrdered'], { name: 'ix_quotations_progress_ordered' });
      c.index(['grandTotal'], { name: 'ix_quotations_grand_total' });
      c.index(['customer', 'status'], { name: 'ix_quotations_customer_status' });
    });
    await builder.alterCollection('salesOrders', (c) => {
      c.date('deliveryDate').nullable();
      c.string('poNo', { length: 140 }).nullable();
      c.date('poDate').nullable();
      headColumns(c);
      ref(c, 'setWarehouse');
      c.boolean('skipDeliveryNote').notNull().defaultTo(false);
      money(c, 'advancePaid');
      c.boolean('bypassCreditLimitCheck').notNull().defaultTo(false);
      c.index(['deliveryDate'], { name: 'ix_sales_orders_delivery_date' });
      c.index(['customer', 'poNo'], { name: 'ix_sales_orders_customer_po_no' });
      c.index(['progressDelivered'], { name: 'ix_sales_orders_progress_delivered' });
      c.index(['progressInvoiced'], { name: 'ix_sales_orders_progress_invoiced' });
      c.index(['grandTotal'], { name: 'ix_sales_orders_grand_total' });
      c.index(['customer', 'status'], { name: 'ix_sales_orders_customer_status' });
    });
  },

  async down({ builder }) {
    // Indexes first, in a change of their own: on SQLite one that also drops columns rebuilds the table before the index goes.
    await builder.alterCollection('salesOrders', (c) => {
      for (const name of ORDER_INDEXES) c.dropIndex(name);
    });
    await builder.alterCollection('quotations', (c) => {
      for (const name of QUOTATION_INDEXES) c.dropIndex(name);
    });
    await builder.alterCollection('salesOrders', (c) => {
      c.dropFields(...ORDER_COLUMNS);
    });
    await builder.alterCollection('quotations', (c) => {
      c.dropFields(...QUOTATION_COLUMNS);
    });
    for (const name of [...LINE_TABLES].reverse())
      await builder.dropCollection(name);
  },
});

export default migration;
