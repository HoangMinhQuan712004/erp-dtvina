import type { DatabaseConnection } from '@nocobase/db';

import { roundTo } from '../../../accounting/posting-math.js';
import type { Demand } from './share.js';
import { balanceOf, orderTag, type Balance } from './balance.js';
import { materialsOf, needOf, type MaterialNeed } from './next.js';

const EPSILON = 1e-6;

/** An order that waited for goods which have just come in, and where it stands with them. */
export interface Waiting {
  readonly type: 'workOrder' | 'salesOrder';
  readonly id: string | null;
  readonly number: string | null;
  /** Its material, or the goods it sells. */
  readonly what: 'materials' | 'goods';
  /** Of a work order: somebody confirmed it. */
  readonly confirmed: boolean;
  /** All it still misses, not of these goods alone; empty when it can go on. */
  readonly lacks: readonly {
    readonly itemName: string;
    readonly uom: string;
    readonly qty: number;
  }[];
}

/** The goods an order sells and still waits for. */
const goodsOf = (balance: Balance, orderId: string): MaterialNeed[] =>
  [...balance.shares].flatMap(([itemId, shares]) =>
    shares
      .filter(({ demand }) => demand.lineId && demand.id === orderId)
      .map((share) => needOf(balance, itemId, share)),
  );

/** Of these items, the open orders and unfinished work orders that need them, the first due first. */
export async function waitingFor(
  tx: DatabaseConnection,
  itemIds: readonly string[],
): Promise<Waiting[]> {
  if (!itemIds.length) return [];
  const balance = await balanceOf(tx);
  const found = new Map<string, Demand>();
  for (const itemId of new Set(itemIds))
    for (const { demand } of balance.shares.get(itemId) ?? []) {
      const key = demand.lineId ? `goods:${demand.id}` : demand.key;
      const held = found.get(key);
      if (!held || (demand.due ?? '9999') < (held.due ?? '9999'))
        found.set(key, demand);
    }
  return [...found.values()]
    .sort(
      (a, b) =>
        (a.due ?? '9999').localeCompare(b.due ?? '9999') ||
        (a.number ?? '').localeCompare(b.number ?? ''),
    )
    .map((demand): Waiting => {
      const needs = demand.lineId
        ? goodsOf(balance, demand.id)
        : materialsOf(
            balance,
            demand.type === 'salesOrder' ? orderTag(demand.id) : demand.key,
          );
      const lacks = new Map<string, Waiting['lacks'][number]>();
      for (const { itemId, itemName, uom, short, unserved } of needs) {
        // Goods kept for another order are not offered to this one (`stockOfLine`).
        const lack = demand.lineId ? unserved : short;
        if (lack > EPSILON)
          lacks.set(itemId, {
            itemName,
            uom,
            qty: roundTo(lack + (lacks.get(itemId)?.qty ?? 0), 6),
          });
      }
      return {
        type: demand.type,
        id: demand.id,
        number: demand.number,
        what: demand.lineId ? 'goods' : 'materials',
        confirmed:
          demand.type === 'salesOrder' ||
          (balance.work.get(demand.id)?.confirmed ?? true),
        lacks: [...lacks.values()],
      };
    });
}
