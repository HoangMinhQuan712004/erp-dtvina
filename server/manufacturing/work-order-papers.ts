import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { dateText } from '../accounting/records.js';
import { upWhole, wholeUnitsOf } from '../catalogs/uom.js';
import { figuresOf, partsFor, usableParts } from '../stock/usable.js';
import {
  defaultEntryRows,
  entryOrder,
  pendingLossQty,
} from './finished-goods.js';
import { issuedLots, splitByLot } from './issued-lots.js';
import { leftToIssue, readOrder, text } from './material-common.js';
import { pendingTransferRows, returnableRows } from './material-issue.js';
import { readManufacturingSettings } from './settings.js';
import { deliveryDateOf, shortOf } from './work-order-needs.js';

/** What each material of an order still needs and what the store has for it. */
function materialsOf(
  order: {
    readonly head: Record<string, unknown>;
    readonly items: readonly Record<string, unknown>[];
  },
  parts: Awaited<ReturnType<typeof usableParts>>,
  needBy: Parameters<typeof figuresOf>[1],
  whole: ReadonlySet<string>,
): MaterialView[] {
  const own = new Set([String(order.head.id)]);
  return order.items
    .filter((row) => row.includeItemInManufacturing !== false)
    .map((row) => {
      const warehouse =
        text(row.sourceWarehouseId) ?? text(order.head.sourceWarehouseId);
      const required = numberOf(row.requiredStockQty);
      const transferred = numberOf(row.transferredQty);
      const pending = leftToIssue(
        required,
        transferred,
        whole.has(String(row.stockUomId ?? row.uomId)),
      );
      const figures = figuresOf(
        partsFor(parts, {
          item: String(row.itemId),
          warehouse,
          exclude: own,
        }),
        needBy,
      );
      return {
        id: String(row.id),
        itemId: String(row.itemId),
        itemName: text(row.itemName),
        uomId: text(row.stockUomId) ?? text(row.uomId),
        required,
        transferred,
        consumed: numberOf(row.consumedQty),
        returned: numberOf(row.returnedQty),
        pending,
        sourceWarehouseId: warehouse,
        onHand: figures.onHand,
        usable: figures.usable,
        late: figures.late,
        lateDate: figures.lateDate,
        short: shortOf(pending, figures.usable),
        // Still short when what is bought and on its way is left aside: the workshop does not have it yet.
        bare: shortOf(pending, figures.usable - figures.incoming),
      };
    });
}

/**
 * The materials of several open orders, for a board: two reads of the orders and one of the store, whatever their number.
 * The sales day is read only for an order with no date of its own.
 */
export async function materialsOfOrders(
  tx: DatabaseConnection,
  orderIds: readonly string[],
): Promise<Map<string, MaterialView[]>> {
  const out = new Map<string, MaterialView[]>();
  if (!orderIds.length) return out;
  const heads = await tx.query
    .selectFrom('workOrders')
    .selectAll()
    .where('id', 'in', [...orderIds])
    .execute<Record<string, unknown>>();
  const items = await tx.query
    .selectFrom('workOrderItems')
    .selectAll()
    .where('documentId', 'in', [...orderIds])
    .orderBy('sort')
    .execute<Record<string, unknown>>();
  const parts = await usableParts(tx, [
    ...new Set(items.map((row) => String(row.itemId))),
  ]);
  const whole = await wholeUnitsOf(
    tx,
    items.map((row) => text(row.stockUomId)),
  );
  for (const head of heads) {
    const id = String(head.id);
    const salesOrderId = text(head.salesOrderId);
    const needBy =
      dateText(head.plannedStartDate) ??
      dateText(head.expectedEndDate) ??
      (salesOrderId
        ? await deliveryDateOf(
            tx,
            salesOrderId,
            text(head.salesOrderLineId) ?? undefined,
          )
        : null);
    out.set(
      id,
      materialsOf(
        { head, items: items.filter((row) => String(row.documentId) === id) },
        parts,
        needBy,
        whole,
      ),
    );
  }
  return out;
}

/**
 * What the overview of a work order shows and what a paper starts with (docs/design/san-xuat-fields/dot-5-nhap-thanh-pham.md): read from
 * the order and the stock bins, nothing written. The materials carry what each needs, what was issued, used and returned, the stock where
 * it is taken from and what is short of the rest ("Thiếu nguyên liệu" block).
 */
export interface MaterialView {
  readonly id: string;
  readonly itemId: string;
  readonly itemName: string | null;
  readonly uomId: string | null;
  /** In the stock unit: needs, issued, used (consumed), returned, still to issue. */
  readonly required: number;
  readonly transferred: number;
  readonly consumed: number;
  readonly returned: number;
  readonly pending: number;
  readonly sourceWarehouseId: string | null;
  readonly onHand: number;
  /** "Còn dùng được" for this order: the other claims taken off, its own not. May be below nothing. */
  readonly usable: number;
  /** Due after the order's start (else end) day, so not in `usable`, and the first of those days. */
  readonly late: number;
  readonly lateDate: string | null;
  readonly short: number;
  readonly bare: number;
}

export async function overviewOf(
  tx: DatabaseConnection,
  orderId: string,
): Promise<Record<string, unknown>> {
  const order = await readOrder(tx, orderId);
  const parts = await usableParts(tx, [
    ...new Set(order.items.map((row) => String(row.itemId))),
  ]);
  const start = dateText(order.head.plannedStartDate);
  const end = dateText(order.head.expectedEndDate);
  const salesOrderId = text(order.head.salesOrderId);
  const salesDay = salesOrderId
    ? await deliveryDateOf(
        tx,
        salesOrderId,
        text(order.head.salesOrderLineId) ?? undefined,
      )
    : null;
  const needBy = start ?? end ?? salesDay;
  const whole = await wholeUnitsOf(
    tx,
    order.items.map((row) => text(row.stockUomId) ?? text(row.uomId)),
  );
  const needs = materialsOf(order, parts, needBy, whole);
  const materials = needs.map((row) => ({
    ...row,
    short: upWhole(row.short, whole.has(row.uomId ?? '')),
  }));
  const qty = numberOf(order.head.qty);
  const made = numberOf(order.head.producedQty);
  return {
    status: text(order.head.status),
    qty,
    producedQty: made,
    processLossQty: numberOf(order.head.processLossQty),
    left: Math.max(roundTo(qty - made, 9), 0),
    wipWarehouseId: text(order.head.wipWarehouseId),
    fgWarehouseId: text(order.head.fgWarehouseId),
    // Whether the consumption paper is in use ("Tiêu hao nguyên liệu"): the order's "Tạo" offers it only then.
    materialConsumption: (await readManufacturingSettings(tx))
      .materialConsumption,
    needBy,
    // "theo đơn": the expected end is still the delivery date of the sales order.
    expectedEndFromOrder: !!end && end === salesDay,
    materials,
    shortages: materials.filter((row) => row.short > 0),
  };
}

/** How far the confirmed papers of one kind have come, and who confirmed the last of them. */
export interface PaperDone {
  /** Materials not yet issued in full, or finished goods not yet received in full. */
  readonly lacking: number;
  /** The quantity still to receive, for an order that makes one item. */
  readonly left?: number;
  /** Absent while no paper is confirmed: a cancelled one counts for nothing. */
  readonly last?: { readonly name: string | null; readonly date: string };
}

async function lastPaper(
  tx: DatabaseConnection,
  collection: 'manufactureTransfers' | 'manufactureEntries',
  orderId: string,
): Promise<PaperDone['last']> {
  const rows = await tx.query
    .selectFrom(collection)
    .select(
      collection === 'manufactureTransfers'
        ? ['createdById', 'postingDate', 'createdAt', 'isReturn']
        : ['createdById', 'postingDate', 'createdAt'],
    )
    .where('workOrderId', '=', orderId)
    .where('status', '=', 'approved')
    .orderBy('postingDate', 'desc')
    .orderBy('createdAt', 'desc')
    .execute<Record<string, unknown>>();
  // A paper that brings material back is not an issue.
  const last = rows.find((row) => !row.isReturn || row.isReturn === '0');
  if (!last) return undefined;
  const user = await tx.query
    .selectFrom('user')
    .select(['name'])
    .where('id', '=', String(last.createdById))
    .executeTakeFirst<{ name: string | null }>();
  return { name: user?.name ?? null, date: dateText(last.postingDate) ?? '' };
}

/** What the lines "Xuất nguyên liệu" and "Nhập thành phẩm" of an order say, read from its confirmed papers. */
export async function paperProgress(
  tx: DatabaseConnection,
  orderId: string,
): Promise<{ readonly issue: PaperDone; readonly entry: PaperDone }> {
  const order = await readOrder(tx, orderId);
  const short = (qty: unknown, done: number): number =>
    Math.max(roundTo(numberOf(qty) - done, 9), 0);
  const materials = order.items.filter(
    (row) => row.includeItemInManufacturing !== false,
  );
  const products = order.products?.length ? order.products : [order.head];
  const open = products
    .map((row) =>
      short(row.qty, numberOf(row.producedQty) + numberOf(row.processLossQty)),
    )
    .filter((left) => left > 0);
  return {
    issue: {
      lacking: materials.filter(
        (row) => short(row.requiredStockQty, numberOf(row.transferredQty)) > 0,
      ).length,
      last: await lastPaper(tx, 'manufactureTransfers', orderId),
    },
    entry: {
      lacking: open.length,
      ...(products.length === 1 ? { left: open[0] ?? 0 } : {}),
      last: await lastPaper(tx, 'manufactureEntries', orderId),
    },
  };
}

/**
 * The head and rows a paper of the order starts with, for the form to show; the save fills and checks the rest. A paper that
 * takes from the workshop also gets the lots issued to the order that are still there, its rows split over them.
 */
export async function paperDefaults(
  tx: DatabaseConnection,
  orderId: string,
  kind: 'transfer' | 'additional' | 'return' | 'consumption' | 'entry',
  qty?: number,
  productId?: string,
): Promise<Record<string, unknown>> {
  const found = await paperRows(tx, orderId, kind, qty, productId);
  if (kind === 'transfer' || kind === 'additional') return found;
  const { items } = await readOrder(tx, orderId);
  const lots = await issuedLots(tx, orderId, items);
  // The rows of an entry come split already.
  const rows = kind === 'entry' ? found.rows : splitByLot(found.rows, lots);
  if (kind !== 'return')
    return { ...found, rows, lots: Object.fromEntries(lots) };
  const held = await workshopStock(tx, orderId);
  return {
    ...found,
    rows: withinStock(rows, held),
    lots: Object.fromEntries(lots),
    workshopStock: Object.fromEntries(held),
  };
}

/**
 * What the order's workshop store holds of its materials, in the stock unit, by item and by `item|lot`: what was issued may
 * since have left it on another paper, and only what lies there can be given back (#289).
 */
async function workshopStock(
  tx: DatabaseConnection,
  orderId: string,
): Promise<Map<string, number>> {
  const order = await readOrder(tx, orderId);
  const held = new Map<string, number>();
  const warehouse = text(order.head.wipWarehouseId);
  const items = order.items.map((row) => String(row.itemId));
  if (!warehouse || !items.length) return held;
  for (const item of items) held.set(item, 0);
  const knex = await tx.client<Knex>();
  const entries = (await knex('stock_ledger_entries')
    .where({ warehouse, is_cancelled: false })
    .whereIn('item_code', items)
    .groupBy('item_code', 'batch_no')
    .select('item_code', 'batch_no')
    .sum({ qty: 'actual_qty' })) as unknown as {
    item_code: string;
    batch_no: string | null;
    qty: number | string | null;
  }[];
  for (const row of entries) {
    const qty = Math.max(numberOf(row.qty), 0);
    held.set(row.item_code, roundTo((held.get(row.item_code) ?? 0) + qty, 9));
    if (row.batch_no) held.set(`${row.item_code}|${row.batch_no}`, qty);
  }
  return held;
}

/** The rows of a return, none above what still lies in the workshop: a material that is gone stands at 0. */
function withinStock(
  rows: readonly Record<string, unknown>[],
  held: ReadonlyMap<string, number>,
): Record<string, unknown>[] {
  const left = new Map(held);
  return rows.map((row) => {
    const item = String(row.itemId);
    const lot = text(row.batchNo);
    const key = lot ? `${item}|${lot}` : item;
    const factor = numberOf(row.conversionFactor) || 1;
    const qty = Math.min(numberOf(row.qty) * factor, left.get(key) ?? 0);
    left.set(key, roundTo((left.get(key) ?? 0) - qty, 9));
    return { ...row, qty: roundTo(qty / factor, 9) };
  });
}

async function paperRows(
  tx: DatabaseConnection,
  orderId: string,
  kind: 'transfer' | 'additional' | 'return' | 'consumption' | 'entry',
  qty?: number,
  productId?: string,
): Promise<{
  values: Record<string, unknown>;
  rows: Record<string, unknown>[];
}> {
  let order = await readOrder(tx, orderId);
  // A finished goods paper is of one item of an order that makes several.
  if (kind === 'entry') order = entryOrder(order, productId ?? null);
  const wip = text(order.head.wipWarehouseId);
  const source = text(order.head.sourceWarehouseId);
  if (kind === 'transfer')
    return {
      values: {
        workOrderId: orderId,
        fromWarehouseId: source,
        toWarehouseId: wip,
      },
      rows: await pendingTransferRows(tx, orderId),
    };
  if (kind === 'additional')
    return {
      values: {
        workOrderId: orderId,
        isAdditionalTransfer: true,
        fromWarehouseId: source,
        toWarehouseId: wip,
      },
      rows: [],
    };
  if (kind === 'return') {
    const rows = await returnableRows(tx, orderId);
    // One store for the whole paper when every line goes back to the same one.
    const stores = new Set(rows.map((row) => text(row.targetWarehouseId)));
    return {
      values: {
        workOrderId: orderId,
        isReturn: true,
        fromWarehouseId: wip,
        toWarehouseId: stores.size === 1 ? [...stores][0] : null,
      },
      rows,
    };
  }
  if (kind === 'consumption') {
    // What the order still holds in the workshop; an order that takes straight from the store, what it still needs.
    const direct = !!order.head.skipTransfer;
    const whole = await wholeUnitsOf(
      tx,
      order.items.map((item) => text(item.stockUomId)),
    );
    return {
      values: {
        workOrderId: orderId,
        fromWarehouseId: direct ? source : wip,
      },
      rows: direct
        ? order.items.flatMap((item) => {
            const need = roundTo(
              numberOf(item.requiredStockQty) - numberOf(item.consumedQty),
              9,
            );
            return need > 0
              ? [
                  {
                    itemId: item.itemId,
                    itemName: item.itemName,
                    qty: upWhole(need, whole.has(String(item.stockUomId))),
                    uomId: item.stockUomId,
                    workOrderItemId: item.id,
                    sourceWarehouseId: text(item.sourceWarehouseId) ?? source,
                  },
                ]
              : [];
          })
        : (await returnableRows(tx, orderId)).map((row) => ({
            ...row,
            targetWarehouseId: undefined,
          })),
    };
  }
  const left = Math.max(
    roundTo(
      numberOf(order.head.qty) -
        numberOf(order.head.producedQty) -
        numberOf(order.head.processLossQty),
      9,
    ),
    0,
  );
  const make = qty ?? left;
  return {
    values: {
      workOrderId: orderId,
      itemId: text(order.head.itemId),
      ...(order.productId ? { workOrderProductId: order.productId } : {}),
      fromWarehouseId: wip,
      toWarehouseId: text(order.head.fgWarehouseId),
      fgCompletedQty: make,
      // What the operations lost and no entry booked: the finished goods that arrive are `make - loss`.
      processLossQty: pendingLossQty(order) < make ? pendingLossQty(order) : 0,
    },
    rows: await defaultEntryRows(tx, orderId, make, order.productId ?? null),
  };
}
