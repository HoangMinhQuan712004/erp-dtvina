import type { DatabaseConnection } from '@nocobase/db';

import { dateText } from '../accounting/records.js';
import { figuresOf, partsFor, usableParts } from '../stock/usable.js';

/**
 * "Còn dùng được" of an order line, never below nothing, in stock units; the screen turns it into the unit of the line. The figure
 * is `stock/usable.ts`: the same one the work order, the request and the reorder read. `warehouse` empty counts every warehouse.
 * `exclude` is the order being looked at: what it is owed itself is not taken off, and its delivery day is the day wanted when
 * `needBy` is not given. The same few statements whatever the number of items.
 */
export async function sellableQuantities(
  tx: DatabaseConnection,
  items: readonly string[],
  warehouse: string | undefined,
  exclude: string | undefined,
  needBy?: string,
): Promise<Record<string, number>> {
  const result: Record<string, number> = {};
  if (!items.length) return result;
  // An item that keeps no stock has no figure to show; one that keeps stock and holds none has 0.
  const stocked = await tx.query
    .selectFrom('items')
    .select(['id'])
    .where('id', 'in', [...items])
    .where('isStockItem', '=', true)
    .execute<{ id: string }>();
  if (!stocked.length) return result;
  let day = needBy ?? null;
  if (!day && exclude) {
    const order = await tx.query
      .selectFrom('salesOrders')
      .select(['deliveryDate'])
      .where('id', '=', exclude)
      .executeTakeFirst<{ deliveryDate: unknown }>();
    day = dateText(order?.deliveryDate);
  }
  const parts = await usableParts(
    tx,
    stocked.map(({ id }) => id),
  );
  const own = new Set(exclude ? [exclude] : []);
  for (const { id } of stocked)
    result[id] = Math.max(
      figuresOf(
        partsFor(parts, {
          item: id,
          warehouse: warehouse ?? null,
          exclude: own,
        }),
        day,
      ).usable,
      0,
    );
  return result;
}
