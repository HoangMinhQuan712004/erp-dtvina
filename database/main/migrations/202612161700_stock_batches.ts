import { defineMigration, type CollectionDefinitionBuilder, type MigrationDefinition } from '@nocobase/db';

/**
 * K1c, the specific identification of stock by batch (docs/design/kho-fields/k1-phuong-phap.md 3.1, decision Q8; TT99 khoản 9a, TT133
 * Điều 22 khoản 8a, Chuẩn mực 02 đoạn 14). The smallest set of tables and columns K6 (serials, expiry, tracing) extends without changing
 * what a column means; the names follow ERPNext (`Batch`, `batch_no`, `has_batch_no`).
 *
 * New tables:
 * - `batches` (Lô, a catalog of the item): `name` is the batch number the person writes and the key every row of the ledger and the vouchers
 *   carry as `batchNo` (ERPNext `Batch.name`); `(itemCode, name)` is unique. `unitCost` is the one cost of the batch (a batch has one price: a
 *   receipt into a batch that exists must be at that cost); `receiptVoucherType`/`receiptVoucherNo` name the first receipt.
 * - `stockBatchBins`: the stock of a batch in a warehouse (`actualQty`, `stockValue`, `valuationRate`), read back from the ledger after every
 *   write like `stockBins`; `(itemCode, warehouse, batchNo)` is unique.
 *
 * New columns: `items.hasBatchNo` (an item that Specific Identification prices must have it) and `batchNo` on the lines of the stock entry and of the count. `stockLedgerEntries.batchNo` and `hasBatchNo` exist since K1a; this adds the index to value one batch again.
 *
 * Self-contained; `down` drops what `up` made and the batch numbers with them.
 */

const MONEY = { precision: 21, scale: 9 } as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612161700_stock_batches',
  async up({ builder }) {
    await builder.createCollection('batches', (c: CollectionDefinitionBuilder) => {
      c.string('id', { length: 64 }).notNull();
      c.string('code', { length: 100 }).nullable();
      c.boolean('active').notNull().defaultTo(true);
      c.string('ownerId', { length: 64 }).nullable();
      c.string('createdById', { length: 64 }).nullable();
      c.string('updatedById', { length: 64 }).nullable();
      c.text('searchText').nullable();
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      c.string('name', { length: 140 }).notNull();
      c.string('itemCode', { length: 64 }).notNull();
      c.decimal('unitCost', MONEY).notNull().defaultTo(0);
      c.string('receiptVoucherType', { length: 64 }).nullable();
      c.string('receiptVoucherNo', { length: 64 }).nullable();
      c.primary('id', { name: 'pk_batches' });
      c.index(['createdAt', 'id'], { name: 'ix_batches_created' });
      c.unique(['code'], { name: 'uq_batches_code' });
      c.unique(['itemCode', 'name'], { name: 'uq_batches_item_name' });
      c.index(['active'], { name: 'ix_batches_active' });
      c.index(['ownerId'], { name: 'ix_batches_owner' });
    });

    await builder.createCollection('stockBatchBins', (c: CollectionDefinitionBuilder) => {
      c.string('id', { length: 64 }).notNull();
      c.string('itemCode', { length: 64 }).notNull();
      c.string('warehouse', { length: 64 }).notNull();
      c.string('batchNo', { length: 140 }).notNull();
      c.decimal('actualQty', MONEY).notNull().defaultTo(0);
      c.decimal('stockValue', MONEY).notNull().defaultTo(0);
      c.decimal('valuationRate', MONEY).notNull().defaultTo(0);
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_stock_batch_bins' });
      c.unique(['itemCode', 'warehouse', 'batchNo'], { name: 'uq_stock_batch_bins_key' });
      c.index(['itemCode', 'batchNo'], { name: 'ix_stock_batch_bins_batch' });
    });

    await builder.alterCollection('items', (c) => {
      c.boolean('hasBatchNo').notNull().defaultTo(false);
    });
    await builder.alterCollection('stockLedgerEntries', (c) => {
      c.index(['itemCode', 'batchNo', 'postingDatetime', 'seq'], { name: 'ix_stock_ledger_entries_batch' });
    });
    await builder.alterCollection('stockEntryItems', (c) => {
      c.string('batchNo', { length: 140 }).nullable();
    });
    await builder.alterCollection('stockReconciliationItems', (c) => {
      c.string('batchNo', { length: 140 }).nullable();
    });
  },

  async down({ builder }) {
    await builder.alterCollection('stockReconciliationItems', (c) => {
      c.dropFields('batchNo');
    });
    await builder.alterCollection('stockEntryItems', (c) => {
      c.dropFields('batchNo');
    });
    await builder.alterCollection('stockLedgerEntries', (c) => {
      c.dropIndex('ix_stock_ledger_entries_batch');
          });
    await builder.alterCollection('items', (c) => {
      c.dropFields('hasBatchNo');
    });
    await builder.dropCollection('stockBatchBins');
    await builder.dropCollection('batches');
  },
});

export default migration;
