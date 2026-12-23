/**
 * "Hàng đang chờ giao" of a customer's page (`de-bai-man-xem.md`, mock `xem-khach-hang`): the lines of their confirmed orders
 * not delivered yet, earliest delivery day first. Only orders the caller may open; the money only with the order's prices.
 */
import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { dateText, flag } from '../accounting/records.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import type { Row } from './shared.js';

const textOf = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

export interface WaitingLine {
  readonly id: string;
  readonly order: string;
  readonly number: string | null;
  readonly deliveryDate: string | null;
  readonly itemName: string;
  readonly uom: string;
  readonly left: number;
  /** Left out without the order's price group. */
  readonly value?: number;
}

/** A customer with more open orders than this is read from the earliest delivery day up to here. */
const ORDERS = 200;

export async function waitingGoods(
  tx: DatabaseConnection,
  documents: DocumentService,
  caller: DocumentCaller,
  customer: string,
  priced: boolean,
  limit: number,
): Promise<{ readonly rows: readonly WaitingLine[]; readonly total: number; readonly orders: number }> {
  const heads = await tx.query
    .selectFrom('salesOrders')
    .select(['id', 'number', 'deliveryDate', 'skipDeliveryNote'])
    .where('customer', '=', customer)
    .where('status', 'in', ['approved', 'active'])
    .orderBy('deliveryDate')
    .limit(ORDERS)
    .execute<Row>();
  const open = heads.filter((head) => !flag(head.skipDeliveryNote));
  const seen = await documents.viewable(
    caller,
    'salesOrder',
    open.map((head) => String(head.id)),
  );
  const mine = open.filter((head) => seen.has(String(head.id)));
  if (!mine.length) return { rows: [], total: 0, orders: 0 };
  const lines = await tx.query
    .selectFrom('salesOrderItems')
    .select(['id', 'documentId', 'itemCode', 'uom', 'qty', 'deliveredQty', 'netAmount'])
    .where('documentId', 'in', mine.map((head) => String(head.id)))
    .execute<Row>();
  const waiting = lines.filter((line) => numberOf(line.qty) - numberOf(line.deliveredQty) > 0);
  const order = new Map(mine.map((head, index) => [String(head.id), { head, index }]));
  waiting.sort(
    (a, b) => order.get(String(a.documentId))!.index - order.get(String(b.documentId))!.index,
  );
  const page = waiting.slice(0, limit);
  const named = async (table: 'items' | 'uoms', ids: unknown[]) => {
    const unique = [...new Set(ids.map(String))];
    const rows = unique.length
      ? await tx.query.selectFrom(table).select(['id', 'name']).where('id', 'in', unique).execute<Row>()
      : [];
    return new Map(rows.map((row) => [String(row.id), textOf(row.name)]));
  };
  const items = await named('items', page.map((line) => line.itemCode));
  const uoms = await named('uoms', page.map((line) => line.uom));
  return {
    total: waiting.length,
    orders: new Set(waiting.map((line) => String(line.documentId))).size,
    rows: page.map((line) => {
      const { head } = order.get(String(line.documentId))!;
      const qty = numberOf(line.qty);
      const left = qty - numberOf(line.deliveredQty);
      return {
        id: String(line.id),
        order: String(head.id),
        number: textOf(head.number) || null,
        deliveryDate: dateText(head.deliveryDate),
        itemCode: textOf(line.itemCode),
        itemName: items.get(String(line.itemCode)) ?? textOf(line.itemCode),
        uom: uoms.get(String(line.uom)) ?? '',
        left: roundTo(left, 6),
        ...(priced ? { value: roundTo((numberOf(line.netAmount) * left) / qty, 2) } : {}),
      };
    }),
  };
}
