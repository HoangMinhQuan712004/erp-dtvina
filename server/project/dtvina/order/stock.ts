import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../../../accounting/posting-math.js';
import { dateText, text } from '../../../accounting/records.js';
import { MATERIAL_REQUEST } from '../../../purchasing/request-types.js';
import type { UsablePart } from '../../../stock/usable.js';

type Row = Record<string, unknown>;

export const sumOf = (parts: readonly { readonly qty: number }[]): number =>
  roundTo(
    parts.reduce((total, part) => total + part.qty, 0),
    6,
  );

/** What the core writes on a request it makes from an order, and finds it by (`server/sales/order-work.ts`, `requestsOf`). */
export const requestNote = (orderNumber: string): string =>
  `Từ đơn bán hàng ${orderNumber}`;

const DRAFTS = ['draft', 'returned'];
/** A cancelled request asks for nothing; of a closed one nothing more comes. */
const DROPPED = ['cancelled', 'closed'];

export interface OwnRequests {
  /** What the drafts ask for. The core counts a request only once it is sent (`stock/usable.ts`), so a second press would ask again. */
  readonly drafts: readonly UsablePart[];
  /** By item, all this order ever asked for, wherever it stands now: a draft, on order, or received. */
  readonly asked: ReadonlyMap<string, number>;
  /** The requests and the purchase orders made from them: what they bring is for this order first. */
  readonly papers: ReadonlySet<string>;
  /** The requests themselves, with the items each asks for. */
  readonly requests: readonly {
    readonly id: string;
    readonly number: string | null;
    readonly items: ReadonlySet<string>;
  }[];
}

/** The requests to buy made from an order. */
export async function requestsOfOrder(
  tx: DatabaseConnection,
  orderNumber: string | null,
): Promise<OwnRequests> {
  const heads = orderNumber
    ? await tx.query
        .selectFrom('materialRequests')
        .select(['id', 'number', 'status'])
        .where('remarks', '=', requestNote(orderNumber))
        .where('status', 'not in', DROPPED)
        .where('purpose', '=', 'purchase')
        .orderBy('number')
        .execute<Row>()
    : [];
  if (!heads.length)
    return { drafts: [], asked: new Map(), papers: new Set(), requests: [] };
  const byId = new Map(heads.map((head) => [String(head.id), head]));
  const rows = await tx.query
    .selectFrom('materialRequestItems')
    .select(['documentId', 'itemCode', 'stockQty', 'warehouse', 'scheduleDate'])
    .where('documentId', 'in', [...byId.keys()])
    .execute<Row>();
  const ordered = await tx.query
    .selectFrom('purchaseOrderItems')
    .select(['documentId'])
    .where('materialRequest', 'in', [...byId.keys()])
    .execute<Row>();
  const asked = new Map<string, number>();
  const drafts: UsablePart[] = [];
  for (const row of rows) {
    const qty = numberOf(row.stockQty);
    if (!(qty > 0)) continue;
    const item = String(row.itemCode);
    asked.set(item, roundTo((asked.get(item) ?? 0) + qty, 6));
    const head = byId.get(String(row.documentId));
    if (head && DRAFTS.includes(String(head.status)))
      drafts.push({
        kind: 'requested',
        item,
        warehouse: text(row.warehouse),
        qty,
        date: dateText(row.scheduleDate),
        documentType: MATERIAL_REQUEST,
        documentId: String(head.id),
        number: text(head.number),
        partner: null,
        subject: null,
      });
  }
  return {
    drafts,
    asked,
    papers: new Set([
      ...byId.keys(),
      ...ordered.map((row) => String(row.documentId)),
    ]),
    requests: heads.map((head) => ({
      id: String(head.id),
      number: text(head.number),
      items: new Set(
        rows
          .filter((row) => row.documentId === head.id)
          .map((row) => String(row.itemCode)),
      ),
    })),
  };
}

/** Bought, on the way, or asked for and not ordered yet. */
export const COMING: ReadonlySet<UsablePart['kind']> = new Set([
  'purchase',
  'billed',
  'requested',
]);
export const HELD: ReadonlySet<UsablePart['kind']> = new Set([
  'promised',
  'reserved',
]);
