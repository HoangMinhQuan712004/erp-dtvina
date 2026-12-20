import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Owner order 20/12/2026 ("chọn lúc đầu rồi thì không chọn sau nữa, và không cần thấy nữa"): the way stock is valued is chosen once for
 * the company at setup and every item follows it. An item no longer carries a method of its own, so the one an older item still holds is
 * cleared when no stock ledger row names the item: nothing was valued by it, and the company's method takes its place.
 *
 * An item that already has ledger rows keeps its own method, so the prices already written are not recomputed (it is the only kind of item
 * left with one; `methodOfItem` still reads the item's own value first, and no write can put a new one: `checkStockItem`).
 *
 * `down` does not bring the cleared methods back: the old values are not kept anywhere, and an item without ledger rows is valued by the
 * company's method the same way after `down` as before it.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612260200_items_follow_company_method',
  async up({ connection }) {
    const knex = await connection.client<Knex>();
    await knex('items')
      .whereNotNull('valuation_method')
      .whereNotExists(
        knex('stock_ledger_entries').select(knex.raw('1')).whereRaw('stock_ledger_entries.item_code = items.id'),
      )
      .update({ valuation_method: null });
  },
  async down() {},
});

export default migration;
