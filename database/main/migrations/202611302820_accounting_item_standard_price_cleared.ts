import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * "Giá bán chuẩn" (`items.standardPrice`) is no longer the item's price. In ERPNext `standard_rate` is only typed when an item is
 * added, and makes an Item Price in the default selling price list (`item.py` `after_insert`, `add_price`); the price lives in the
 * price list (`price_list_lines`: the item and its price), which the invoice reads (`get_price_list_rate`). What the column held
 * before is a copy nothing reads now, so it is emptied (the owner's order of 2026-11-30, "cứ xoá đi, data test không ấy mà"); the
 * rows of the price lists are not touched. The column stays because it carries the rate typed on the add form into `afterCreate`,
 * which empties it again.
 *
 * Self-contained. `down` restores nothing: the values are not kept.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611302820_accounting_item_standard_price_cleared',
  async up({ query }) {
    await query
      .updateTable('items')
      .set({ standardPrice: null })
      .allowAllRows()
      .execute();
  },
  async down() {
    // Nothing to restore: see the note above.
  },
});

export default migration;
