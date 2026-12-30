import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../../../accounting/posting-math.js';
import { dateText, flag, text } from '../../../accounting/records.js';
import { upWhole, wholeUnitsOf } from '../../../catalogs/uom.js';
import { readManufacturingSettings } from '../../../manufacturing/settings.js';
import { linkedRows } from '../../../sales/order-work-products.js';
import { usableParts, type UsablePart } from '../../../stock/usable.js';
import { COMING, HELD, requestsOfOrder, sumOf } from './stock.js';

type Row = Record<string, unknown>;

/** Orders whose next step is said; a paused, closed or cancelled one waits for nobody. */
const OPEN = ['approved', 'active', 'completed'];
/** Work orders still to finish, those not confirmed yet included: a second one would make the goods twice. */
const LIVE_WORK = [
  'draft',
  'returned',
  'review',
  'approved',
  'active',
  'paused',
];
const UNCONFIRMED = ['draft', 'returned', 'review'];
const EPSILON = 1e-6;

/** What a line of the order waits for: goods out, the workshop, or a purchase. `service` is no goods at all. */
export type LineStep =
  'ship' | 'service' | 'make' | 'making' | 'buy' | 'buying';

export interface NextPaper {
  readonly type: 'workOrder' | 'purchaseOrder' | 'materialRequest';
  readonly id: string | null;
  readonly number: string | null;
  readonly date: string | null;
}

/** Quantities are in the stock unit `uom`, but for `take`. No money. */
export interface NextLine {
  readonly lineId: string;
  readonly itemId: string;
  readonly itemName: string;
  readonly uom: string;
  readonly step: LineStep;
  /** Still to be delivered. */
  readonly left: number;
  /** In the warehouse the line is delivered from. */
  readonly onHand: number;
  /** Of `onHand`, what an order due earlier or a work order is to have. */
  readonly held: number;
  readonly missing: number;
  /** What nobody makes or buys yet: the quantity the next step is for. */
  readonly uncovered: number;
  /** What can leave now, in the unit of the order line, for the slip. */
  readonly take: number;
  /** The same in the stock unit. */
  readonly ready: number;
  /** What the work orders of the line still make, or how much of `missing` is on its way. */
  readonly covered: number;
  readonly paper: NextPaper | null;
  /** More papers than the one named. */
  readonly morePapers: number;
  readonly work: {
    readonly confirmed: boolean;
    readonly done: number;
    readonly operations: number;
  } | null;
  /** The other warehouse that holds the most of it, while this one is short. */
  readonly elsewhere: {
    readonly warehouse: string;
    readonly qty: number;
  } | null;
  /** For a purchase: where the goods are to come, and by when. */
  readonly warehouseId: string | null;
  readonly due: string | null;
}

export interface OrderLines {
  readonly number: string | null;
  readonly open: boolean;
  readonly lines: readonly NextLine[];
  /** Some line has a BOM: the workshop can work for this order. */
  readonly makes: boolean;
}

const papersOf = (parts: readonly UsablePart[]): UsablePart[] => [
  ...new Map(
    parts.map((part) => [`${part.documentType}:${part.documentId}`, part]),
  ).values(),
];

interface Work {
  readonly id: string;
  readonly number: string | null;
  readonly confirmed: boolean;
  readonly left: number;
  readonly due: string | null;
}

/** The work orders of these lines, by line. */
async function workOf(
  tx: DatabaseConnection,
  lineIds: readonly string[],
): Promise<Map<string, Work[]>> {
  const out = new Map<string, Work[]>();
  if (!lineIds.length) return out;
  const own = await tx.query
    .selectFrom('workOrders')
    .select([
      'id',
      'number',
      'status',
      'qty',
      'producedQty',
      'processLossQty',
      'salesOrderLineId',
      'expectedEndDate',
    ])
    .where('salesOrderLineId', 'in', [...lineIds])
    .where('status', 'in', LIVE_WORK)
    .orderBy('number')
    .execute<Row>();
  for (const row of [...own, ...(await linkedRows(tx, lineIds, LIVE_WORK))]) {
    // The loss of an order of several items is on its goods, not on the head the link repeats.
    const lost = row.linkId ? 0 : numberOf(row.processLossQty);
    const lineId = String(row.salesOrderLineId);
    out.set(lineId, [
      ...(out.get(lineId) ?? []),
      {
        id: String(row.id),
        number: text(row.number),
        confirmed: !UNCONFIRMED.includes(String(row.status)),
        left: Math.max(
          roundTo(numberOf(row.qty) - numberOf(row.producedQty) - lost, 6),
          0,
        ),
        due: dateText(row.expectedEndDate),
      },
    ]);
  }
  return out;
}

async function operationsOf(
  tx: DatabaseConnection,
  workOrderIds: readonly string[],
): Promise<Map<string, { done: number; operations: number }>> {
  const out = new Map<string, { done: number; operations: number }>();
  if (!workOrderIds.length) return out;
  const rows = await tx.query
    .selectFrom('workOrderOperations')
    .select(['documentId', 'status'])
    .where('documentId', 'in', [...workOrderIds])
    .execute<Row>();
  for (const row of rows) {
    const held = out.get(String(row.documentId)) ?? { done: 0, operations: 0 };
    out.set(String(row.documentId), {
      done: held.done + (row.status === 'completed' ? 1 : 0),
      operations: held.operations + 1,
    });
  }
  return out;
}

async function named(
  tx: DatabaseConnection,
  table: string,
  ids: readonly string[],
): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const rows = await tx.query
    .selectFrom(table)
    .select(['id', 'name'])
    .where('id', 'in', [...new Set(ids)])
    .execute<Row>();
  return new Map(rows.map((row) => [String(row.id), text(row.name) ?? '']));
}

/**
 * What each undelivered line of a sales order waits for. Read each time, nothing is stored.
 *
 * Two orders after the same goods do not both see them: stock goes to the order due first, and to the work orders that start by
 * then. The core counts every claim against every order (`stock/usable.ts`), which would tell both to buy.
 */
export async function orderLines(
  tx: DatabaseConnection,
  orderId: string,
): Promise<OrderLines> {
  const order = await tx.query
    .selectFrom('salesOrders')
    .select(['number', 'status', 'deliveryDate', 'skipDeliveryNote'])
    .where('id', '=', orderId)
    .executeTakeFirst<Row>();
  const number = text(order?.number);
  if (
    !order ||
    !OPEN.includes(String(order.status)) ||
    flag(order.skipDeliveryNote)
  )
    return { number, open: false, lines: [], makes: false };
  const rows = await tx.query
    .selectFrom('salesOrderItems')
    .select([
      'id',
      'itemCode',
      'itemName',
      'warehouse',
      'qty',
      'deliveredQty',
      'invoicedQty',
      'conversionFactor',
      'stockUom',
      'deliveryDate',
    ])
    .where('documentId', '=', orderId)
    .orderBy('sort')
    .execute<Row>();
  const itemIds = [...new Set(rows.flatMap((row) => text(row.itemCode) ?? []))];
  const items = new Map(
    itemIds.length
      ? (
          await tx.query
            .selectFrom('items')
            .select(['id', 'uom', 'isStockItem'])
            .where('id', 'in', itemIds)
            .execute<Row>()
        ).map((row) => [String(row.id), row])
      : [],
  );
  const boms = new Set(
    itemIds.length
      ? (
          await tx.query
            .selectFrom('boms')
            .select(['itemId'])
            .where('itemId', 'in', itemIds)
            .where('status', '=', 'approved')
            .where('isActive', '=', true)
            .where('isDefault', '=', true)
            .execute<Row>()
        ).map((row) => String(row.itemId))
      : [],
  );
  const isGoods = (row: Row): boolean =>
    flag(items.get(String(row.itemCode))?.isStockItem);
  // The stock ledger never hears of a service: the invoice behind its slip says it is done.
  const goneOf = (row: Row): number =>
    isGoods(row)
      ? numberOf(row.deliveredQty)
      : Math.max(numberOf(row.deliveredQty), numberOf(row.invoicedQty));
  const waiting = rows.filter(
    (row) => numberOf(row.qty) - goneOf(row) > EPSILON,
  );
  const wanted = [
    ...new Set(waiting.flatMap((row) => text(row.itemCode) ?? [])),
  ];
  const [stock, requests, work, settings] = await Promise.all([
    usableParts(tx, wanted),
    requestsOfOrder(tx, number),
    workOf(
      tx,
      waiting.map((row) => String(row.id)),
    ),
    readManufacturingSettings(tx),
  ]);
  const mine = new Set([
    orderId,
    ...[...work.values()].flat().map((row) => row.id),
  ]);
  const parts = [...stock, ...requests.drafts].filter(
    (part) => !(part.documentId && mine.has(part.documentId)),
  );
  const operations = await operationsOf(tx, [
    ...new Set([...work.values()].flat().map((row) => row.id)),
  ]);
  const uomOf = (row: Row): string =>
    text(row.stockUom) ?? text(items.get(String(row.itemCode))?.uom) ?? '';
  const uoms = await named(tx, 'uoms', waiting.map(uomOf));
  const whole = await wholeUnitsOf(tx, waiting.map(uomOf));
  const places = await named(
    tx,
    'warehouses',
    parts.flatMap((part) =>
      part.kind === 'onHand' && part.warehouse ? [part.warehouse] : [],
    ),
  );

  // Two lines of one item share what there is: the first takes first.
  const taken = new Map<string, { stock: number; coming: number }>();
  const lines = waiting.map((row): NextLine => {
    const itemId = String(row.itemCode);
    const warehouse = text(row.warehouse);
    const factor = numberOf(row.conversionFactor) || 1;
    const due = dateText(row.deliveryDate) ?? dateText(order.deliveryDate);
    const left = roundTo((numberOf(row.qty) - goneOf(row)) * factor, 6);
    const uomId = uomOf(row);
    const base = {
      lineId: String(row.id),
      itemId,
      itemName: text(row.itemName) ?? '',
      uom: uoms.get(uomId) ?? '',
      left,
      warehouseId: warehouse,
      due,
    };
    if (!isGoods(row))
      return {
        ...base,
        step: 'service',
        onHand: 0,
        held: 0,
        missing: 0,
        uncovered: 0,
        take: roundTo(left / factor, 6),
        ready: left,
        covered: 0,
        paper: null,
        morePapers: 0,
        work: null,
        elsewhere: null,
      };
    const own = parts.filter((part) => part.item === itemId);
    const here = own.filter(
      (part) =>
        !warehouse ||
        part.warehouse === warehouse ||
        (!part.warehouse && part.kind !== 'onHand'),
    );
    const onHand = sumOf(here.filter((part) => part.kind === 'onHand'));
    const day = due ?? '9999-12-31';
    const claims = sumOf(
      here.filter(
        (part) =>
          HELD.has(part.kind) &&
          (part.kind === 'reserved'
            ? (part.date ?? '') <= day
            : (part.date ?? '9999-12-31') < day ||
              ((part.date ?? '9999-12-31') === day &&
                (part.number ?? '') < (number ?? ''))),
      ),
    );
    const coming = here
      .filter((part) => COMING.has(part.kind) && part.qty > 0)
      .sort(
        (a, b) =>
          Number(requests.papers.has(b.documentId ?? '')) -
            Number(requests.papers.has(a.documentId ?? '')) ||
          Number(a.kind === 'requested') - Number(b.kind === 'requested') ||
          (a.date ?? '9999').localeCompare(b.date ?? '9999'),
      );
    const key = `${itemId}|${warehouse ?? ''}`;
    const before = taken.get(key) ?? { stock: 0, coming: 0 };
    const held = Math.min(claims, Math.max(onHand, 0));
    const free = Math.max(roundTo(onHand - claims - before.stock, 6), 0);
    const ready = Math.min(free, left);
    const missing = roundTo(left - ready, 6);
    // What was asked for in this order's name is for it; of the rest, what the claims before it leave.
    const ours = sumOf(
      coming.filter((part) => requests.papers.has(part.documentId ?? '')),
    );
    const others = Math.max(
      sumOf(coming) - ours - Math.max(claims - onHand, 0),
      0,
    );
    const expected = Math.max(roundTo(ours + others - before.coming, 6), 0);
    const works = (work.get(base.lineId) ?? []).filter(
      (one) => one.left > EPSILON,
    );
    const making = sumOf(works.map((one) => ({ qty: one.left })));
    const makes = boms.has(itemId) || works.length > 0;
    // Goods with a BOM can still be bought ready made: what is on its way counts before a work order is asked for.
    const bought = !works.length && expected >= missing - EPSILON;
    const step: LineStep =
      missing <= EPSILON
        ? 'ship'
        : makes && !bought
          ? making >= missing - EPSILON
            ? 'making'
            : 'make'
          : bought
            ? 'buying'
            : 'buy';
    const covered =
      step === 'ship'
        ? 0
        : step === 'make' || step === 'making'
          ? making
          : Math.min(expected, missing);
    taken.set(key, {
      stock: before.stock + ready,
      coming:
        before.coming + (step === 'buy' || step === 'buying' ? covered : 0),
    });
    const first = works[0];
    const papers = papersOf(coming);
    const elsewhere = own
      .filter(
        (part) =>
          part.kind === 'onHand' &&
          part.qty > EPSILON &&
          warehouse &&
          part.warehouse &&
          part.warehouse !== warehouse &&
          part.warehouse !== settings.defaultWipWarehouseId,
      )
      .sort((a, b) => b.qty - a.qty)[0];
    const paper: NextPaper | null =
      step === 'ship'
        ? null
        : step === 'make' || step === 'making'
          ? first
            ? {
                type: 'workOrder',
                id: first.id,
                number: first.number,
                date: first.due,
              }
            : null
          : papers[0] && covered > EPSILON
            ? {
                type:
                  papers[0].documentType === 'materialRequest'
                    ? 'materialRequest'
                    : 'purchaseOrder',
                id: papers[0].documentId,
                number: papers[0].number,
                date: papers[0].date,
              }
            : null;
    return {
      ...base,
      step,
      onHand: roundTo(Math.max(onHand, 0), 6),
      held: roundTo(held, 6),
      missing,
      uncovered: upWhole(
        Math.max(roundTo(missing - covered, 6), 0),
        whole.has(uomId),
      ),
      take: roundTo(ready / factor, 6),
      ready,
      covered: roundTo(covered, 6),
      paper,
      morePapers: paper
        ? (paper.type === 'workOrder' ? works.length : papers.length) - 1
        : 0,
      work:
        paper?.type === 'workOrder' && first
          ? {
              confirmed: first.confirmed,
              ...(operations.get(first.id) ?? { done: 0, operations: 0 }),
            }
          : null,
      elsewhere:
        missing > EPSILON && elsewhere?.warehouse
          ? {
              warehouse: places.get(elsewhere.warehouse) ?? '',
              qty: roundTo(elsewhere.qty, 6),
            }
          : null,
    };
  });
  return {
    number,
    open: true,
    lines,
    makes: itemIds.some((item) => boms.has(item)),
  };
}
