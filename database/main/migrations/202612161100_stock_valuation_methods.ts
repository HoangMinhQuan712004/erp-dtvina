import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';

/**
 * K1b, the valuation methods that are left and the closing of the price of a period (docs/design/kho-fields/k1-phuong-phap.md 3.3,
 * 3.5, 3.6, 3.7, 4.9).
 *
 * New tables:
 * - `stockValuationPeriods`: one row per month the company closes the price of (`period` is `YYYY-MM`); its status is Open, Queued,
 *   Running, Closed or Failed; `(company, period)` is unique. A period that is Queued, Running or Closed shuts the days up to its end
 *   to stock vouchers. The counters (`itemsTotal`, `itemsDone`) are what the progress bar reads.
 * - `stockValuationPeriodItems`: what the close worked out for each item of a period (opening, receipts, the price of the period or
 *   the factor, issues before and after, closing); a row is also the mark that the item is done, so a run that stops goes on.
 * - `retailMarginRates` (3.5): the margin of a warehouse, and of an item group inside it, from a day; unique per
 *   `(warehouse, itemGroup, effectiveFrom)`. `itemGroup` is the empty string for "every group", so the key holds.
 * - `itemStandardCosts` (3.6): the standard cost (`kind` standard) or the book price (`kind` book) of an item from a day; unique per
 *   `(itemCode, kind, effectiveDate)`.
 * - `inventoryMethodChanges` (4.9): the log of the change of the valuation method of an item, or of the inventory accounting method of
 *   the company, from the first day of a fiscal year.
 *
 * New column on `stockLedgerEntries`: `periodRate`, the price the close of the period gave an issue (the stored `outgoingRate` stays
 * what the voucher forced, so opening the period again can put the row back). `retailPrice`, `bookRate`, `bookValueDifference` and
 * `isProvisionalRate` are already there since K1a. One index to read the rows of an item in a period.
 *
 * Every column is written out here, never imported. `down` drops what `up` made; the rows of the tables are lost with them.
 */

const AMOUNT = { precision: 21, scale: 9 } as const;

function amount(c: CollectionDefinitionBuilder, name: string, required = true): void {
  const column = c.decimal(name, AMOUNT);
  if (required) column.notNull().defaultTo(0);
  else column.nullable();
}

const migration: MigrationDefinition = defineMigration({
  name: '202612161100_stock_valuation_methods',
  async up({ builder }) {
    await builder.createCollection('stockValuationPeriods', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('company', { length: 64 }).notNull().defaultTo('main');
      c.string('period', { length: 7 }).notNull();
      c.date('startDate').notNull();
      c.date('endDate').notNull();
      c.string('status', { length: 16 }).notNull().defaultTo('Open');
      c.integer('itemsTotal').notNull().defaultTo(0);
      c.integer('itemsDone').notNull().defaultTo(0);
      c.integer('rowsTotal').notNull().defaultTo(0);
      amount(c, 'provisionalValue');
      amount(c, 'finalValue');
      c.text('errorLog').nullable();
      c.string('requestedById', { length: 64 }).nullable();
      c.datetime('requestedAt').nullable();
      c.string('closedById', { length: 64 }).nullable();
      c.datetime('closedAt').nullable();
      c.string('reopenedById', { length: 64 }).nullable();
      c.datetime('reopenedAt').nullable();
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_stock_valuation_periods' });
      c.unique(['company', 'period'], { name: 'uq_stock_valuation_periods_period' });
      c.index(['status', 'endDate'], { name: 'ix_stock_valuation_periods_status' });
    });

    await builder.createCollection('stockValuationPeriodItems', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('period', { length: 7 }).notNull();
      c.string('itemCode', { length: 64 }).notNull();
      c.string('method', { length: 40 }).notNull();
      amount(c, 'openingQty');
      amount(c, 'openingValue');
      amount(c, 'receiptQty');
      amount(c, 'receiptValue');
      amount(c, 'periodRate');
      amount(c, 'issueQty');
      amount(c, 'issueValueProvisional');
      amount(c, 'issueValueFinal');
      amount(c, 'closingQty');
      amount(c, 'closingValue');
      // Book Rate and Standard Cost: the book value of the opening and of the receipts, and the factor (actual over book).
      amount(c, 'bookOpeningValue');
      amount(c, 'bookReceiptValue');
      amount(c, 'factor');
      c.integer('issueRows').notNull().defaultTo(0);
      c.datetime('createdAt').notNull();
      c.primary('id', { name: 'pk_stock_valuation_period_items' });
      c.unique(['period', 'itemCode'], { name: 'uq_stock_valuation_period_items' });
      c.index(['itemCode'], { name: 'ix_stock_valuation_period_items_item' });
    });

    await builder.createCollection('retailMarginRates', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('warehouse', { length: 64 }).notNull();
      // The empty string is "every item group", so the unique key below covers it.
      c.string('itemGroup', { length: 64 }).notNull().defaultTo('');
      amount(c, 'marginPercent');
      c.string('priceList', { length: 64 }).nullable();
      c.date('effectiveFrom').notNull();
      c.text('note').nullable();
      c.string('createdById', { length: 64 }).nullable();
      c.string('updatedById', { length: 64 }).nullable();
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_retail_margin_rates' });
      c.unique(['warehouse', 'itemGroup', 'effectiveFrom'], { name: 'uq_retail_margin_rates_key' });
    });

    await builder.createCollection('itemStandardCosts', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('itemCode', { length: 64 }).notNull();
      c.string('kind', { length: 16 }).notNull();
      amount(c, 'rate');
      c.date('effectiveDate').notNull();
      c.text('note').nullable();
      c.string('createdById', { length: 64 }).nullable();
      c.string('updatedById', { length: 64 }).nullable();
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_item_standard_costs' });
      c.unique(['itemCode', 'kind', 'effectiveDate'], { name: 'uq_item_standard_costs_key' });
    });

    await builder.createCollection('inventoryMethodChanges', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('scope', { length: 16 }).notNull();
      c.string('itemCode', { length: 64 }).nullable();
      c.date('effectiveDate').notNull();
      c.string('fiscalYear', { length: 64 }).nullable();
      c.string('fromMethod', { length: 40 }).nullable();
      c.string('toMethod', { length: 40 }).notNull();
      c.text('reason').nullable();
      c.string('changedById', { length: 64 }).nullable();
      c.datetime('createdAt').notNull();
      c.primary('id', { name: 'pk_inventory_method_changes' });
      c.index(['scope', 'itemCode', 'effectiveDate'], { name: 'ix_inventory_method_changes_item' });
    });

    await builder.alterCollection('stockLedgerEntries', (c) => {
      amount(c, 'periodRate', false);
      c.index(['itemCode', 'postingDate'], { name: 'ix_stock_ledger_entries_item_day' });
    });
  },

  async down({ builder }) {
    await builder.alterCollection('stockLedgerEntries', (c) => {
      c.dropIndex('ix_stock_ledger_entries_item_day');
      c.dropFields('periodRate');
    });
    for (const name of [
      'inventoryMethodChanges',
      'itemStandardCosts',
      'retailMarginRates',
      'stockValuationPeriodItems',
      'stockValuationPeriods',
    ])
      await builder.dropCollection(name);
  },
});

export default migration;
