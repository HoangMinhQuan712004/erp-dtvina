import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { defaultEntryRows, pendingLossQty } from './finished-goods.js';
import { readOrder, text, type Row } from './material-common.js';
import { pendingTransferRows, returnableRows } from './material-issue.js';
import { readManufacturingSettings } from './settings.js';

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
  readonly short: number;
}

export async function overviewOf(
  tx: DatabaseConnection,
  orderId: string,
): Promise<Record<string, unknown>> {
  const order = await readOrder(tx, orderId);
  const ids = [...new Set(order.items.map((row) => String(row.itemId)))];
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
  const materials: MaterialView[] = order.items
    .filter((row) => row.includeItemInManufacturing !== false)
    .map((row) => {
      const warehouse =
        text(row.sourceWarehouseId) ?? text(order.head.sourceWarehouseId);
      const required = numberOf(row.requiredStockQty);
      const transferred = numberOf(row.transferredQty);
      const pending = Math.max(roundTo(required - transferred, 9), 0);
      const onHand = roundTo(held(String(row.itemId), warehouse), 9);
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
        onHand,
        short: Math.max(roundTo(pending - onHand, 9), 0),
      };
    });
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
    materialConsumption: (await readManufacturingSettings(tx)).materialConsumption,
    materials,
    shortages: materials.filter((row) => row.short > 0),
  };
}

/** The head and rows a paper of the order starts with, for the form to show; the save fills and checks the rest. */
export async function paperDefaults(
  tx: DatabaseConnection,
  orderId: string,
  kind: 'transfer' | 'additional' | 'return' | 'entry',
  qty?: number,
): Promise<Record<string, unknown>> {
  const order = await readOrder(tx, orderId);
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
  if (kind === 'return')
    return {
      values: {
        workOrderId: orderId,
        isReturn: true,
        fromWarehouseId: wip,
        toWarehouseId: source,
      },
      rows: await returnableRows(tx, orderId),
    };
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
      fromWarehouseId: wip,
      toWarehouseId: text(order.head.fgWarehouseId),
      fgCompletedQty: make,
      // What the operations lost and no entry booked: the finished goods that arrive are `make - loss`.
      processLossQty: pendingLossQty(order) < make ? pendingLossQty(order) : 0,
    },
    rows: await defaultEntryRows(tx, orderId, make),
  };
}
