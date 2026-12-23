import type { DatabaseConnection } from '@nocobase/db';

import { numberOf } from '../accounting/posting-math.js';
import { text } from '../accounting/records.js';
import {
  figuresOf,
  partsFor,
  usableParts,
  type UsableFigures,
} from '../stock/usable.js';
import { buildWorkOrder } from './work-order.js';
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
  const own = new Set(input.workOrderId ? [input.workOrderId] : []);
  return {
    itemId: String(built.header.itemId),
    itemName: String(built.header.itemName),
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
        short: shortOf(need, figures.usable),
      };
    }),
    operations: built.operations.map((row) => ({
      sequence: numberOf(row.sequence),
      previousSteps: text(row.previousSteps),
      operationId: String(row.operationId),
      workstationId: String(row.workstationId),
      timeInMins: numberOf(row.timeInMins),
    })),
  };
}

/** The block "Dùng" of a BOM: the work orders made from it that are open, and the ones done this month (the mock `bom-mo`). */
export async function bomUsage(
  tx: DatabaseConnection,
  bomId: string,
): Promise<{ readonly open: number; readonly doneThisMonth: number }> {
  const start = new Date();
  start.setDate(1);
  start.setHours(0, 0, 0, 0);
  const rows = await tx.query
    .selectFrom('workOrders')
    .select(['status', 'statusChangedAt'])
    .where('bomId', '=', bomId)
    .where('status', 'in', [
      'approved',
      'active',
      'paused',
      'completed',
      'closed',
    ])
    .execute<Row>();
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
  return { open, doneThisMonth: done };
}
