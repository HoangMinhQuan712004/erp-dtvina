import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';
import { upWhole, wholeUnitsOf } from '../catalogs/uom.js';

import { dateText } from '../accounting/records.js';

import { numberOf } from '../accounting/posting-math.js';
import { text } from '../accounting/records.js';
import {
  figuresOf,
  partsFor,
  usableParts,
  type UsableFigures,
} from '../stock/usable.js';
import { buildWorkOrder, stepsKey } from './work-order.js';
import { deliveryDateOf, shortOf } from './work-order-needs.js';

type Row = Record<string, unknown>;

/**
 * What a work order would hold, before it is saved: the materials the BOM asks for `qty`, the stock each has in the warehouse it is
 * taken from (all warehouses when none is named) and what is short, and the operations with their times. The new work order's
 * "Nguyên liệu" tab reads this (the mock `lenh-nhap`). Money is left out: a rate is the BOM's and is shown by the saved order.
 */
export interface WorkOrderPreview {
  readonly itemId: string;
  readonly itemName: string;
  readonly stepsKey: string;
  readonly uomId: string;
  readonly bomId: string;
  readonly withOperations: boolean;
  readonly materials: readonly {
    readonly itemId: string;
    readonly itemName: string;
    readonly requiredQty: number;
    /** The same need in the stock unit, the one `onHand` and `usable` are counted in. */
    readonly requiredStockQty: number;
    readonly stockUomId: string | null;
    readonly uomId: string;
    readonly operationId: string | null;
    readonly sourceWarehouseId: string | null;
    readonly onHand: number;
    /** "Còn dùng được" and its sums (`stock/usable.ts`); may be below nothing. */
    readonly usable: number;
    readonly figures: UsableFigures;
    readonly short: number;
  }[];
  /** The day the materials are wanted: what arrives later is not counted (`figures.late`). */
  readonly needBy: string | null;
  /** The delivery date of the sales order named, which the new order takes as its expected end ("theo đơn"). */
  readonly salesDeliveryDate: string | null;
  readonly operations: readonly {
    readonly sequence: number;
    readonly previousSteps: string | null;
    readonly operationId: string;
    readonly workstationId: string;
    readonly timeInMins: number;
    /** The last expected end of the running orders that still have work at this station; null when none. */
    readonly busyUntil: string | null;
    /** Another order is running there, with or without a day. */
    readonly busy: boolean;
  }[];
}

export async function previewWorkOrder(
  tx: DatabaseConnection,
  input: {
    readonly bomId?: string;
    readonly itemId?: string;
    readonly qty: number;
    readonly sourceWarehouseId?: string;
    readonly plannedStartDate?: string;
    readonly expectedEndDate?: string;
    readonly salesOrderId?: string;
    readonly salesOrderLineId?: string;
    /** The draft being looked at: its own claims are left out. */
    readonly workOrderId?: string;
    readonly shortEntry?: boolean;
  },
): Promise<WorkOrderPreview> {
  const built = await buildWorkOrder(
    tx,
    {
      bomId: input.bomId,
      itemId: input.itemId,
      qty: input.qty,
      sourceWarehouseId: input.sourceWarehouseId,
    },
    { preview: true, shortEntry: input.shortEntry },
  );
  const salesDeliveryDate = input.salesOrderId
    ? await deliveryDateOf(tx, input.salesOrderId, input.salesOrderLineId)
    : null;
  const needBy =
    input.plannedStartDate ?? input.expectedEndDate ?? salesDeliveryDate;
  const parts = await usableParts(tx, [
    ...new Set(built.items.map((row) => String(row.itemId))),
  ]);
  const whole = await wholeUnitsOf(
    tx,
    built.items.map((row) => text(row.stockUomId)),
  );
  const own = new Set(input.workOrderId ? [input.workOrderId] : []);
  const load = await stationLoad(
    tx,
    built.operations.map((row) => String(row.workstationId)),
    input.workOrderId,
  );
  return {
    itemId: String(built.header.itemId),
    itemName: String(built.header.itemName),
    // Two items share a work order only when these are the same.
    stepsKey: stepsKey(built.operations),
    uomId: String(built.header.uomId),
    bomId: String(built.header.bomId),
    withOperations: Boolean(built.header.withOperations),
    needBy,
    salesDeliveryDate,
    materials: built.items.map((row) => {
      const warehouse = text(row.sourceWarehouseId);
      const need = numberOf(row.requiredStockQty);
      const picked = partsFor(parts, {
        item: String(row.itemId),
        warehouse,
        exclude: own,
      });
      const figures = figuresOf(picked, needBy);
      return {
        itemId: String(row.itemId),
        itemName: String(row.itemName),
        requiredQty: numberOf(row.requiredQty),
        requiredStockQty: need,
        stockUomId: text(row.stockUomId),
        uomId: String(row.uomId),
        operationId: text(row.operationId),
        sourceWarehouseId: warehouse,
        onHand: figures.onHand,
        usable: figures.usable,
        figures,
        short: upWhole(
          shortOf(need, figures.usable),
          whole.has(String(row.stockUomId)),
        ),
      };
    }),
    operations: built.operations.map((row) => ({
      sequence: numberOf(row.sequence),
      previousSteps: text(row.previousSteps),
      operationId: String(row.operationId),
      workstationId: String(row.workstationId),
      timeInMins: numberOf(row.timeInMins),
      busy: load.has(String(row.workstationId)),
      busyUntil: load.get(String(row.workstationId)) ?? null,
    })),
  };
}

/** The stations with work of a running order still to do, each with the last day one of them is due. */
async function stationLoad(
  tx: DatabaseConnection,
  stations: readonly string[],
  except: string | undefined,
): Promise<Map<string, string | null>> {
  const load = new Map<string, string | null>();
  const ids = [...new Set(stations.filter(Boolean))];
  if (!ids.length) return load;
  const knex = await tx.client<Knex>();
  const rows: Row[] = await knex('work_order_operations as p')
    .join('work_orders as w', 'w.id', 'p.document_id')
    .leftJoin('work_order_products as g', 'g.id', 'p.work_order_product_id')
    .whereIn('p.workstation_id', ids)
    .whereIn('w.status', ['approved', 'active'])
    .whereRaw('coalesce(p.completed_qty, 0) < coalesce(g.qty, w.qty)')
    .whereNot('w.id', except ?? '')
    .select(
      'p.workstation_id as station',
      'w.expected_end_date as due',
    );
  for (const row of rows) {
    const id = String(row.station);
    const due = dateText(row.due);
    const held = load.get(id) ?? null;
    load.set(id, due && (!held || due > held) ? due : held);
  }
  return load;
}

/** The block "Dùng" of a BOM: the work orders made from it that are open, and the ones done this month (the mock `bom-mo`). */
export async function bomUsage(
  tx: DatabaseConnection,
  bomId: string,
): Promise<{
  readonly open: number;
  readonly doneThisMonth: number;
  /** Orders of several items that make one of them by this BOM (their head names none), as rows of the BOM's tab. */
  readonly shared: readonly Row[];
}> {
  const goods = await tx.query
    .selectFrom('workOrderProducts')
    .select(['documentId', 'qty', 'producedQty', 'uomId'])
    .where('bomId', '=', bomId)
    .execute<Row>();
  const shared = goods.map((row) => String(row.documentId));
  const heads = shared.length
    ? await tx.query
        .selectFrom('workOrders')
        .select(['id', 'number', 'status', 'expectedEndDate', 'createdAt'])
        .where('id', 'in', shared)
        .execute<Row>()
    : [];
  const start = new Date();
  start.setDate(1);
  start.setHours(0, 0, 0, 0);
  const counted = ['approved', 'active', 'paused', 'completed', 'closed'];
  const rows = await tx.query
    .selectFrom('workOrders')
    .select(['status', 'statusChangedAt'])
    .where('bomId', '=', bomId)
    .where('status', 'in', counted)
    .execute<Row>();
  if (shared.length)
    rows.push(
      ...(await tx.query
        .selectFrom('workOrders')
        .select(['status', 'statusChangedAt'])
        .where('id', 'in', shared)
        .where('status', 'in', counted)
        .execute<Row>()),
    );
  let open = 0;
  let done = 0;
  for (const row of rows) {
    const status = String(row.status);
    if (['approved', 'active', 'paused'].includes(status)) open += 1;
    else if (
      ['completed', 'closed'].includes(status) &&
      row.statusChangedAt &&
      (row.statusChangedAt instanceof Date
        ? row.statusChangedAt
        : new Date(text(row.statusChangedAt) ?? 0)) >= start
    )
      done += 1;
  }
  return {
    open,
    doneThisMonth: done,
    // The quantity is this item's, not the whole order's.
    shared: heads.map((head) => {
      const good = goods.find((row) => row.documentId === head.id);
      return {
        ...head,
        qty: good?.qty,
        producedQty: good?.producedQty,
        uomId: good?.uomId,
      };
    }),
  };
}
