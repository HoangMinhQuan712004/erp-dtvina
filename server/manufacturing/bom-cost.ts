import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { numberOf, precisionOf, roundTo } from '../accounting/posting-math.js';

/**
 * The cost of a BOM, as ERPNext `bom/services/costing.py` works it out (develop 2026-12-18), for one level and no secondary items:
 * - a line's rate is the average valuation of the item per stock unit times the line's conversion factor (`get_bom_item_rate`,
 *   `get_valuation_rate`, bom.py:1487-1560), and its amount `flt(rate, precision) * flt(qty)` (`_set_item_amounts`, costing.py:259);
 * - an operation costs `hour_rate * time_in_mins / 60` (`_set_row_operating_costs`, costing.py:206);
 * - `total_cost = operating_cost + raw_material_cost` (`calculate_cost`, costing.py:161); the cost of one finished unit is
 *   `total_cost / get_good_qty` (`update_parent_cost`, costing.py:93; `get_good_qty`, costing.py:358).
 * Pure functions first, then the one reader of the rates. Money is rounded to the places of the company currency where ERPNext rounds.
 */

/** `bom.py` `set_process_loss_qty` (1378): `flt(quantity * process_loss_percentage / 100, precision)`, a quantity having three places. */
export const processLossQtyOf = (
  quantity: number,
  percentage: number,
): number => roundTo((quantity * percentage) / 100, 3);

/** `costing.py` `get_good_qty` (358): the quantity less the process loss, or the quantity (at least 1) when nothing would be left. */
export function goodQtyOf(quantity: number, processLossQty: number): number {
  const good = quantity - processLossQty;
  return good > 0 ? good : quantity || 1;
}

/** `costing.py` `_set_row_operating_costs` (206): the cost of an operation for the quantity of the BOM. */
export const operatingCostOf = (hourRate: number, timeInMins: number): number =>
  (hourRate * timeInMins) / 60;

export interface CostLineInput {
  readonly qty: number;
  /** Per unit of the line, in the unit of the line (average valuation × conversion factor). */
  readonly rate: number;
}

export interface CostOperationInput {
  readonly hourRate: number;
  readonly timeInMins: number;
}

export interface BomCost {
  readonly items: readonly { readonly rate: number; readonly amount: number }[];
  readonly operations: readonly { readonly operatingCost: number }[];
  readonly rawMaterialCost: number;
  readonly operatingCost: number;
  readonly totalCost: number;
}

/**
 * The totals of a BOM. `places` is the precision of the company currency. The operations count only when the BOM has them
 * (`calculate_op_cost`, costing.py:174: `if self.doc.get("with_operations")`).
 */
export function costOf(input: {
  readonly items: readonly CostLineInput[];
  readonly operations: readonly CostOperationInput[];
  readonly withOperations: boolean;
  readonly places: number;
}): BomCost {
  const items = input.items.map((line) => {
    const rate = roundTo(line.rate, input.places);
    return {
      rate: line.rate,
      amount: roundTo(rate * line.qty, input.places),
    };
  });
  const operations = input.withOperations
    ? input.operations.map((row) => ({
        operatingCost: operatingCostOf(row.hourRate, row.timeInMins),
      }))
    : [];
  const rawMaterialCost = items.reduce((sum, line) => sum + line.amount, 0);
  const operatingCost = operations.reduce(
    (sum, row) => sum + row.operatingCost,
    0,
  );
  return {
    items,
    operations,
    rawMaterialCost,
    operatingCost,
    totalCost: operatingCost + rawMaterialCost,
  };
}

/** What one finished unit costs: the total over the good quantity (`update_parent_cost`). */
export const unitCostOf = (
  totalCost: number,
  quantity: number,
  processLossQty: number,
): number => totalCost / goodQtyOf(quantity, processLossQty);

export interface RateRequest {
  readonly itemId: string;
  /** Scopes the average to one warehouse (`source_warehouse`); empty takes every warehouse. */
  readonly sourceWarehouseId: string | null;
}

interface BinRow {
  item_code: string;
  warehouse: string;
  actual_qty: unknown;
  stock_value: unknown;
}
interface LedgerRow {
  item_code: string;
  valuation_rate: unknown;
}
interface ItemRow {
  id: string;
  valuation_rate: unknown;
}

/**
 * `get_valuation_rate` (bom.py:1537): 1. the average valuation of the item in the warehouse of the line, else in every warehouse
 * (`stockValue / actualQty` over the bins); 2. when that gives nothing above zero, the valuation rate of its latest ledger row;
 * 3. the valuation rate on the item. Per stock unit. A fixed number of statements: one per kind, however many lines.
 */
export async function valuationRates(
  tx: DatabaseConnection,
  requests: readonly RateRequest[],
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const key = (request: RateRequest): string =>
    `${request.itemId}|${request.sourceWarehouseId ?? ''}`;
  if (!requests.length) return out;
  const knex = await tx.client<Knex>();
  const ids = [...new Set(requests.map((request) => request.itemId))];

  const bins = await knex('stock_bins')
    .whereIn('item_code', ids)
    .select<BinRow[]>('item_code', 'warehouse', 'actual_qty', 'stock_value');
  const last = new Map<string, number>();
  const latest = await knex('stock_ledger_entries')
    .whereIn('item_code', ids)
    .where('is_cancelled', false)
    .where('valuation_rate', '>', 0)
    .orderBy([
      { column: 'posting_datetime', order: 'desc' },
      { column: 'created_at', order: 'desc' },
    ])
    .select<LedgerRow[]>('item_code', 'valuation_rate');
  for (const row of latest)
    if (!last.has(String(row.item_code)))
      last.set(String(row.item_code), numberOf(row.valuation_rate));
  const base = new Map<string, number>();
  for (const row of await knex('items')
    .whereIn('id', ids)
    .select<ItemRow[]>('id', 'valuation_rate'))
    base.set(String(row.id), numberOf(row.valuation_rate));

  for (const request of requests) {
    const name = key(request);
    if (out.has(name)) continue;
    const mine = bins.filter(
      (bin) =>
        String(bin.item_code) === request.itemId &&
        (!request.sourceWarehouseId ||
          String(bin.warehouse) === request.sourceWarehouseId),
    );
    const quantity = mine.reduce(
      (sum, bin) => sum + numberOf(bin.actual_qty),
      0,
    );
    const value = mine.reduce((sum, bin) => sum + numberOf(bin.stock_value), 0);
    let rate = quantity ? value / quantity : 0;
    if (!(rate > 0)) rate = last.get(request.itemId) ?? 0;
    if (!rate) rate = base.get(request.itemId) ?? 0;
    out.set(name, rate);
  }
  return out;
}

export const rateKey = (
  itemId: string,
  sourceWarehouseId: string | null,
): string => `${itemId}|${sourceWarehouseId ?? ''}`;

/** The places of the company currency, for the roundings above. */
export const placesOf = (currency: string | null | undefined): number =>
  precisionOf(currency);
