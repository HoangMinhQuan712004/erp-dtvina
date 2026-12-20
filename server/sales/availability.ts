import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { numberOf } from '../accounting/posting-math.js';

/**
 * "Tồn có thể bán" of an order line (docs/design/ban-hang-fields/dot-1-bao-gia-va-don.md, mục 7): what the warehouse holds, less what the
 * other confirmed orders still owe it (their quantity not yet delivered). There is no hard reservation (no `reserve_stock`), so this is
 * the number a seller reads, not a hold. In stock units, never below nothing; the screen turns it into the unit of the line.
 * `warehouse` empty counts every warehouse. One statement for the items asked for, whatever their number.
 */
const OPEN_ORDERS = ['approved', 'active', 'paused'];

export async function sellableQuantities(
  tx: DatabaseConnection,
  items: readonly string[],
  warehouse: string | undefined,
  exclude: string | undefined,
): Promise<Record<string, number>> {
  const result: Record<string, number> = {};
  if (!items.length) return result;
  const knex = await tx.client<Knex>();
  const held = knex('stock_bins')
    .whereIn('item_code', [...items])
    .modify((query) => {
      if (warehouse) query.where('warehouse', warehouse);
    })
    .groupBy('item_code')
    .select('item_code as item')
    .sum({ qty: 'actual_qty' });
  const owed = knex('sales_order_items as i')
    .join('sales_orders as o', 'o.id', 'i.document_id')
    .whereIn('o.status', OPEN_ORDERS)
    .whereIn('i.item_code', [...items])
    .modify((query) => {
      if (exclude) query.whereNot('o.id', exclude);
      if (warehouse)
        query.where((one) => {
          one.where('i.warehouse', warehouse).orWhereNull('i.warehouse');
        });
    })
    .select('i.item_code as item')
    .select(
      knex.raw(
        'sum(case when i.qty - coalesce(i.delivered_qty, 0) > 0 then (i.qty - coalesce(i.delivered_qty, 0)) * coalesce(i.conversion_factor, 1) else 0 end) as qty',
      ),
    )
    .groupBy('i.item_code');
  const onHand = (await held) as { item: string; qty: unknown }[];
  const promised = (await owed) as { item: string; qty: unknown }[];
  const taken = new Map(promised.map((row) => [row.item, numberOf(row.qty)]));
  for (const row of onHand)
    result[row.item] = Math.max(numberOf(row.qty) - (taken.get(row.item) ?? 0), 0);
  for (const item of items) result[item] ??= 0;
  return result;
}
