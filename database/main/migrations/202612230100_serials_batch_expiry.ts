import { defineMigration, type CollectionDefinitionBuilder, type MigrationDefinition } from '@nocobase/db';

/**
 * K57b, serial numbers, the expiry of a batch and tracing (docs/design/kho-fields/k5-k6-ma-vach-se-ri-bien-the.md, parts 2, 3 and 4; the
 * names follow ERPNext: `Serial No`, `Batch`, `Item`, `Stock Entry Detail`).
 *
 * New tables:
 * - `serialNos` (a catalog, "Số sê-ri"): `name` is the number, unique per item without regard to case (`(itemCode, nameLower)`), and every
 *   other column is the system's: the last live move of the serial decides `warehouse`, `status` and the receipt it came by
 *   (`StockSerialService.refresh`). A person never makes one by hand: receipts and issues do.
 * - `serialNoMoves`: one row per serial per voucher line, the history `serialNos` is read back from (ERPNext keeps this in the
 *   `Serial and Batch Entry` rows of a bundle; the bundle itself has no screen and is not made, the ledger keeps `serialAndBatchBundle`
 *   empty). `isCancelled` rows stay, like the ledger.
 *
 * New columns: on `items` the serial and expiry flags (`hasSerialNo`, `warrantyPeriod`, `createNewBatch`,
 * `hasExpiryDate`, `shelfLifeInDays`); on `batches` the dates and the supplier (`manufacturingDate`, `expiryDate`,
 * `supplier`); on the lines of the stock entry, the count, the purchase receipt and the purchase invoice the serial numbers (`serialNo`,
 * one per line of text) and, on the lines that bring a batch in, `manufacturingDate` and `expiryDate`; on `stockEntryTypes` the flag
 * `isDisposal` (an issue that throws goods away, which may take an expired batch). The features start off, so nothing is switched on for
 * an installation that exists.
 *
 * Self-contained; `down` drops what `up` made.
 */

const SERIAL_LINES = [
  'stockEntryItems',
  'stockReconciliationItems',
  'purchaseReceiptItems',
  'purchaseInvoiceItems',
] as const;
const DATED_LINES = ['stockEntryItems', 'purchaseReceiptItems', 'purchaseInvoiceItems'] as const;

const DISPOSAL_TYPE = 'stock-entry-type-disposal';

const migration: MigrationDefinition = defineMigration({
  name: '202612230100_serials_batch_expiry',
  async up({ builder, query }) {
    await builder.createCollection('serialNos', (c: CollectionDefinitionBuilder) => {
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
      c.string('nameLower', { length: 140 }).notNull();
      c.string('itemCode', { length: 64 }).notNull();
      c.string('warehouse', { length: 64 }).nullable();
      c.string('batchNo', { length: 140 }).nullable();
      c.decimal('purchaseRate', { precision: 21, scale: 9 }).notNull().defaultTo(0);
      c.string('status', { length: 16 }).notNull().defaultTo('Active');
      c.string('referenceType', { length: 64 }).nullable();
      c.string('referenceNo', { length: 64 }).nullable();
      c.date('postingDate').nullable();
      c.integer('warrantyPeriod').nullable();
      c.date('warrantyExpiryDate').nullable();
      c.string('customer', { length: 64 }).nullable();
      c.primary('id', { name: 'pk_serial_nos' });
      c.index(['createdAt', 'id'], { name: 'ix_serial_nos_created' });
      c.unique(['code'], { name: 'uq_serial_nos_code' });
      c.unique(['itemCode', 'nameLower'], { name: 'uq_serial_nos_item_name' });
      c.index(['active'], { name: 'ix_serial_nos_active' });
      c.index(['ownerId'], { name: 'ix_serial_nos_owner' });
      c.index(['itemCode', 'warehouse', 'status'], { name: 'ix_serial_nos_place' });
      c.index(['status', 'postingDate'], { name: 'ix_serial_nos_status' });
      c.index(['batchNo'], { name: 'ix_serial_nos_batch' });
    });

    await builder.createCollection('serialNoMoves', (c: CollectionDefinitionBuilder) => {
      c.string('id', { length: 64 }).notNull();
      c.string('itemCode', { length: 64 }).notNull();
      c.string('serialNo', { length: 140 }).notNull();
      c.string('serialNoLower', { length: 140 }).notNull();
      c.string('warehouse', { length: 64 }).notNull();
      c.string('batchNo', { length: 140 }).nullable();
      /** +1 puts the serial in the warehouse, -1 takes it out. */
      c.integer('qty').notNull();
      c.decimal('rate', { precision: 21, scale: 9 }).notNull().defaultTo(0);
      c.string('voucherType', { length: 64 }).notNull();
      c.string('voucherId', { length: 64 }).notNull();
      c.string('voucherNumber', { length: 64 }).nullable();
      c.string('voucherDetailNo', { length: 64 }).nullable();
      c.date('postingDate').notNull();
      c.datetime('postingDatetime').notNull();
      c.boolean('isCancelled').notNull().defaultTo(false);
      c.integer('seq').notNull();
      c.datetime('createdAt').notNull();
      c.primary('id', { name: 'pk_serial_no_moves' });
      c.index(['itemCode', 'serialNoLower', 'isCancelled', 'postingDatetime'], { name: 'ix_serial_no_moves_serial' });
      c.index(['voucherType', 'voucherId'], { name: 'ix_serial_no_moves_voucher' });
      c.index(['itemCode', 'warehouse', 'postingDatetime'], { name: 'ix_serial_no_moves_place' });
    });

    await builder.alterCollection('items', (c) => {
      c.boolean('hasSerialNo').notNull().defaultTo(false);
      c.integer('warrantyPeriod').nullable();
      c.boolean('createNewBatch').notNull().defaultTo(false);
      c.boolean('hasExpiryDate').notNull().defaultTo(false);
      c.integer('shelfLifeInDays').nullable();
    });

    await builder.alterCollection('batches', (c) => {
      c.date('manufacturingDate').nullable();
      c.date('expiryDate').nullable();
      c.string('supplier', { length: 64 }).nullable();
      c.index(['expiryDate'], { name: 'ix_batches_expiry' });
    });

    for (const table of SERIAL_LINES)
      await builder.alterCollection(table, (c) => {
        c.text('serialNo').nullable();
      });
    for (const table of DATED_LINES)
      await builder.alterCollection(table, (c) => {
        c.date('manufacturingDate').nullable();
        c.date('expiryDate').nullable();
      });

    await builder.alterCollection('stockEntryTypes', (c) => {
      c.boolean('isDisposal').notNull().defaultTo(false);
    });
    // "Xuất huỷ hàng hỏng": the standard issue that throws goods away. It is the one issue that may take a batch past its expiry date.
    const now = new Date();
    await query
      .insertInto('stockEntryTypes')
      .values({
        id: DISPOSAL_TYPE,
        code: 'Xuất huỷ hàng hỏng',
        active: true,
        name: 'Xuất huỷ hàng hỏng',
        purpose: 'materialIssue',
        addToTransit: false,
        isStandard: true,
        isDisposal: true,
        searchText: '|xuat huy hang hong|xuat huy hang hong|',
        createdAt: now,
        updatedAt: now,
      })
      .execute();
    // The type the TT99 chart brought for a loss within the norm (entry-types.ts) is a disposal as well.
    await query
      .updateTable('stockEntryTypes')
      .set({ isDisposal: true })
      .where('id', '=', 'stock-entry-type-loss')
      .execute();
  },

  async down({ builder, query }) {
    await query.deleteFrom('stockEntryTypes').where('id', '=', DISPOSAL_TYPE).execute();
    await builder.alterCollection('stockEntryTypes', (c) => {
      c.dropFields('isDisposal');
    });
    for (const table of [...DATED_LINES].reverse())
      await builder.alterCollection(table, (c) => {
        c.dropFields('expiryDate', 'manufacturingDate');
      });
    for (const table of [...SERIAL_LINES].reverse())
      await builder.alterCollection(table, (c) => {
        c.dropFields('serialNo');
      });
    await builder.alterCollection('batches', (c) => {
      c.dropIndex('ix_batches_expiry');
    });
    await builder.alterCollection('batches', (c) => {
      c.dropFields('supplier', 'expiryDate', 'manufacturingDate');
    });
    await builder.alterCollection('items', (c) => {
      c.dropFields(
        'shelfLifeInDays',
        'hasExpiryDate',
        'createNewBatch',
        'warrantyPeriod',
        'hasSerialNo',
      );
    });
    await builder.dropCollection('serialNoMoves');
    await builder.dropCollection('serialNos');
  },
});

export default migration;
