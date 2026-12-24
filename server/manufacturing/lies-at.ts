import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Where a material lies when neither the work order nor its line names a warehouse: the item's own when it can be used,
 * else the usable one that holds most of it (never `exclude`, the workshop). One that has run out still counts — it is
 * where the material was kept, and buying starts exactly then. So "Mua" and "Xuất hàng" do not end in a question the
 * person on that screen has to go and look up.
 *
 * Usable: a store in use, not a group, with no warehouse type and no company's or warehouse's goods-in-transit one. A
 * type is how a company marks a warehouse for something else (transit, rejected goods, goods held by another party), so
 * a typed one is never guessed. Warehouses carry no company here (one company).
 */
export async function liesAt(
  tx: DatabaseConnection,
  itemIds: readonly string[],
  exclude?: string | null,
): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  if (!itemIds.length) return found;
  const knex = await tx.client<Knex>();
  const usable = () =>
    knex('warehouses')
      .where('active', true)
      .where('is_group', false)
      .where((type) => {
        void type.whereNull('warehouse_type').orWhere('warehouse_type', '');
      })
      .whereNotIn(
        'id',
        knex('warehouses')
          .whereNotNull('default_in_transit_warehouse')
          .select('default_in_transit_warehouse'),
      )
      .whereNotIn(
        'id',
        knex('companies')
          .whereNotNull('default_in_transit_warehouse')
          .select('default_in_transit_warehouse'),
      )
      .whereNot('id', exclude ?? '')
      .select('id');
  const bins = await knex('stock_bins')
    .whereIn('item_code', itemIds)
    .whereIn('warehouse', usable())
    .orderBy('actual_qty', 'asc')
    .select<{ item_code: string; warehouse: string }[]>(
      'item_code',
      'warehouse',
    );
  // Ascending, so the fullest is the one kept.
  for (const bin of bins) found.set(bin.item_code, bin.warehouse);
  const own = await knex('items')
    .whereIn('id', itemIds)
    .whereIn('default_warehouse', usable())
    .select<{ id: string; default_warehouse: string }[]>(
      'id',
      'default_warehouse',
    );
  for (const item of own) found.set(item.id, item.default_warehouse);
  return found;
}
