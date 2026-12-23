import type { DatabaseConnection } from '@nocobase/db';

import { AccountingError } from '../accounting/errors.js';
import { numberOf, roundTo } from '../accounting/posting-math.js';
import { flag, text } from '../accounting/records.js';
import { goodQtyOf } from './bom-cost.js';

type Row = Record<string, unknown>;

/**
 * Bung BOM: what it takes to make a quantity of the finished good. A service function, not a screen's: the work order of dot 2 calls
 * it to fill its materials and operations, and the production plan added later calls it for every line of a plan (ERPNext
 * `production_plan.py` calls the same functions as the work order).
 *
 * The rules are ERPNext's. Materials: `get_bom_items_as_dict` (bom.py:1613, 1738-1760) takes `bom_item.qty / bom.quantity * qty` for
 * every row, in the unit of the row and in the stock unit; process loss does not reduce what is needed, it raises what must be
 * started (`get_qty_before_process_loss`, production_plan/services/planning_queries.py:36). Operations: a work order's time of an operation
 * is the time of the BOM for `qty` (`work_order/services/operations.py:544`: `time_in_mins / bom.quantity * qty`).
 */

export interface ExplodedMaterial {
  readonly id: string;
  readonly itemId: string;
  readonly itemName: string;
  /** In the unit of the BOM row. */
  readonly qty: number;
  readonly uomId: string;
  readonly conversionFactor: number;
  /** In the stock unit of the item. */
  readonly stockQty: number;
  readonly stockUomId: string;
  readonly sourceWarehouseId: string | null;
  readonly operationId: string | null;
  readonly includeItemInManufacturing: boolean;
  /** The rate of the BOM row per unit of the row (what the BOM stored); the work order keeps it for the value of what was used. */
  readonly rate: number;
}

export interface ExplodedOperation {
  readonly id: string;
  readonly sequence: number;
  readonly previousSteps: string | null;
  readonly operationId: string;
  readonly workstationId: string;
  readonly timeInMins: number;
  readonly hourRate: number;
  readonly operatingCost: number;
}

export interface Explosion {
  readonly bomId: string;
  readonly itemId: string;
  readonly uomId: string;
  /** The quantity the BOM states its materials for. */
  readonly bomQuantity: number;
  readonly processLossPercentage: number;
  readonly processLossQty: number;
  /** The quantity asked, and `quantity / bomQuantity`, the factor every row was scaled by. */
  readonly quantity: number;
  readonly scale: number;
  readonly withOperations: boolean;
  /** Approved and in use: what a work order may be made from (`get_usable_bom`, bom.py:1974). */
  readonly usable: boolean;
  readonly materials: readonly ExplodedMaterial[];
  readonly operations: readonly ExplodedOperation[];
}

const PLACES = 9;

/** `get_qty_before_process_loss` (planning_queries.py:36): the quantity to start so that `qty` is left after the loss. */
export function qtyBeforeProcessLoss(
  qty: number,
  lossPercentage: number,
  wholeNumber: boolean,
): number {
  if (!lossPercentage) return qty;
  const raw = qty / (1 - lossPercentage / 100);
  return wholeNumber ? Math.ceil(roundTo(raw, 3)) : raw;
}

export async function explodeBom(
  tx: DatabaseConnection,
  bomId: string,
  quantity: number,
): Promise<Explosion> {
  const bom = await tx.query
    .selectFrom('boms')
    .selectAll()
    .where('id', '=', bomId)
    .executeTakeFirst<Row>();
  if (!bom)
    throw new AccountingError(
      'ACCOUNTING_MFG_BOM_NOT_FOUND',
      'The BOM does not exist.',
      'bomId',
    );
  const bomQuantity = numberOf(bom.quantity) || 1;
  const scale = quantity / bomQuantity;
  const scaled = (value: unknown): number =>
    roundTo(numberOf(value) * scale, PLACES);
  const items = await tx.query
    .selectFrom('bomItems')
    .selectAll()
    .where('documentId', '=', bomId)
    .orderBy('sort')
    .execute<Row>();
  const withOperations = flag(bom.withOperations);
  const operations = withOperations
    ? await tx.query
        .selectFrom('bomOperations')
        .selectAll()
        .where('documentId', '=', bomId)
        .orderBy('sort')
        .execute<Row>()
    : [];
  return {
    bomId,
    itemId: String(bom.itemId),
    uomId: String(bom.uomId),
    bomQuantity,
    processLossPercentage: numberOf(bom.processLossPercentage),
    processLossQty: numberOf(bom.processLossQty),
    quantity,
    scale,
    withOperations,
    usable: bom.status === 'approved' && flag(bom.isActive),
    materials: items.map((row) => ({
      id: String(row.id),
      itemId: String(row.itemId),
      itemName: text(row.itemName) ?? String(row.itemId),
      qty: scaled(row.qty),
      uomId: String(row.uomId),
      conversionFactor: numberOf(row.conversionFactor) || 1,
      stockQty: scaled(row.stockQty),
      stockUomId: String(row.stockUomId),
      sourceWarehouseId: text(row.sourceWarehouseId),
      operationId: text(row.operationId),
      includeItemInManufacturing: flag(row.includeItemInManufacturing),
      rate: numberOf(row.rate),
    })),
    operations: operations.map((row) => ({
      id: String(row.id),
      sequence: numberOf(row.sequence),
      previousSteps: text(row.previousSteps),
      operationId: String(row.operationId),
      workstationId: String(row.workstationId),
      timeInMins: scaled(row.timeInMins),
      hourRate: numberOf(row.hourRate),
      operatingCost: scaled(row.operatingCost),
    })),
  };
}

/** The default BOM of an item: the approved, active one marked default (ERPNext `get_default_bom`), or none. */
export async function defaultBomOf(
  tx: DatabaseConnection,
  itemId: string,
): Promise<string | null> {
  const row = await tx.query
    .selectFrom('boms')
    .select(['id'])
    .where('itemId', '=', itemId)
    .where('status', '=', 'approved')
    .where('isActive', '=', true)
    .where('isDefault', '=', true)
    .executeTakeFirst<Row>();
  return row ? String(row.id) : null;
}

export { goodQtyOf };
