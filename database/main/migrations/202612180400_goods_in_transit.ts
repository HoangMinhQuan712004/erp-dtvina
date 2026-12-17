import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';

/**
 * "Ghi hàng đi đường" (docs/design/mua-hang-fields/dot-2-hoa-don-va-tra-tien.md 4.3): what a month end enters on 151 for
 * goods an invoice bills that have not arrived. The server writes these records; the entries sit in the ledger of the
 * invoice. One live record of an invoice for a month end (`cancelKey` is empty while it lives). The counter gives the
 * numbers `HDD-{year}-{#####}`, one row for each year, locked by the update that takes the next one.
 */
const MONEY = { precision: 21, scale: 9 } as const;
const money = (c: CollectionDefinitionBuilder, name: string): void => {
  c.decimal(name, MONEY).notNull().defaultTo(0);
};

const migration: MigrationDefinition = defineMigration({
  name: '202612180400_goods_in_transit',
  async up({ builder }) {
    await builder.createCollection('goodsInTransitCounters', (c) => {
      c.integer('year').notNull();
      c.integer('last').notNull().defaultTo(0);
      c.primary('year', { name: 'pk_goods_in_transit_counters' });
    });
    await builder.createCollection('goodsInTransitEntries', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('number', { length: 32 }).notNull();
      c.string('purchaseInvoice', { length: 64 }).notNull();
      c.date('periodEnd').notNull();
      c.string('status', { length: 16 }).notNull().defaultTo('posted');
      c.string('cancelKey', { length: 64 }).notNull().defaultTo('');
      c.datetime('createdAt').nullable();
      c.primary('id', { name: 'pk_goods_in_transit_entries' });
      c.unique(['number'], { name: 'uq_goods_in_transit_entries_number' });
      c.unique(['purchaseInvoice', 'periodEnd', 'cancelKey'], {
        name: 'uq_goods_in_transit_entries_month',
      });
    });
    await builder.createCollection('goodsInTransitItems', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('entry', { length: 64 }).notNull();
      c.string('purchaseInvoice', { length: 64 }).notNull();
      c.string('invoiceItem', { length: 64 }).notNull();
      money(c, 'qty');
      money(c, 'consumedQty');
      money(c, 'amount');
      money(c, 'consumedAmount');
      money(c, 'taxAmount');
      // The tax of the record by account, of its whole quantity: `[{account, costCenter, amount}]`.
      c.text('taxShares').nullable();
      c.primary('id', { name: 'pk_goods_in_transit_items' });
      c.index(['purchaseInvoice'], {
        name: 'ix_goods_in_transit_items_invoice',
      });
      c.index(['entry'], { name: 'ix_goods_in_transit_items_entry' });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('goodsInTransitItems');
    await builder.dropCollection('goodsInTransitEntries');
    await builder.dropCollection('goodsInTransitCounters');
  },
});

export default migration;
