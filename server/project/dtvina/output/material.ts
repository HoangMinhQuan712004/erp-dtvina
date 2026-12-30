import type { DatabaseConnection } from '@nocobase/db';

import { flag } from '../../../accounting/records.js';
import { wholeUnitsOf } from '../../../catalogs/uom.js';
import {
  numberOf,
  roundTo,
  text,
  transferredFor,
  type Order,
  type Row,
} from '../../../manufacturing/material-common.js';

/**
 * Nothing is made of material that never left the warehouse. The core finds that out only when the finished goods come in, after
 * everybody has written their work; here the output and the page of the order ask first.
 */
const materialsOf = (order: Order): Row[] =>
  order.items.filter(
    (row) =>
      row.includeItemInManufacturing !== false &&
      numberOf(row.requiredStockQty) > 0,
  );

/** Whether material has to be issued to the order at all before it is used. */
export const takesMaterial = (order: Order): boolean =>
  !flag(order.head.skipTransfer) && materialsOf(order).length > 0;

export const nothingIssued = (order: Order): boolean =>
  takesMaterial(order) &&
  materialsOf(order).every((row) => numberOf(row.transferredQty) <= 0);

/** How many pieces the material issued so far is enough for, by its scarcest; all of them for an order that takes none. */
export async function enoughFor(
  tx: DatabaseConnection,
  order: Order,
): Promise<number> {
  const qty = numberOf(order.head.qty);
  if (!takesMaterial(order)) return qty;
  const { transferred } = transferredFor(order);
  const uomId = text(order.head.uomId);
  const whole = uomId ? (await wholeUnitsOf(tx, [uomId])).has(uomId) : false;
  // Two thirds of a piece cannot be made; 59.9999 is 60 cut by the arithmetic.
  return Math.min(
    whole ? Math.floor(roundTo(transferred, 3)) : roundTo(transferred, 6),
    qty,
  );
}

export interface Lacking {
  readonly itemId: string;
  readonly need: number;
  readonly inShop: number;
  readonly missing: number;
}

/** The pieces every operation has made and nobody has taken in yet, and what of their material is not in the workshop. */
export function receivable(order: Order): {
  readonly qty: number;
  readonly lacking: readonly Lacking[];
} {
  const whole = numberOf(order.head.qty);
  const had = numberOf(order.head.producedQty);
  const made = order.operations.length
    ? Math.min(...order.operations.map((row) => numberOf(row.completedQty)))
    : whole;
  const qty = roundTo(Math.max(Math.min(made, whole) - had, 0), 6);
  if (qty <= 0 || whole <= 0 || !takesMaterial(order))
    return { qty, lacking: [] };
  return {
    qty,
    lacking: materialsOf(order).flatMap((row): Lacking[] => {
      const need = roundTo(
        Math.max(
          (numberOf(row.requiredStockQty) * (had + qty)) / whole -
            numberOf(row.consumedQty),
          0,
        ),
        6,
      );
      const inShop = roundTo(
        Math.max(
          numberOf(row.transferredQty) -
            numberOf(row.returnedQty) -
            numberOf(row.consumedQty),
          0,
        ),
        6,
      );
      const missing = roundTo(need - inShop, 6);
      return missing > 0
        ? [{ itemId: String(row.itemId), need, inShop, missing }]
        : [];
    }),
  };
}
