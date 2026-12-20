import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { text } from '../accounting/records.js';
import { buildWorkOrder } from './work-order.js';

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
    readonly uomId: string;
    readonly operationId: string | null;
    readonly sourceWarehouseId: string | null;
    readonly onHand: number;
    readonly short: number;
  }[];
  readonly operations: readonly {
    readonly sequence: number;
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
    { preview: true },
  );
  const ids = [...new Set(built.items.map((row) => String(row.itemId)))];
  const bins = ids.length
    ? await tx.query
        .selectFrom('stockBins')
        .select(['itemCode', 'warehouse', 'actualQty'])
        .where('itemCode', 'in', ids)
        .execute<Row>()
    : [];
  const held = (itemId: string, warehouse: string | null): number =>
    bins
      .filter(
        (bin) =>
          String(bin.itemCode) === itemId &&
          (!warehouse || String(bin.warehouse) === warehouse),
      )
      .reduce((sum, bin) => sum + numberOf(bin.actualQty), 0);
  return {
    itemId: String(built.header.itemId),
    itemName: String(built.header.itemName),
    uomId: String(built.header.uomId),
    bomId: String(built.header.bomId),
    withOperations: Boolean(built.header.withOperations),
    materials: built.items.map((row) => {
      const warehouse = text(row.sourceWarehouseId);
      const need = numberOf(row.requiredStockQty);
      const onHand = roundTo(held(String(row.itemId), warehouse), 9);
      return {
        itemId: String(row.itemId),
        itemName: String(row.itemName),
        requiredQty: numberOf(row.requiredQty),
        uomId: String(row.uomId),
        operationId: text(row.operationId),
        sourceWarehouseId: warehouse,
        onHand,
        short: Math.max(roundTo(need - onHand, 9), 0),
      };
    }),
    operations: built.operations.map((row) => ({
      sequence: numberOf(row.sequence),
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
