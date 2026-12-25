/**
 * What counts as coming in or going out. A voucher that moves an item from one place to another writes a row out and a row in:
 * seen over both places it brings nothing and takes nothing, only the value it changes on the way (a transfer's added cost).
 * So the rows of such a voucher are netted before they are counted, inside whatever the reader is looking at (one warehouse
 * keeps both sides of a transfer apart, all warehouses do not). A row with no quantity (a revaluation) counts by
 * the sign of its value: money up is "in", money down is "out".
 */
import type { Knex } from 'knex';

import { numberOf, roundTo } from '../accounting/posting-math.js';

export interface VoucherMove {
  readonly item: string;
  readonly warehouse: string;
  readonly voucherType: string;
  readonly voucherNo: string;
  readonly qty: number;
  readonly value: number;
}

export interface NetMove {
  readonly item: string;
  readonly voucherType: string;
  readonly voucherNo: string;
  /** The warehouse of the side that is left, when only one warehouse is. */
  readonly warehouse: string;
  readonly qty: number;
  readonly value: number;
  readonly incoming: boolean;
}

/**
 * One row per (item, warehouse, voucher, direction) of a ledger query already narrowed to what the reader looks at. A stock
 * count writes "everything out, the counted quantity in" in one warehouse: both sides stay, as in the ledger.
 */
export async function voucherMoves(knex: Knex, base: Knex.QueryBuilder): Promise<VoucherMove[]> {
  const direction = knex.raw(
    'case when actual_qty > 0 then 1 when actual_qty < 0 then -1 when stock_value_difference < 0 then -1 else 1 end',
  );
  const found: Record<string, unknown>[] = await base
    .groupBy('item_code', 'warehouse', 'voucher_type', 'voucher_no')
    .groupByRaw(direction.toQuery())
    .select('item_code', 'warehouse', 'voucher_type', 'voucher_no')
    .select(knex.raw('sum(actual_qty) as qty'), knex.raw('sum(stock_value_difference) as value'));
  return found.map((row) => ({
    item: String(row.item_code),
    warehouse: String(row.warehouse),
    voucherType: String(row.voucher_type),
    voucherNo: String(row.voucher_no),
    qty: numberOf(row.qty),
    value: numberOf(row.value),
  }));
}

/**
 * Nets a voucher that moves an item between places. `keep` says which warehouses may net with each other (the same key); all
 * together when not given. A voucher that stays in one place keeps its two sides, unless `always` is set.
 */
export function netMoves(
  moves: readonly VoucherMove[],
  keep: (move: VoucherMove) => string = () => '',
  always = false,
): NetMove[] {
  const groups = new Map<string, VoucherMove[]>();
  for (const move of moves) {
    const key = `${move.item}|${move.voucherType}|${move.voucherNo}|${keep(move)}`;
    const found = groups.get(key);
    if (found) found.push(move);
    else groups.set(key, [move]);
  }
  const net = [...groups.values()].flatMap((group) => {
    if (!always && new Set(group.map((move) => move.warehouse)).size < 2) return group;
    // The warehouse that received keeps the name of a netted voucher.
    const receiving = group.find((move) => move.qty > 0) ?? group[0];
    return [
      {
        ...receiving,
        qty: group.reduce((sum, move) => sum + move.qty, 0),
        value: group.reduce((sum, move) => sum + move.value, 0),
      },
    ];
  });
  return net.flatMap((move) => {
    const qty = roundTo(move.qty, 6);
    const value = roundTo(move.value, 2);
    if (!qty && !value) return [];
    return [{ ...move, qty, value, incoming: qty > 0 || (qty === 0 && value > 0) }];
  });
}
