import type { DatabaseConnection } from '@nocobase/db';

import { shortItems } from '../manufacturing/work-order-products.js';
import { numberOf, roundTo } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import {
  isSupply,
  partsFor,
  usableParts,
  type PartDocumentType,
  type UsablePart,
} from './usable.js';

/**
 * Why a work order or a sales order may be late (de-bai-noi-phan-he.md, part C, item 4): goods promised for after the day they are
 * wanted, or a work order past its end day. Days only; nothing is blocked.
 */

type Row = Record<string, unknown>;

export interface DelayDocument {
  readonly type: PartDocumentType;
  readonly id: string | null;
  readonly number: string | null;
  readonly partner: string | null;
}

export interface Delay {
  /** `material`: something arrives after it is wanted. `overdue`: the work order is past its end day. */
  readonly kind: 'material' | 'overdue';
  readonly days: number;
  /** The work order held up; `null` for a line of a sales order delivered from stock. */
  readonly workOrder: DelayDocument | null;
  readonly item: string | null;
  readonly itemName: string | null;
  readonly needDate: string;
  /** The day the goods are promised for (may be past); `null` for `overdue`. */
  readonly promisedDate: string | null;
  /** The document to open: what brings the goods, or the late work order. */
  readonly document: DelayDocument;
}

interface Need {
  item: string;
  name: string | null;
  warehouse: string | null;
  qty: number;
  day: string;
}

const RUNNING = ['approved', 'active'];
const UNFINISHED = ['approved', 'active', 'paused'];

const daysBetween = (from: string, to: string): number =>
  Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86_400_000,
  );

const addNeed = (needs: Map<string, Need>, one: Need): void => {
  const key = `${one.item}|${one.warehouse ?? ''}`;
  const held = needs.get(key);
  if (!held) {
    needs.set(key, one);
    return;
  }
  held.qty += one.qty;
  if (one.day < held.day) held.day = one.day;
};

/**
 * When what is wanted on `need.day` is not covered by what is held: the supply that does cover it (else the last one known), if it is
 * promised for later. A promise already past is at the earliest today.
 */
function lateSupply(
  parts: readonly UsablePart[],
  need: Need,
  today: string,
): { days: number; part: UsablePart } | null {
  let held = 0;
  const supplies: UsablePart[] = [];
  for (const part of parts) {
    if (isSupply(part.kind)) supplies.push(part);
    else if (part.kind === 'onHand') held += part.qty;
    else if (part.kind === 'promised' || part.kind === 'reserved')
      held -= part.qty;
  }
  if (roundTo(need.qty - held, 9) <= 0) return null;
  supplies.sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));
  let last: UsablePart | undefined;
  for (const part of supplies) {
    held += part.qty;
    last = part;
    if (roundTo(need.qty - held, 9) <= 0) break;
  }
  if (!last?.date) return null;
  const days = daysBetween(need.day, last.date > today ? last.date : today);
  return days > 0 ? { days, part: last } : null;
}

const materialDelay = (
  found: { days: number; part: UsablePart },
  need: Need,
  workOrder: DelayDocument | null,
): Delay => ({
  kind: 'material',
  days: found.days,
  workOrder,
  item: need.item,
  itemName: need.name,
  needDate: need.day,
  promisedDate: found.part.date,
  document: {
    type: found.part.documentType!,
    id: found.part.documentId,
    number: found.part.number,
    partner: found.part.partner,
  },
});

/** The later, the worse; the material first when as late, since it is what to chase. */
const worst = (reasons: readonly Delay[]): Delay | null =>
  [...reasons].sort(
    (a, b) =>
      b.days - a.days ||
      Number(a.kind === 'overdue') - Number(b.kind === 'overdue'),
  )[0] ?? null;

/** The worst reason of each of these work orders that has one. A fixed number of statements. */
export async function workOrderDelays(
  tx: DatabaseConnection,
  ids: readonly string[],
  today: string,
): Promise<Map<string, Delay>> {
  const out = new Map<string, Delay>();
  if (!ids.length) return out;
  const heads = await tx.query
    .selectFrom('workOrders')
    .select([
      'id',
      'number',
      'status',
      'itemId',
      'itemName',
      'qty',
      'producedQty',
      'processLossQty',
      'skipTransfer',
      'sourceWarehouseId',
      'plannedStartDate',
      'expectedEndDate',
    ])
    .where('id', 'in', [...ids])
    .where('status', 'in', UNFINISHED)
    .execute<Row>();
  if (!heads.length) return out;
  const rows = await tx.query
    .selectFrom('workOrderItems')
    .select([
      'documentId',
      'itemId',
      'itemName',
      'sourceWarehouseId',
      'requiredStockQty',
      'transferredQty',
      'consumedQty',
      'includeItemInManufacturing',
    ])
    .where(
      'documentId',
      'in',
      heads.map((head) => String(head.id)),
    )
    .execute<Row>();
  const parts = await usableParts(tx, [
    ...new Set(rows.map((row) => String(row.itemId))),
  ]);
  const byItem = new Map<string, UsablePart[]>();
  for (const part of parts) {
    const held = byItem.get(part.item);
    if (held) held.push(part);
    else byItem.set(part.item, [part]);
  }
  // Several finished goods, maybe in different units: the head's quantities say nothing about what is left.
  const goods = await tx.query
    .selectFrom('workOrderProducts')
    .select(['documentId', 'qty', 'producedQty', 'processLossQty'])
    .where(
      'documentId',
      'in',
      heads.map((head) => String(head.id)),
    )
    .execute<Row>();
  const leftOf = new Map<string, number>();
  for (const good of goods) {
    const key = String(good.documentId);
    leftOf.set(
      key,
      (leftOf.get(key) ?? 0) +
        Math.max(
          numberOf(good.qty) -
            numberOf(good.producedQty) -
            numberOf(good.processLossQty),
          0,
        ),
    );
  }
  const rowsOf = new Map<string, Row[]>();
  for (const row of rows) {
    const key = String(row.documentId);
    const held = rowsOf.get(key);
    if (held) held.push(row);
    else rowsOf.set(key, [row]);
  }
  for (const head of heads) {
    const id = String(head.id);
    const self: DelayDocument = {
      type: 'workOrder',
      id,
      number: text(head.number),
      partner: null,
    };
    const reasons: Delay[] = [];
    const end = dateText(head.expectedEndDate);
    const left =
      leftOf.get(id) ??
      numberOf(head.qty) -
        numberOf(head.producedQty) -
        numberOf(head.processLossQty);
    if (end && end < today && roundTo(left, 9) > 0)
      reasons.push({
        kind: 'overdue',
        days: daysBetween(end, today),
        workOrder: self,
        item: text(head.itemId),
        itemName: shortItems(head.itemName),
        needDate: end,
        promisedDate: null,
        document: self,
      });
    const day = dateText(head.plannedStartDate) ?? end;
    if (day && RUNNING.includes(String(head.status))) {
      const needs = new Map<string, Need>();
      for (const row of rowsOf.get(id) ?? []) {
        if (
          row.includeItemInManufacturing !== null &&
          !flag(row.includeItemInManufacturing)
        )
          continue;
        const pending =
          numberOf(row.requiredStockQty) -
          numberOf(
            flag(head.skipTransfer) ? row.consumedQty : row.transferredQty,
          );
        if (roundTo(pending, 9) <= 0) continue;
        addNeed(needs, {
          item: String(row.itemId),
          name: text(row.itemName),
          warehouse:
            text(row.sourceWarehouseId) ?? text(head.sourceWarehouseId),
          qty: pending,
          day,
        });
      }
      for (const need of needs.values()) {
        const found = lateSupply(
          partsFor(byItem.get(need.item) ?? [], {
            item: need.item,
            warehouse: need.warehouse,
            exclude: new Set([id]),
          }),
          need,
          today,
        );
        if (found) reasons.push(materialDelay(found, need, self));
      }
    }
    const reason = worst(reasons);
    if (reason) out.set(id, reason);
  }
  return out;
}

/**
 * The one worst reason of a confirmed sales order: of its work orders, and of what its lines still take from stock (not covered by a
 * work order). `manufacturing: false` leaves the work orders out.
 */
export async function salesOrderDelay(
  tx: DatabaseConnection,
  orderId: string,
  today: string,
  { manufacturing = true }: { manufacturing?: boolean } = {},
): Promise<Delay | null> {
  const order = await tx.query
    .selectFrom('salesOrders')
    .select(['status', 'deliveryDate'])
    .where('id', '=', orderId)
    .executeTakeFirst<Row>();
  if (!order || !RUNNING.includes(String(order.status))) return null;
  const works = manufacturing
    ? await tx.query
        .selectFrom('workOrders')
        .select(['id'])
        .where('salesOrderId', '=', orderId)
        .where('status', 'in', UNFINISHED)
        .execute<Row>()
    : [];
  const shared = manufacturing
    ? await tx.query
        .selectFrom('workOrderProductOrders')
        .select(['documentId'])
        .where('salesOrderId', '=', orderId)
        .execute<Row>()
    : [];
  // `workOrderDelays` keeps the unfinished ones.
  const workIds = [
    ...new Set([
      ...works.map((row) => String(row.id)),
      ...shared.map((row) => String(row.documentId)),
    ]),
  ];
  const reasons = [...(await workOrderDelays(tx, workIds, today)).values()];

  const lines = await tx.query
    .selectFrom('salesOrderItems')
    .select([
      'itemCode',
      'itemName',
      'warehouse',
      'qty',
      'deliveredQty',
      'conversionFactor',
      'deliveryDate',
      'workOrderQty',
      'producedQty',
    ])
    .where('documentId', '=', orderId)
    .execute<Row>();
  const needs = new Map<string, Need>();
  for (const line of lines) {
    const item = text(line.itemCode);
    const day = dateText(line.deliveryDate) ?? dateText(order.deliveryDate);
    if (!item || !day) continue;
    const owed =
      (numberOf(line.qty) - numberOf(line.deliveredQty)) *
        (numberOf(line.conversionFactor) || 1) -
      (manufacturing
        ? Math.max(numberOf(line.workOrderQty) - numberOf(line.producedQty), 0)
        : 0);
    if (roundTo(owed, 9) <= 0) continue;
    addNeed(needs, {
      item,
      name: text(line.itemName),
      warehouse: text(line.warehouse),
      qty: owed,
      day,
    });
  }
  if (needs.size) {
    const stocked = new Set(
      (
        await tx.query
          .selectFrom('items')
          .select(['id'])
          .where('id', 'in', [
            ...new Set([...needs.values()].map((need) => need.item)),
          ])
          .where('isStockItem', '=', true)
          .execute<Row>()
      ).map((row) => String(row.id)),
    );
    const parts = await usableParts(tx, [...stocked]);
    const exclude = new Set([orderId, ...workIds]);
    for (const need of needs.values()) {
      if (!stocked.has(need.item)) continue;
      const found = lateSupply(
        partsFor(parts, {
          item: need.item,
          warehouse: need.warehouse,
          exclude,
        }),
        need,
        today,
      );
      if (found) reasons.push(materialDelay(found, need, null));
    }
  }
  return worst(reasons);
}
