/**
 * "Hàng đang chờ về" of a supplier's page (`de-bai-man-xem.md`, mock `xem-nha-cung-cap`): the lines of confirmed orders not
 * received yet, earliest needed day first. Only orders the caller may open; the money only with the order's prices.
 */
import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { dateText, text } from '../accounting/records.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import type { Row } from './shared.js';

export interface ArrivingLine {
  readonly id: string;
  readonly order: string;
  readonly number: string | null;
  readonly scheduleDate: string | null;
  readonly itemCode: string;
  readonly itemName: string;
  readonly uom: string;
  readonly left: number;
  /** Left out without the order's price group. */
  readonly value?: number;
}

/** A supplier with more open orders than this is read from the earliest needed day up to here. */
const ORDERS = 200;

export async function arrivingGoods(
  tx: DatabaseConnection,
  documents: DocumentService,
  caller: DocumentCaller,
  supplier: string,
  priced: boolean,
  limit: number,
): Promise<{
  readonly rows: readonly ArrivingLine[];
  readonly total: number;
  readonly orders: number;
}> {
  const heads = await tx.query
    .selectFrom('purchaseOrders')
    .select(['id', 'number', 'scheduleDate'])
    .where('supplier', '=', supplier)
    .where('status', 'in', ['approved', 'active'])
    .orderBy('scheduleDate')
    .limit(ORDERS)
    .execute<Row>();
  const seen = await documents.viewable(
    caller,
    'purchaseOrder',
    heads.map((head) => String(head.id)),
  );
  const mine = heads.filter((head) => seen.has(String(head.id)));
  if (!mine.length) return { rows: [], total: 0, orders: 0 };
  const lines = await tx.query
    .selectFrom('purchaseOrderItems')
    .select([
      'id',
      'documentId',
      'itemCode',
      'uom',
      'qty',
      'receivedQty',
      'netAmount',
    ])
    .where(
      'documentId',
      'in',
      mine.map((head) => String(head.id)),
    )
    .execute<Row>();
  const waiting = lines.filter(
    (line) => numberOf(line.qty) - numberOf(line.receivedQty) > 0,
  );
  const order = new Map(
    mine.map((head, index) => [String(head.id), { head, index }]),
  );
  waiting.sort(
    (a, b) =>
      order.get(String(a.documentId))!.index -
      order.get(String(b.documentId))!.index,
  );
  const page = waiting.slice(0, limit);
  const named = async (table: 'items' | 'uoms', ids: unknown[]) => {
    const unique = [...new Set(ids.map(String))];
    const rows = unique.length
      ? await tx.query
          .selectFrom(table)
          .select(['id', 'name'])
          .where('id', 'in', unique)
          .execute<Row>()
      : [];
    return new Map(rows.map((row) => [String(row.id), text(row.name) ?? '']));
  };
  const items = await named(
    'items',
    page.map((line) => line.itemCode),
  );
  const uoms = await named(
    'uoms',
    page.map((line) => line.uom),
  );
  return {
    total: waiting.length,
    orders: new Set(waiting.map((line) => String(line.documentId))).size,
    rows: page.map((line) => {
      const { head } = order.get(String(line.documentId))!;
      const qty = numberOf(line.qty);
      const left = qty - numberOf(line.receivedQty);
      return {
        id: String(line.id),
        order: String(head.id),
        number: text(head.number),
        scheduleDate: dateText(head.scheduleDate),
        itemCode: text(line.itemCode) ?? '',
        itemName:
          items.get(String(line.itemCode)) ?? (text(line.itemCode) ?? ''),
        uom: uoms.get(String(line.uom)) ?? '',
        left: roundTo(left, 6),
        ...(priced
          ? { value: roundTo((numberOf(line.netAmount) * left) / qty, 2) }
          : {}),
      };
    }),
  };
}
