import { matchesSearch } from '#lib/search-text';

import type { StockHolder } from '../../../../server/project/dtvina/stock/on-hand.js';

/** A row of `GET /api/dtv/stock/onHand` (`server/project/dtvina/stock/on-hand.ts`). */
export interface OnHand {
  readonly item: string;
  readonly name: string;
  readonly code: string | null;
  readonly group: string;
  readonly uom: string;
  readonly warehouse: string | null;
  readonly warehouseName: string | null;
  readonly qty: number;
  /** Of `qty`, what is kept for orders, and for which. */
  readonly held: number;
  readonly holders: readonly StockHolder[];
  readonly coming: number;
  readonly making: number;
  readonly min: number | null;
  readonly low: boolean;
  /** Only for who may see costs. */
  readonly value?: number;
}

export interface StockFilter {
  readonly q: string;
  readonly warehouse: string;
  readonly group: string;
  readonly low: boolean;
}

export const filtered = (
  rows: readonly OnHand[],
  { q, warehouse, group, low }: StockFilter,
): OnHand[] =>
  rows.filter(
    (row) =>
      (!warehouse ||
        row.warehouse === warehouse ||
        // Kept for an order and in no warehouse named: it may be this one's.
        (row.warehouse === null && row.held > 0)) &&
      (!group || row.group === group) &&
      (!low || row.low) &&
      (!q.trim() || matchesSearch(`${row.code ?? ''} ${row.name}`, q)),
  );

/** The choices of a filter, each once, in the order of their names. */
export const choicesOf = (
  rows: readonly OnHand[],
  value: (row: OnHand) => string | null,
  label: (row: OnHand) => string | null,
): { readonly value: string; readonly label: string }[] =>
  [
    ...new Map(
      rows.flatMap((row) => {
        const key = value(row);
        return key ? [[key, label(row) ?? key] as const] : [];
      }),
    ),
  ]
    .map(([key, name]) => ({ value: key, label: name }))
    .sort((a, b) => a.label.localeCompare(b.label, 'vi'));

/** The value of what is shown; nothing where the person may not see it. */
export const valueOf = (rows: readonly OnHand[]): number | undefined =>
  rows.some((row) => row.value !== undefined)
    ? rows.reduce((sum, row) => sum + (row.value ?? 0), 0)
    : undefined;
