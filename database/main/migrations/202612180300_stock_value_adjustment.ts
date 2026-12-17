import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The value of goods received can change afterwards (an invoice at another price, a cost that comes late): a row of the stock ledger
 * with no quantity (docs/design/mua-hang-fields/dot-2-hoa-don-va-tra-tien.md 4.2, decision 7).
 *
 * - `valueAdjustment`: the amount such a row was asked to add to the value of the stock; `null` on every other row.
 * - `sourceSleId`: the receipt row the value row changes (the FIFO layers that carry this id take the amount).
 * - `consumedLayers`: on an issue of a FIFO item, `[[receiptRowId, quantity], …]` taken from the queue.
 *
 * The layers of `stockQueue` carry the receipt row id as their third element from now on. Rows written before have none and are read
 * as before; the first value change of such a receipt reads the item's ledger once and writes the ids (`server/stock/trace.ts`).
 * Nullable columns with no default: no row is rewritten here.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612180300_stock_value_adjustment',
  async up({ builder }) {
    await builder.alterCollection('stockLedgerEntries', (c) => {
      c.decimal('valueAdjustment', { precision: 21, scale: 9 }).nullable();
      c.string('sourceSleId', { length: 64 }).nullable();
      c.text('consumedLayers').nullable();
    });
  },
  async down({ builder }) {
    await builder.alterCollection('stockLedgerEntries', (c) => {
      c.dropFields('valueAdjustment', 'sourceSleId', 'consumedLayers');
    });
  },
});

export default migration;
