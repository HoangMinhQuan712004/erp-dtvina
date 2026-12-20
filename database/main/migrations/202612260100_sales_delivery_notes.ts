import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';

/**
 * Bán hàng dot 2 (docs/design/ban-hang-fields/dot-2-giao-hang.md 8): the delivery note gets its own fields and its line tables on top
 * of the shell of `202612240110_sales_document_shells` (which holds the columns every document has, `customer`, `customerName`,
 * `remarks`, `postingDate`, `baseGrandTotal`, `progressInvoiced`, `salesOrder`, `isReturn`). Self-contained: every column is written
 * out here; no foreign keys. `down` drops exactly what `up` adds. Named after the migrations that already ran (the spec said
 * 202612240300, which sorts before them).
 *
 * The business key is `number`; it is unique in the registry (`uq_doc_registry_number`), as for every document, so a second note
 * with a number taken answers `ALREADY_EXISTS` there. Serial numbers are the text `serialNo` of the line, as on the goods receipt.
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

const HEAD_COLUMNS = [
  'postingTime',
  'setPostingTime',
  'setWarehouse',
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
  'tcName',
  'terms',
  'customerAddress',
  'shippingAddress',
  'contactPerson',
  'poNo',
  'poDate',
  'transporterName',
  'driverName',
  'lrNo',
  'lrDate',
  'vehicleNo',
  'printWithoutAmount',
  'returnAgainst',
  'progressReturned',
  'isConsignment',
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
  'costOfGoods',
] as const;

const HEAD_INDEXES = [
  'ix_delivery_notes_sales_order',
  'ix_delivery_notes_progress_invoiced',
  'ix_delivery_notes_grand_total',
  'ix_delivery_notes_customer_status',
  'ix_delivery_notes_is_return',
  'ix_delivery_notes_currency',
] as const;

const LINE_TABLES = [
  'deliveryNoteItems',
  'deliveryNoteTaxes',
  'deliveryNoteItemTaxDetails',
] as const;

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
  money(c, 'stockQty', 'priceListRate', 'basePriceListRate');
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
  c.string('batchNo', { length: 140 }).nullable();
  c.text('serialNo').nullable();
  ref(c, 'againstSalesOrder', 'soDetail', 'againstSalesInvoice', 'siDetail', 'dnDetail');
  // The cost of what left, read from the stock ledger when the note is approved (selling_controller.py `set_incoming_rate`).
  money(c, 'incomingRate', 'invoicedQty', 'returnedQty');
  ref(c, 'expenseAccount', 'costCenter', 'project');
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

const detailColumns = (c: CollectionDefinitionBuilder): void => {
  ref(c, 'itemRow', 'taxRow');
  money(c, 'rate', 'amount', 'taxableAmount');
};

const migration: MigrationDefinition = defineMigration({
  name: '202612260100_sales_delivery_notes',

  async up({ builder }) {
    await builder.createCollection('deliveryNoteItems', (c) => {
      lineBase(c, 'delivery_note_items');
      itemColumns(c);
      c.index(['itemCode', 'documentId'], {
        name: 'ix_delivery_note_items_item_code_document_id',
      });
      c.index(['soDetail'], { name: 'ix_delivery_note_items_so_detail' });
      c.index(['againstSalesOrder'], {
        name: 'ix_delivery_note_items_against_sales_order',
      });
      c.index(['warehouse', 'documentId'], {
        name: 'ix_delivery_note_items_warehouse_document_id',
      });
      c.index(['batchNo'], { name: 'ix_delivery_note_items_batch_no' });
      c.index(['dnDetail'], { name: 'ix_delivery_note_items_dn_detail' });
    });
    await builder.createCollection('deliveryNoteTaxes', (c) => {
      lineBase(c, 'delivery_note_taxes');
      taxColumns(c);
    });
    await builder.createCollection('deliveryNoteItemTaxDetails', (c) => {
      lineBase(c, 'delivery_note_item_tax_details');
      detailColumns(c);
    });

    await builder.alterCollection('deliveryNotes', (c) => {
      c.string('postingTime', { length: 8 }).nullable();
      c.boolean('setPostingTime').notNull().defaultTo(false);
      ref(c, 'setWarehouse');
      c.string('currency', { length: 8 }).nullable();
      money(c, 'conversionRate');
      ref(c, 'sellingPriceList');
      c.string('priceListCurrency', { length: 8 }).nullable();
      money(c, 'plcConversionRate');
      ref(c, 'taxCategory', 'taxesAndCharges', 'tcName');
      c.string('applyDiscountOn', { length: 32 })
        .notNull()
        .defaultTo('grandTotal');
      c.decimal('additionalDiscountPercentage', PERCENT).nullable();
      money(c, 'discountAmount', 'baseDiscountAmount');
      c.text('terms').nullable();
      c.text('customerAddress').nullable();
      c.text('shippingAddress').nullable();
      c.string('contactPerson', { length: 255 }).nullable();
      c.string('poNo', { length: 140 }).nullable();
      c.date('poDate').nullable();
      c.string('transporterName', { length: 255 }).nullable();
      c.string('driverName', { length: 255 }).nullable();
      c.string('lrNo', { length: 64 }).nullable();
      c.date('lrDate').nullable();
      c.string('vehicleNo', { length: 64 }).nullable();
      c.boolean('printWithoutAmount').notNull().defaultTo(false);
      ref(c, 'returnAgainst');
      c.decimal('progressReturned', PROGRESS).notNull().defaultTo(0);
      c.boolean('isConsignment').notNull().defaultTo(false);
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
      // What the goods cost the company, written when the note is approved: the sum of the stock value that left.
      money(c, 'costOfGoods');
      c.index(['salesOrder'], { name: 'ix_delivery_notes_sales_order' });
      c.index(['progressInvoiced'], {
        name: 'ix_delivery_notes_progress_invoiced',
      });
      c.index(['grandTotal'], { name: 'ix_delivery_notes_grand_total' });
      c.index(['customer', 'status'], {
        name: 'ix_delivery_notes_customer_status',
      });
      c.index(['isReturn'], { name: 'ix_delivery_notes_is_return' });
      c.index(['currency'], { name: 'ix_delivery_notes_currency' });
    });
  },

  async down({ builder }) {
    // Indexes first, in a change of their own: on SQLite one that also drops columns rebuilds the table before the index goes.
    await builder.alterCollection('deliveryNotes', (c) => {
      for (const name of HEAD_INDEXES) c.dropIndex(name);
    });
    await builder.alterCollection('deliveryNotes', (c) => {
      c.dropFields(...HEAD_COLUMNS);
    });
    for (const name of [...LINE_TABLES].reverse())
      await builder.dropCollection(name);
  },
});

export default migration;
