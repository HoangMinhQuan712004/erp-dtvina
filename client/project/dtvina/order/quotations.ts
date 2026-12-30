import type { LineDraft } from '../../../pages/catalogs/form-model.js';

/** What `GET /api/dtv/orders/quotations` answers (`server/project/dtvina/order/quotations.ts`). */
export interface OpenQuotation {
  readonly id: string;
  readonly number: string | null;
  readonly date: string | null;
  readonly validTill: string | null;
  readonly total?: number;
  /** Its lines with something no order has taken yet. */
  readonly left: readonly string[];
  readonly orders: readonly {
    readonly id: string | null;
    readonly number: string | null;
  }[];
}

export interface QuotationsShown {
  /** Something of it is left that this order does not hold. */
  readonly offered: readonly OpenQuotation[];
  /** Where the lines of this order came from. */
  readonly taken: readonly OpenQuotation[];
  /** All of it is on other orders. */
  readonly spent: readonly OpenQuotation[];
}

export function quotationsOf(
  all: readonly OpenQuotation[],
  rows: readonly LineDraft[],
): QuotationsShown {
  const held = new Set(rows.map((row) => row.values.quotationItem));
  const from = new Set(rows.map((row) => row.values.quotation));
  return {
    offered: all.filter((one) => one.left.some((line) => !held.has(line))),
    taken: all.filter((one) => from.has(one.id)),
    spent: all.filter((one) => !one.left.length && one.orders.length > 0),
  };
}
