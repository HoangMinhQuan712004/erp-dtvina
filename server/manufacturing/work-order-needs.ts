import type { DatabaseConnection } from '@nocobase/db';

import { roundTo } from '../accounting/posting-math.js';
import { dateText } from '../accounting/records.js';

type Row = Record<string, unknown>;

/** What is missing of `need`: what others are short of is theirs, so never more than the need. */
export function shortOf(need: number, usable: number): number {
  return Math.max(roundTo(need - Math.max(usable, 0), 9), 0);
}

/** The delivery date the line of a sales order has, else the order's. */
export async function deliveryDateOf(
  tx: DatabaseConnection,
  orderId: string,
  lineId?: string,
): Promise<string | null> {
  if (lineId) {
    const line = await tx.query
      .selectFrom('salesOrderItems')
      .select(['deliveryDate'])
      .where('id', '=', lineId)
      .where('documentId', '=', orderId)
      .executeTakeFirst<Row>();
    const day = dateText(line?.deliveryDate);
    if (day) return day;
  }
  const order = await tx.query
    .selectFrom('salesOrders')
    .select(['deliveryDate'])
    .where('id', '=', orderId)
    .executeTakeFirst<Row>();
  return dateText(order?.deliveryDate);
}
