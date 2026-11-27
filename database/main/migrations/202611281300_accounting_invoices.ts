import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Step B6b of the accounting plan (docs/design/accounting-plan.md; docs/design/accounting-fields/hoa-don.md, 1.1 to 1.10): the
 * sales invoice (Hoá đơn bán) and the purchase invoice (Hoá đơn mua) with their five line tables each: the items, the taxes, the
 * advances, the payment schedule and the item wise tax detail.
 *
 * - The header tables carry the common columns of a document table (`.agents/rules/documents.md`, `process.md`), the posting path's
 *   `postingStatus`, and every stage-1 field of 1.1 and 1.7, including the "3, lưu từ GĐ1" `base_*` and currency columns. Not here:
 *   `company` (erp2 has one company), `naming_series` (the numbering patterns), `project`, `tax_category`, the recurrence and the
 *   Indian and stock fields (stage 2 and 3, not made). The payment status of ERPNext's `status` is `paymentStatus`, the document's
 *   own `status` being the approval step.
 * - The line tables carry the columns of 1.2 to 1.6 and 1.8 to 1.10 the same way. Every line table belongs to one invoice type, so
 *   the schedule and the item wise detail are made once for each.
 * - Indexes: the newest-first list order, every filterable column, every column naming a catalog record, the party and
 *   `returnAgainst` (what returns an invoice is one read), `outstandingAmount` and `dueDate` with the status (the overdue sweep),
 *   and on each line table `documentId` and its catalog or filterable columns. On PostgreSQL the trigram GIN indexes of the five
 *   scope lists and of the search text. A ledger line outlives the invoice's lines, so no table here has a foreign key.
 *
 * Self-contained: every column is written out here, never imported from the type declarations. `down` drops the twelve tables.
 */

const money = (c: CollectionDefinitionBuilder, name: string): void => {
  c.decimal(name, { precision: 21, scale: 9 }).nullable();
};



async function createSalesInvoiceItems(builder: Parameters<MigrationDefinition['up']>[0]['builder']): Promise<void> {
  await builder.createCollection('salesInvoiceItems', (c) => {
    c.string('id', { length: 64 }).notNull();
    c.string('documentId', { length: 64 }).notNull();
    c.integer('sort').nullable();
    c.string('itemCode', { length: 64 }).nullable();
    c.string('itemName', { length: 255 }).nullable();
    c.text('description').nullable();
    money(c, 'qty');
    c.string('stockUom', { length: 64 }).nullable();
    c.string('uom', { length: 64 }).nullable();
    money(c, 'conversionFactor');
    money(c, 'stockQty');
    money(c, 'priceListRate');
    money(c, 'basePriceListRate');
    c.string('marginType', { length: 32 }).nullable();
    money(c, 'marginRateOrAmount');
    money(c, 'rateWithMargin');
    c.decimal('discountPercentage', { precision: 9, scale: 4 }).nullable();
    money(c, 'discountAmount');
    money(c, 'baseRateWithMargin');
    money(c, 'rate');
    money(c, 'amount');
    money(c, 'baseRate');
    money(c, 'baseAmount');
    money(c, 'netRate');
    money(c, 'netAmount');
    money(c, 'baseNetRate');
    money(c, 'baseNetAmount');
    c.string('incomeAccount', { length: 64 }).nullable();
    c.string('itemTaxTemplate', { length: 64 }).nullable();
    c.string('costCenter', { length: 64 }).nullable();
    c.string('itemGroup', { length: 64 }).nullable();
    c.text('itemTaxRate').nullable();
    c.string('salesInvoiceItem', { length: 64 }).nullable();
    money(c, 'stockUomRate');
    c.string('discountAccount', { length: 64 }).nullable();
    money(c, 'distributedDiscountAmount');
    c.primary('id', { name: 'pk_sales_invoice_items' });
    c.index(['documentId'], { name: 'ix_sales_invoice_items_document' });
    c.index(['marginType', 'documentId'], { name: 'ix_sales_invoice_items_margin_type' });
    c.index(['itemCode', 'documentId'], { name: 'ix_sales_invoice_items_item_code' });
    c.index(['stockUom', 'documentId'], { name: 'ix_sales_invoice_items_stock_uom' });
    c.index(['uom', 'documentId'], { name: 'ix_sales_invoice_items_uom' });
    c.index(['incomeAccount', 'documentId'], { name: 'ix_sales_invoice_items_income_account' });
    c.index(['itemTaxTemplate', 'documentId'], { name: 'ix_sales_invoice_items_item_tax_template' });
    c.index(['costCenter', 'documentId'], { name: 'ix_sales_invoice_items_cost_center' });
    c.index(['itemGroup', 'documentId'], { name: 'ix_sales_invoice_items_item_group' });
    c.index(['discountAccount', 'documentId'], { name: 'ix_sales_invoice_items_discount_account' });
  });
}

async function createSalesInvoiceTaxes(builder: Parameters<MigrationDefinition['up']>[0]['builder']): Promise<void> {
  await builder.createCollection('salesInvoiceTaxes', (c) => {
    c.string('id', { length: 64 }).notNull();
    c.string('documentId', { length: 64 }).notNull();
    c.integer('sort').nullable();
    c.string('chargeType', { length: 32 }).nullable();
    c.integer('rowId').nullable();
    c.string('accountHead', { length: 64 }).nullable();
    c.string('costCenter', { length: 64 }).nullable();
    c.text('description').nullable();
    c.boolean('includedInPrintRate').notNull().defaultTo(false);
    money(c, 'rate');
    money(c, 'taxAmount');
    money(c, 'total');
    money(c, 'taxAmountAfterDiscountAmount');
    money(c, 'baseTaxAmount');
    money(c, 'baseTotal');
    money(c, 'baseTaxAmountAfterDiscountAmount');
    c.boolean('dontRecomputeTax').notNull().defaultTo(false);
    c.string('accountCurrency', { length: 8 }).nullable();
    money(c, 'netAmount');
    money(c, 'baseNetAmount');
    c.boolean('setByItemTaxTemplate').notNull().defaultTo(false);
    c.primary('id', { name: 'pk_sales_invoice_taxes' });
    c.index(['documentId'], { name: 'ix_sales_invoice_taxes_document' });
    c.index(['chargeType', 'documentId'], { name: 'ix_sales_invoice_taxes_charge_type' });
    c.index(['accountHead', 'documentId'], { name: 'ix_sales_invoice_taxes_account_head' });
    c.index(['costCenter', 'documentId'], { name: 'ix_sales_invoice_taxes_cost_center' });
  });
}

async function createSalesInvoiceAdvances(builder: Parameters<MigrationDefinition['up']>[0]['builder']): Promise<void> {
  await builder.createCollection('salesInvoiceAdvances', (c) => {
    c.string('id', { length: 64 }).notNull();
    c.string('documentId', { length: 64 }).notNull();
    c.integer('sort').nullable();
    c.string('referenceType', { length: 32 }).nullable();
    c.string('referenceName', { length: 64 }).nullable();
    c.text('remarks').nullable();
    c.string('referenceRow', { length: 64 }).nullable();
    money(c, 'advanceAmount');
    money(c, 'allocatedAmount');
    c.primary('id', { name: 'pk_sales_invoice_advances' });
    c.index(['documentId'], { name: 'ix_sales_invoice_advances_document' });
    c.index(['referenceType', 'documentId'], { name: 'ix_sales_invoice_advances_reference_type' });
  });
}

async function createSalesInvoicePaymentSchedule(builder: Parameters<MigrationDefinition['up']>[0]['builder']): Promise<void> {
  await builder.createCollection('salesInvoicePaymentSchedule', (c) => {
    c.string('id', { length: 64 }).notNull();
    c.string('documentId', { length: 64 }).notNull();
    c.integer('sort').nullable();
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
    c.primary('id', { name: 'pk_sales_invoice_payment_schedule' });
    c.index(['documentId'], { name: 'ix_sales_invoice_payment_schedule_document' });
    c.index(['discountType', 'documentId'], { name: 'ix_sales_invoice_payment_schedule_discount_type' });
    c.index(['dueDateBasedOn', 'documentId'], { name: 'ix_sales_invoice_payment_schedule_due_date_based_on' });
    c.index(['discountValidityBasedOn', 'documentId'], { name: 'ix_sales_invoice_payment_schedule_discount_validity_based_on' });
    c.index(['paymentTerm', 'documentId'], { name: 'ix_sales_invoice_payment_schedule_payment_term' });
    c.index(['dueDate', 'documentId'], { name: 'ix_sales_invoice_payment_schedule_due_date' });
    c.index(['modeOfPayment', 'documentId'], { name: 'ix_sales_invoice_payment_schedule_mode_of_payment' });
  });
}

async function createSalesInvoiceItemWiseTaxDetails(builder: Parameters<MigrationDefinition['up']>[0]['builder']): Promise<void> {
  await builder.createCollection('salesInvoiceItemWiseTaxDetails', (c) => {
    c.string('id', { length: 64 }).notNull();
    c.string('documentId', { length: 64 }).notNull();
    c.integer('sort').nullable();
    c.string('itemRow', { length: 64 }).nullable();
    c.string('taxRow', { length: 64 }).nullable();
    money(c, 'rate');
    money(c, 'amount');
    money(c, 'taxableAmount');
    c.primary('id', { name: 'pk_sales_invoice_item_wise_tax_details' });
    c.index(['documentId'], { name: 'ix_sales_invoice_item_wise_tax_details_document' });
  });
}


async function createPurchaseInvoiceItems(builder: Parameters<MigrationDefinition['up']>[0]['builder']): Promise<void> {
  await builder.createCollection('purchaseInvoiceItems', (c) => {
    c.string('id', { length: 64 }).notNull();
    c.string('documentId', { length: 64 }).notNull();
    c.integer('sort').nullable();
    c.string('itemCode', { length: 64 }).nullable();
    c.string('itemName', { length: 255 }).nullable();
    c.text('description').nullable();
    money(c, 'qty');
    c.string('stockUom', { length: 64 }).nullable();
    c.string('uom', { length: 64 }).nullable();
    money(c, 'conversionFactor');
    money(c, 'stockQty');
    money(c, 'priceListRate');
    c.decimal('discountPercentage', { precision: 9, scale: 4 }).nullable();
    money(c, 'discountAmount');
    money(c, 'basePriceListRate');
    money(c, 'rate');
    money(c, 'amount');
    money(c, 'baseRate');
    money(c, 'baseAmount');
    money(c, 'netRate');
    money(c, 'netAmount');
    money(c, 'baseNetRate');
    money(c, 'baseNetAmount');
    c.string('expenseAccount', { length: 64 }).nullable();
    c.string('itemTaxTemplate', { length: 64 }).nullable();
    c.string('costCenter', { length: 64 }).nullable();
    c.string('itemGroup', { length: 64 }).nullable();
    c.text('itemTaxRate').nullable();
    c.string('purchaseInvoiceItem', { length: 64 }).nullable();
    money(c, 'stockUomRate');
    c.string('marginType', { length: 32 }).nullable();
    money(c, 'marginRateOrAmount');
    money(c, 'rateWithMargin');
    money(c, 'baseRateWithMargin');
    money(c, 'distributedDiscountAmount');
    c.primary('id', { name: 'pk_purchase_invoice_items' });
    c.index(['documentId'], { name: 'ix_purchase_invoice_items_document' });
    c.index(['marginType', 'documentId'], { name: 'ix_purchase_invoice_items_margin_type' });
    c.index(['itemCode', 'documentId'], { name: 'ix_purchase_invoice_items_item_code' });
    c.index(['stockUom', 'documentId'], { name: 'ix_purchase_invoice_items_stock_uom' });
    c.index(['uom', 'documentId'], { name: 'ix_purchase_invoice_items_uom' });
    c.index(['expenseAccount', 'documentId'], { name: 'ix_purchase_invoice_items_expense_account' });
    c.index(['itemTaxTemplate', 'documentId'], { name: 'ix_purchase_invoice_items_item_tax_template' });
    c.index(['costCenter', 'documentId'], { name: 'ix_purchase_invoice_items_cost_center' });
    c.index(['itemGroup', 'documentId'], { name: 'ix_purchase_invoice_items_item_group' });
  });
}

async function createPurchaseInvoiceTaxes(builder: Parameters<MigrationDefinition['up']>[0]['builder']): Promise<void> {
  await builder.createCollection('purchaseInvoiceTaxes', (c) => {
    c.string('id', { length: 64 }).notNull();
    c.string('documentId', { length: 64 }).notNull();
    c.integer('sort').nullable();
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
    c.primary('id', { name: 'pk_purchase_invoice_taxes' });
    c.index(['documentId'], { name: 'ix_purchase_invoice_taxes_document' });
    c.index(['chargeType', 'documentId'], { name: 'ix_purchase_invoice_taxes_charge_type' });
    c.index(['category', 'documentId'], { name: 'ix_purchase_invoice_taxes_category' });
    c.index(['addDeductTax', 'documentId'], { name: 'ix_purchase_invoice_taxes_add_deduct_tax' });
    c.index(['accountHead', 'documentId'], { name: 'ix_purchase_invoice_taxes_account_head' });
    c.index(['costCenter', 'documentId'], { name: 'ix_purchase_invoice_taxes_cost_center' });
  });
}

async function createPurchaseInvoiceAdvances(builder: Parameters<MigrationDefinition['up']>[0]['builder']): Promise<void> {
  await builder.createCollection('purchaseInvoiceAdvances', (c) => {
    c.string('id', { length: 64 }).notNull();
    c.string('documentId', { length: 64 }).notNull();
    c.integer('sort').nullable();
    c.string('referenceType', { length: 32 }).nullable();
    c.string('referenceName', { length: 64 }).nullable();
    c.text('remarks').nullable();
    c.string('referenceRow', { length: 64 }).nullable();
    money(c, 'advanceAmount');
    money(c, 'allocatedAmount');
    c.primary('id', { name: 'pk_purchase_invoice_advances' });
    c.index(['documentId'], { name: 'ix_purchase_invoice_advances_document' });
    c.index(['referenceType', 'documentId'], { name: 'ix_purchase_invoice_advances_reference_type' });
  });
}

async function createPurchaseInvoicePaymentSchedule(builder: Parameters<MigrationDefinition['up']>[0]['builder']): Promise<void> {
  await builder.createCollection('purchaseInvoicePaymentSchedule', (c) => {
    c.string('id', { length: 64 }).notNull();
    c.string('documentId', { length: 64 }).notNull();
    c.integer('sort').nullable();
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
    c.primary('id', { name: 'pk_purchase_invoice_payment_schedule' });
    c.index(['documentId'], { name: 'ix_purchase_invoice_payment_schedule_document' });
    c.index(['discountType', 'documentId'], { name: 'ix_purchase_invoice_payment_schedule_discount_type' });
    c.index(['dueDateBasedOn', 'documentId'], { name: 'ix_purchase_invoice_payment_schedule_due_date_based_on' });
    c.index(['discountValidityBasedOn', 'documentId'], { name: 'ix_purchase_invoice_payment_schedule_discount_validity_based_on' });
    c.index(['paymentTerm', 'documentId'], { name: 'ix_purchase_invoice_payment_schedule_payment_term' });
    c.index(['dueDate', 'documentId'], { name: 'ix_purchase_invoice_payment_schedule_due_date' });
    c.index(['modeOfPayment', 'documentId'], { name: 'ix_purchase_invoice_payment_schedule_mode_of_payment' });
  });
}

async function createPurchaseInvoiceItemWiseTaxDetails(builder: Parameters<MigrationDefinition['up']>[0]['builder']): Promise<void> {
  await builder.createCollection('purchaseInvoiceItemWiseTaxDetails', (c) => {
    c.string('id', { length: 64 }).notNull();
    c.string('documentId', { length: 64 }).notNull();
    c.integer('sort').nullable();
    c.string('itemRow', { length: 64 }).nullable();
    c.string('taxRow', { length: 64 }).nullable();
    money(c, 'rate');
    money(c, 'amount');
    money(c, 'taxableAmount');
    c.primary('id', { name: 'pk_purchase_invoice_item_wise_tax_details' });
    c.index(['documentId'], { name: 'ix_purchase_invoice_item_wise_tax_details_document' });
  });
}

const HEADER_COMMON = (c: CollectionDefinitionBuilder, table: string): void => {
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
  // The posting path's own column (accounting.md 3.4): pending, posted, reversed. Not a field.
  c.string('postingStatus', { length: 16 }).nullable();
  c.string('ownerId', { length: 64 }).nullable();
  c.string('createdById', { length: 64 }).nullable();
  c.string('updatedById', { length: 64 }).nullable();
  c.text('searchText').nullable();
  void table;
};


async function createSalesInvoices(builder: Parameters<MigrationDefinition['up']>[0]['builder']): Promise<void> {
  await builder.createCollection('salesInvoices', (c) => {
    HEADER_COMMON(c, 'sales_invoices');
    c.string('customer', { length: 64 }).nullable();
    c.text('customerName').nullable();
    c.string('taxId', { length: 64 }).nullable();
    c.boolean('isReturn').notNull().defaultTo(false);
    c.string('costCenter', { length: 64 }).nullable();
    c.date('postingDate').nullable();
    c.string('postingTime', { length: 8 }).nullable();
    c.boolean('setPostingTime').notNull().defaultTo(false);
    c.date('dueDate').nullable();
    c.string('returnAgainst', { length: 64 }).nullable();
    c.string('poNo', { length: 140 }).nullable();
    c.date('poDate').nullable();
    c.text('addressDisplay').nullable();
    c.text('contactDisplay').nullable();
    c.text('contactMobile').nullable();
    c.string('contactEmail', { length: 255 }).nullable();
    c.string('territory', { length: 64 }).nullable();
    c.text('companyAddressDisplay').nullable();
    c.string('currency', { length: 8 }).nullable();
    money(c, 'conversionRate');
    c.string('sellingPriceList', { length: 64 }).nullable();
    c.string('priceListCurrency', { length: 8 }).nullable();
    money(c, 'plcConversionRate');
    money(c, 'totalQty');
    money(c, 'baseTotal');
    money(c, 'baseNetTotal');
    money(c, 'total');
    money(c, 'netTotal');
    c.string('taxesAndCharges', { length: 64 }).nullable();
    c.text('otherChargesCalculation').nullable();
    money(c, 'baseTotalTaxesAndCharges');
    money(c, 'totalTaxesAndCharges');
    c.string('applyDiscountOn', { length: 32 }).notNull().defaultTo('grandTotal');
    money(c, 'baseDiscountAmount');
    money(c, 'additionalDiscountPercentage');
    money(c, 'discountAmount');
    money(c, 'baseGrandTotal');
    money(c, 'baseRoundingAdjustment');
    money(c, 'baseRoundedTotal');
    c.text('baseInWords').nullable();
    money(c, 'grandTotal');
    money(c, 'roundingAdjustment');
    money(c, 'roundedTotal');
    c.text('inWords').nullable();
    money(c, 'totalAdvance');
    money(c, 'outstandingAmount');
    c.boolean('allocateAdvancesAutomatically').notNull().defaultTo(false);
    c.string('paymentTermsTemplate', { length: 64 }).nullable();
    c.string('customerGroup', { length: 64 }).nullable();
    c.string('paymentStatus', { length: 32 }).notNull().defaultTo('draft');
    c.string('debitTo', { length: 64 }).nullable();
    c.string('partyAccountCurrency', { length: 8 }).nullable();
    c.boolean('isOpening').notNull().defaultTo(false);
    c.text('remarks').nullable();
    c.text('againstIncomeAccount').nullable();
    c.string('companyTaxId', { length: 64 }).nullable();
    c.boolean('isDebitNote').notNull().defaultTo(false);
    c.boolean('disableRoundedTotal').notNull().defaultTo(false);
    c.string('additionalDiscountAccount', { length: 64 }).nullable();
    c.boolean('ignoreDefaultPaymentTermsTemplate').notNull().defaultTo(false);
    c.boolean('isCashOrNonTradeDiscount').notNull().defaultTo(false);
    c.boolean('onlyIncludeAllocatedPayments').notNull().defaultTo(false);
    c.boolean('useCompanyRoundoffCostCenter').notNull().defaultTo(false);
    c.boolean('updateOutstandingForSelf').notNull().defaultTo(true);
    c.datetime('createdAt').notNull();
    c.datetime('updatedAt').notNull();
    c.belongsTo('customerRecord', 'customers', { foreignKey: 'customer', targetKey: 'id', constraints: false });
    c.belongsTo('costCenterRecord', 'costCenters', { foreignKey: 'costCenter', targetKey: 'id', constraints: false });
    c.belongsTo('territoryRecord', 'territories', { foreignKey: 'territory', targetKey: 'id', constraints: false });
    c.belongsTo('sellingPriceListRecord', 'priceLists', { foreignKey: 'sellingPriceList', targetKey: 'id', constraints: false });
    c.belongsTo('taxesAndChargesRecord', 'salesTaxesAndChargesTemplates', { foreignKey: 'taxesAndCharges', targetKey: 'id', constraints: false });
    c.belongsTo('paymentTermsTemplateRecord', 'paymentTermsTemplates', { foreignKey: 'paymentTermsTemplate', targetKey: 'id', constraints: false });
    c.belongsTo('customerGroupRecord', 'customerGroups', { foreignKey: 'customerGroup', targetKey: 'id', constraints: false });
    c.belongsTo('debitToRecord', 'accounts', { foreignKey: 'debitTo', targetKey: 'id', constraints: false });
    c.belongsTo('additionalDiscountAccountRecord', 'accounts', { foreignKey: 'additionalDiscountAccount', targetKey: 'id', constraints: false });
    c.hasMany('items', 'salesInvoiceItems', { foreignKey: 'documentId', sourceKey: 'id', constraints: false });
    c.hasMany('taxes', 'salesInvoiceTaxes', { foreignKey: 'documentId', sourceKey: 'id', constraints: false });
    c.hasMany('advances', 'salesInvoiceAdvances', { foreignKey: 'documentId', sourceKey: 'id', constraints: false });
    c.hasMany('paymentSchedule', 'salesInvoicePaymentSchedule', { foreignKey: 'documentId', sourceKey: 'id', constraints: false });
    c.hasMany('itemWiseTaxDetails', 'salesInvoiceItemWiseTaxDetails', { foreignKey: 'documentId', sourceKey: 'id', constraints: false });
    c.primary('id', { name: 'pk_sales_invoices' });
    c.index(['createdAt', 'id'], { name: 'ix_sales_invoices_created' });
    c.index(['postingStatus'], { name: 'ix_sales_invoices_posting_status' });
    c.index(['status'], { name: 'ix_sales_invoices_status' });
    c.index(['number'], { name: 'ix_sales_invoices_number' });
    c.index(['ownerId'], { name: 'ix_sales_invoices_owner_id' });
    c.index(['unitId'], { name: 'ix_sales_invoices_unit_id' });
    c.index(['customer'], { name: 'ix_sales_invoices_customer' });
    c.index(['isReturn'], { name: 'ix_sales_invoices_is_return' });
    c.index(['costCenter'], { name: 'ix_sales_invoices_cost_center' });
    c.index(['postingDate'], { name: 'ix_sales_invoices_posting_date' });
    c.index(['dueDate'], { name: 'ix_sales_invoices_due_date' });
    c.index(['territory'], { name: 'ix_sales_invoices_territory' });
    c.index(['sellingPriceList'], { name: 'ix_sales_invoices_selling_price_list' });
    c.index(['taxesAndCharges'], { name: 'ix_sales_invoices_taxes_and_charges' });
    c.index(['outstandingAmount'], { name: 'ix_sales_invoices_outstanding_amount' });
    c.index(['paymentTermsTemplate'], { name: 'ix_sales_invoices_payment_terms_template' });
    c.index(['customerGroup'], { name: 'ix_sales_invoices_customer_group' });
    c.index(['paymentStatus'], { name: 'ix_sales_invoices_payment_status' });
    c.index(['applyDiscountOn'], { name: 'ix_sales_invoices_apply_discount_on' });
    c.index(['debitTo'], { name: 'ix_sales_invoices_debit_to' });
    c.index(['isOpening'], { name: 'ix_sales_invoices_is_opening' });
    c.index(['isDebitNote'], { name: 'ix_sales_invoices_is_debit_note' });
    c.index(['additionalDiscountAccount'], { name: 'ix_sales_invoices_additional_discount_account' });
    c.index(['returnAgainst'], { name: 'ix_sales_invoices_return_against' });
    c.index(['paymentStatus', 'dueDate'], { name: 'ix_sales_invoices_status_due' });
  });
}

async function createPurchaseInvoices(builder: Parameters<MigrationDefinition['up']>[0]['builder']): Promise<void> {
  await builder.createCollection('purchaseInvoices', (c) => {
    HEADER_COMMON(c, 'purchase_invoices');
    c.string('supplier', { length: 64 }).nullable();
    c.string('supplierName', { length: 255 }).nullable();
    c.string('taxId', { length: 64 }).nullable();
    c.date('dueDate').nullable();
    c.boolean('isPaid').notNull().defaultTo(false);
    c.boolean('isReturn').notNull().defaultTo(false);
    c.string('costCenter', { length: 64 }).nullable();
    c.date('postingDate').nullable();
    c.string('postingTime', { length: 8 }).nullable();
    c.boolean('setPostingTime').notNull().defaultTo(false);
    c.boolean('onHold').notNull().defaultTo(false);
    c.date('releaseDate').nullable();
    c.text('holdComment').nullable();
    c.string('billNo', { length: 140 }).nullable();
    c.date('billDate').nullable();
    c.string('returnAgainst', { length: 64 }).nullable();
    c.text('addressDisplay').nullable();
    c.text('contactDisplay').nullable();
    c.text('contactMobile').nullable();
    c.text('contactEmail').nullable();
    c.string('currency', { length: 8 }).nullable();
    money(c, 'conversionRate');
    c.string('buyingPriceList', { length: 64 }).nullable();
    c.string('priceListCurrency', { length: 8 }).nullable();
    money(c, 'plcConversionRate');
    money(c, 'totalQty');
    money(c, 'baseTotal');
    money(c, 'baseNetTotal');
    money(c, 'total');
    money(c, 'netTotal');
    c.string('taxesAndCharges', { length: 64 }).nullable();
    c.text('otherChargesCalculation').nullable();
    money(c, 'baseTaxesAndChargesAdded');
    money(c, 'baseTaxesAndChargesDeducted');
    money(c, 'baseTotalTaxesAndCharges');
    money(c, 'taxesAndChargesAdded');
    money(c, 'taxesAndChargesDeducted');
    money(c, 'totalTaxesAndCharges');
    c.string('applyDiscountOn', { length: 32 }).notNull().defaultTo('grandTotal');
    money(c, 'baseDiscountAmount');
    money(c, 'additionalDiscountPercentage');
    money(c, 'discountAmount');
    money(c, 'baseGrandTotal');
    money(c, 'baseRoundingAdjustment');
    money(c, 'baseRoundedTotal');
    c.string('baseInWords', { length: 255 }).nullable();
    money(c, 'grandTotal');
    money(c, 'roundingAdjustment');
    money(c, 'roundedTotal');
    c.string('inWords', { length: 255 }).nullable();
    money(c, 'totalAdvance');
    money(c, 'outstandingAmount');
    c.boolean('disableRoundedTotal').notNull().defaultTo(false);
    c.string('modeOfPayment', { length: 64 }).nullable();
    c.string('cashBankAccount', { length: 64 }).nullable();
    c.date('clearanceDate').nullable();
    money(c, 'paidAmount');
    money(c, 'basePaidAmount');
    money(c, 'writeOffAmount');
    money(c, 'baseWriteOffAmount');
    c.string('writeOffAccount', { length: 64 }).nullable();
    c.string('writeOffCostCenter', { length: 64 }).nullable();
    c.boolean('allocateAdvancesAutomatically').notNull().defaultTo(false);
    c.string('paymentTermsTemplate', { length: 64 }).nullable();
    c.string('creditTo', { length: 64 }).nullable();
    c.string('partyAccountCurrency', { length: 8 }).nullable();
    c.boolean('isOpening').notNull().defaultTo(false);
    c.text('againstExpenseAccount').nullable();
    c.string('paymentStatus', { length: 32 }).notNull().defaultTo('draft');
    c.text('remarks').nullable();
    c.text('billingAddressDisplay').nullable();
    c.boolean('ignoreDefaultPaymentTermsTemplate').notNull().defaultTo(false);
    c.boolean('onlyIncludeAllocatedPayments').notNull().defaultTo(false);
    c.boolean('useCompanyRoundoffCostCenter').notNull().defaultTo(false);
    c.string('supplierGroup', { length: 64 }).nullable();
    c.boolean('updateOutstandingForSelf').notNull().defaultTo(true);
    c.datetime('createdAt').notNull();
    c.datetime('updatedAt').notNull();
    c.belongsTo('supplierRecord', 'suppliers', { foreignKey: 'supplier', targetKey: 'id', constraints: false });
    c.belongsTo('costCenterRecord', 'costCenters', { foreignKey: 'costCenter', targetKey: 'id', constraints: false });
    c.belongsTo('buyingPriceListRecord', 'priceLists', { foreignKey: 'buyingPriceList', targetKey: 'id', constraints: false });
    c.belongsTo('taxesAndChargesRecord', 'purchaseTaxesAndChargesTemplates', { foreignKey: 'taxesAndCharges', targetKey: 'id', constraints: false });
    c.belongsTo('modeOfPaymentRecord', 'modeOfPayments', { foreignKey: 'modeOfPayment', targetKey: 'id', constraints: false });
    c.belongsTo('cashBankAccountRecord', 'accounts', { foreignKey: 'cashBankAccount', targetKey: 'id', constraints: false });
    c.belongsTo('writeOffAccountRecord', 'accounts', { foreignKey: 'writeOffAccount', targetKey: 'id', constraints: false });
    c.belongsTo('writeOffCostCenterRecord', 'costCenters', { foreignKey: 'writeOffCostCenter', targetKey: 'id', constraints: false });
    c.belongsTo('paymentTermsTemplateRecord', 'paymentTermsTemplates', { foreignKey: 'paymentTermsTemplate', targetKey: 'id', constraints: false });
    c.belongsTo('creditToRecord', 'accounts', { foreignKey: 'creditTo', targetKey: 'id', constraints: false });
    c.belongsTo('supplierGroupRecord', 'supplierGroups', { foreignKey: 'supplierGroup', targetKey: 'id', constraints: false });
    c.hasMany('items', 'purchaseInvoiceItems', { foreignKey: 'documentId', sourceKey: 'id', constraints: false });
    c.hasMany('taxes', 'purchaseInvoiceTaxes', { foreignKey: 'documentId', sourceKey: 'id', constraints: false });
    c.hasMany('advances', 'purchaseInvoiceAdvances', { foreignKey: 'documentId', sourceKey: 'id', constraints: false });
    c.hasMany('paymentSchedule', 'purchaseInvoicePaymentSchedule', { foreignKey: 'documentId', sourceKey: 'id', constraints: false });
    c.hasMany('itemWiseTaxDetails', 'purchaseInvoiceItemWiseTaxDetails', { foreignKey: 'documentId', sourceKey: 'id', constraints: false });
    c.primary('id', { name: 'pk_purchase_invoices' });
    c.index(['createdAt', 'id'], { name: 'ix_purchase_invoices_created' });
    c.index(['postingStatus'], { name: 'ix_purchase_invoices_posting_status' });
    c.index(['status'], { name: 'ix_purchase_invoices_status' });
    c.index(['number'], { name: 'ix_purchase_invoices_number' });
    c.index(['ownerId'], { name: 'ix_purchase_invoices_owner_id' });
    c.index(['unitId'], { name: 'ix_purchase_invoices_unit_id' });
    c.index(['supplier'], { name: 'ix_purchase_invoices_supplier' });
    c.index(['dueDate'], { name: 'ix_purchase_invoices_due_date' });
    c.index(['isPaid'], { name: 'ix_purchase_invoices_is_paid' });
    c.index(['isReturn'], { name: 'ix_purchase_invoices_is_return' });
    c.index(['costCenter'], { name: 'ix_purchase_invoices_cost_center' });
    c.index(['postingDate'], { name: 'ix_purchase_invoices_posting_date' });
    c.index(['onHold'], { name: 'ix_purchase_invoices_on_hold' });
    c.index(['buyingPriceList'], { name: 'ix_purchase_invoices_buying_price_list' });
    c.index(['taxesAndCharges'], { name: 'ix_purchase_invoices_taxes_and_charges' });
    c.index(['outstandingAmount'], { name: 'ix_purchase_invoices_outstanding_amount' });
    c.index(['modeOfPayment'], { name: 'ix_purchase_invoices_mode_of_payment' });
    c.index(['cashBankAccount'], { name: 'ix_purchase_invoices_cash_bank_account' });
    c.index(['writeOffAccount'], { name: 'ix_purchase_invoices_write_off_account' });
    c.index(['writeOffCostCenter'], { name: 'ix_purchase_invoices_write_off_cost_center' });
    c.index(['paymentTermsTemplate'], { name: 'ix_purchase_invoices_payment_terms_template' });
    c.index(['creditTo'], { name: 'ix_purchase_invoices_credit_to' });
    c.index(['isOpening'], { name: 'ix_purchase_invoices_is_opening' });
    c.index(['paymentStatus'], { name: 'ix_purchase_invoices_payment_status' });
    c.index(['applyDiscountOn'], { name: 'ix_purchase_invoices_apply_discount_on' });
    c.index(['supplierGroup'], { name: 'ix_purchase_invoices_supplier_group' });
    c.index(['returnAgainst'], { name: 'ix_purchase_invoices_return_against' });
    c.index(['paymentStatus', 'dueDate'], { name: 'ix_purchase_invoices_status_due' });
  });
}

const HEADERS = ['salesInvoices', 'purchaseInvoices'] as const;
const LINES = [
  'salesInvoiceItems',
  'salesInvoiceTaxes',
  'salesInvoiceAdvances',
  'salesInvoicePaymentSchedule',
  'salesInvoiceItemWiseTaxDetails',
  'purchaseInvoiceItems',
  'purchaseInvoiceTaxes',
  'purchaseInvoiceAdvances',
  'purchaseInvoicePaymentSchedule',
  'purchaseInvoiceItemWiseTaxDetails',
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202611281300_accounting_invoices',
  async up({ builder, connection }) {
    await createSalesInvoiceItems(builder);
    await createSalesInvoiceTaxes(builder);
    await createSalesInvoiceAdvances(builder);
    await createSalesInvoicePaymentSchedule(builder);
    await createSalesInvoiceItemWiseTaxDetails(builder);
    await createSalesInvoices(builder);
    await createPurchaseInvoiceItems(builder);
    await createPurchaseInvoiceTaxes(builder);
    await createPurchaseInvoiceAdvances(builder);
    await createPurchaseInvoicePaymentSchedule(builder);
    await createPurchaseInvoiceItemWiseTaxDetails(builder);
    await createPurchaseInvoices(builder);
    if (connection.dialect === 'postgres') {
      const knex = await connection.client<Knex>();
      await knex.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm');
      const found = await knex.raw<{ rows: { schema: string }[] }>(
        "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
      );
      const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
      for (const table of ['sales_invoices', 'purchase_invoices'])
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
    // The indexes go with the tables.
    for (const header of HEADERS) await builder.dropCollection(header);
    for (const lines of LINES) await builder.dropCollection(lines);
  },
});
export default migration;
