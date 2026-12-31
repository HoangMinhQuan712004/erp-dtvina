import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { itemInfo, namesById, num, round } from '../../../reports/common.js';
import type { Reach } from '../../../stock/reports-shared.js';
import { isSupply, usableParts } from '../../../stock/usable.js';

type Row = Record<string, unknown>;

/** One item in one warehouse, in its stock unit. */
export interface OnHandRow {
  readonly item: string;
  readonly name: string;
  readonly code: string | null;
  readonly group: string;
  readonly uom: string;
  /** Null: owed by an order that names no warehouse. */
  readonly warehouse: string | null;
  readonly warehouseName: string | null;
  readonly qty: number;
  /** Still to be delivered to customers and still to be taken by work orders. */
  readonly held: number;
  readonly coming: number;
  readonly making: number;
  /** The least there should be, said on the item; null when nobody said. */
  readonly min: number | null;
  /** At its least or under it, as the report "Hàng sắp hết" counts. */
  readonly low: boolean;
  readonly value?: number;
}

/**
 * Tồn kho as it stands now. The figures of orders are those of the core's one place (`server/stock/usable.ts`), so this page, the
 * page of an item and an order never disagree. An item with nothing in it, nothing owed, nothing coming and no least is left out.
 */
export async function onHandList(
  connection: DatabaseConnection,
  reach: Reach,
  money: boolean,
): Promise<OnHandRow[]> {
  const knex = await connection.client<Knex>();
  const kept = (alias: Knex): Knex.QueryBuilder =>
    alias('items').where('is_stock_item', true).select('id');
  const [parts, bins, least] = await Promise.all([
    usableParts(connection, kept),
    knex('stock_bins')
      .whereIn('item_code', kept(knex))
      .select('item_code', 'warehouse', 'stock_value') as Promise<Row[]>,
    knex('item_reorders')
      .whereIn('document_id', kept(knex))
      .where('reorder_level', '>', 0)
      .select('document_id', 'warehouse', 'reorder_level') as Promise<Row[]>,
  ]);
  interface Sum {
    readonly item: string;
    readonly warehouse: string | null;
    qty: number;
    held: number;
    coming: number;
    making: number;
    min: number | null;
    value: number;
  }
  const sums = new Map<string, Sum>();
  const at = (item: string, place: unknown): Sum | undefined => {
    const warehouse = place ? String(place) : null;
    if (reach.items && !reach.items.has(item)) return undefined;
    if (reach.warehouses && !(warehouse && reach.warehouses.has(warehouse)))
      return undefined;
    const key = `${item}|${warehouse ?? ''}`;
    let sum = sums.get(key);
    if (!sum) {
      sum = {
        item,
        warehouse,
        qty: 0,
        held: 0,
        coming: 0,
        making: 0,
        min: null,
        value: 0,
      };
      sums.set(key, sum);
    }
    return sum;
  };
  for (const part of parts) {
    if (part.kind === 'requested') continue;
    const sum = at(part.item, part.warehouse);
    if (!sum) continue;
    if (part.kind === 'onHand') sum.qty += part.qty;
    else if (part.kind === 'making') sum.making += part.qty;
    else if (isSupply(part.kind)) sum.coming += part.qty;
    else sum.held += part.qty;
  }
  for (const bin of bins) {
    const value = num(bin.stock_value);
    if (!value) continue;
    const sum = at(String(bin.item_code), bin.warehouse);
    if (sum) sum.value += value;
  }
  for (const row of least) {
    const sum = at(String(row.document_id), row.warehouse);
    if (sum) sum.min = Math.max(sum.min ?? 0, num(row.reorder_level));
  }
  const found = [...sums.values()];
  const [items, names] = await Promise.all([
    itemInfo(knex, [...new Set(found.map(({ item }) => item))]),
    namesById(
      knex,
      'warehouses',
      found.map(({ warehouse }) => warehouse),
    ),
  ]);
  return found
    .map(({ value, ...sum }): OnHandRow => {
      const item = items.get(sum.item);
      const qty = round(sum.qty);
      return {
        ...sum,
        qty,
        held: round(sum.held),
        coming: round(sum.coming),
        making: round(sum.making),
        name: item?.name ?? '',
        code: item?.code ?? null,
        group: item?.group ?? '',
        uom: item?.uom ?? '',
        warehouseName: names.get(sum.warehouse ?? '') ?? null,
        low: sum.min !== null && qty <= sum.min,
        ...(money ? { value: round(value, 2) } : {}),
      };
    })
    .sort(
      (a, b) =>
        a.name.localeCompare(b.name, 'vi') ||
        (a.warehouseName ?? '').localeCompare(b.warehouseName ?? '', 'vi'),
    );
}
