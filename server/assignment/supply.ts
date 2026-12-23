/**
 * Whether the goods a work needs are on hand (assignment.md, "Đủ hàng"): the materials a work order still takes out, and
 * what of a sales order can be delivered today. Stock on hand only (`stock_bins`), read once for all the sources asked.
 * A work of one source does not hold stock back from another: two orders may both read as ready from the same goods.
 */
import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { flag, text } from '../accounting/records.js';
import { liesAt } from '../manufacturing/lies-at.js';

export const SUPPLIED_STEPS = ['workOrder.issue', 'salesOrder.deliver'] as const;

export type Supply =
  /** Materials still short of what is left to issue. */
  | { readonly kind: 'issue'; readonly short: number; readonly ready: boolean }
  /** What can be delivered of what is left, in the order's units. */
  | {
      readonly kind: 'deliver';
      readonly can: number;
      readonly left: number;
      readonly ready: boolean;
    };

type Row = Record<string, unknown>;

interface Need {
  readonly source: string;
  readonly item: string;
  readonly warehouse: string | null;
  /** In the stock unit. */
  readonly qty: number;
  /** Stock units in one unit of the line. */
  readonly factor: number;
}

const key = (item: string, warehouse: string) => `${item}\u0000${warehouse}`;

async function issueNeeds(
  tx: DatabaseConnection,
  ids: readonly string[],
): Promise<Need[]> {
  const knex = await tx.client<Knex>();
  const rows = await knex('work_order_items as line')
    .join('work_orders as head', 'head.id', 'line.document_id')
    .whereIn('line.document_id', ids)
    .orderBy('line.sort')
    .select<Row[]>(
      'line.document_id as source',
      'line.item_id as item',
      'line.required_stock_qty as required',
      'line.transferred_qty as done',
      'line.include_item_in_manufacturing as included',
      'line.source_warehouse_id as own',
      'head.source_warehouse_id as order_store',
      'head.wip_warehouse_id as workshop',
    );
  const open = rows.filter(
    (row) =>
      (row.included === null || flag(row.included)) &&
      numberOf(row.required) - numberOf(row.done) > 1e-6,
  );
  const lost = open.filter((row) => !text(row.own) && !text(row.order_store));
  // One look for all of them; the workshop is left out per row below.
  const lies = await liesAt(
    tx,
    [...new Set(lost.flatMap((row) => text(row.item) ?? []))],
  );
  return open.map((row) => {
    const item = String(row.item);
    const found = lies.get(item);
    return {
      source: String(row.source),
      item,
      warehouse:
        text(row.own) ??
        text(row.order_store) ??
        (found && found !== text(row.workshop) ? found : null),
      qty: roundTo(numberOf(row.required) - numberOf(row.done), 6),
      factor: 1,
    };
  });
}

async function deliveryNeeds(
  tx: DatabaseConnection,
  ids: readonly string[],
): Promise<Need[]> {
  const knex = await tx.client<Knex>();
  const rows = await knex('sales_order_items as line')
    .join('sales_orders as head', 'head.id', 'line.document_id')
    .leftJoin('items as item', 'item.id', 'line.item_code')
    .whereIn('line.document_id', ids)
    .orderBy('line.sort')
    .select<Row[]>(
      'line.document_id as source',
      'line.item_code as item',
      'line.qty as qty',
      'line.delivered_qty as done',
      'line.conversion_factor as factor',
      'line.warehouse as own',
      'head.set_warehouse as order_store',
      'item.is_stock_item as kept',
    );
  return rows
    .filter((row) => numberOf(row.qty) - numberOf(row.done) > 1e-6)
    .map((row) => {
      const factor = numberOf(row.factor) || 1;
      return {
        source: String(row.source),
        item: String(row.item),
        // A service is always there to deliver.
        warehouse:
          row.kept !== null && !flag(row.kept)
            ? null
            : (text(row.own) ?? text(row.order_store) ?? ''),
        qty: roundTo((numberOf(row.qty) - numberOf(row.done)) * factor, 6),
        factor,
      };
    });
}

/** The stock of the pairs the needs name; `less` is taken back off first (what one paper has just brought in). */
async function onHand(
  tx: DatabaseConnection,
  needs: readonly Need[],
  less: ReadonlyMap<string, number>,
): Promise<Map<string, number>> {
  const items = [...new Set(needs.map((need) => need.item))];
  if (!items.length) return new Map();
  const knex = await tx.client<Knex>();
  const rows = await knex('stock_bins')
    .whereIn('item_code', items)
    .select<Row[]>('item_code', 'warehouse', 'actual_qty');
  return new Map(
    rows.map((row) => {
      const at = key(String(row.item_code), String(row.warehouse));
      return [at, numberOf(row.actual_qty) - (less.get(at) ?? 0)];
    }),
  );
}

function judge(
  kind: 'issue' | 'deliver',
  needs: readonly Need[],
  stock: ReadonlyMap<string, number>,
): Supply {
  // Two rows of the same goods in the same store share what is there.
  const left = new Map(stock);
  let short = 0;
  let can = 0;
  let wanted = 0;
  for (const need of needs) {
    let there = need.qty;
    if (need.warehouse !== null || kind === 'issue') {
      const at = key(need.item, need.warehouse ?? '');
      there = Math.max(0, Math.min(need.qty, left.get(at) ?? 0));
      left.set(at, (left.get(at) ?? 0) - there);
    }
    if (need.qty - there > 1e-6) short += 1;
    can += there / need.factor;
    wanted += need.qty / need.factor;
  }
  return kind === 'issue'
    ? { kind, short, ready: short === 0 }
    : {
        kind,
        can: roundTo(can, 6),
        left: roundTo(wanted, 6),
        ready: can > 1e-6,
      };
}

/** By source id; a source with nothing left to take has no entry. */
export async function supplyOf(
  tx: DatabaseConnection,
  step: (typeof SUPPLIED_STEPS)[number],
  ids: readonly string[],
  less: ReadonlyMap<string, number> = new Map(),
): Promise<Map<string, Supply>> {
  if (!ids.length) return new Map();
  const kind = step === 'workOrder.issue' ? 'issue' : 'deliver';
  const needs = await (kind === 'issue' ? issueNeeds : deliveryNeeds)(tx, ids);
  const stock = await onHand(tx, needs, less);
  const bySource = new Map<string, Need[]>();
  for (const need of needs)
    bySource.set(need.source, [...(bySource.get(need.source) ?? []), need]);
  return new Map(
    [...bySource].map(([source, own]) => [source, judge(kind, own, stock)]),
  );
}

/** What a paper has just put into stock, by item and warehouse. */
export async function broughtIn(
  tx: DatabaseConnection,
  voucherId: string,
): Promise<Map<string, number>> {
  const knex = await tx.client<Knex>();
  const rows = await knex('stock_ledger_entries')
    .where('voucher_no', voucherId)
    .where('is_cancelled', false)
    .select<Row[]>('item_code', 'warehouse', 'actual_qty');
  const sum = new Map<string, number>();
  for (const row of rows) {
    const at = key(String(row.item_code), String(row.warehouse));
    sum.set(at, (sum.get(at) ?? 0) + numberOf(row.actual_qty));
  }
  // Only what grew counts: a transfer takes from one store and gives to another.
  return new Map([...sum].filter(([, qty]) => qty > 0));
}
