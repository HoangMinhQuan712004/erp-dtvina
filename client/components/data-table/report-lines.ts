import type { ReactNode } from 'react';

/**
 * A line of a report table that is not a record (docs/design/table.md, "Dòng cố định, dòng tổng và dòng nhóm"): the
 * opening balance above the rows, the totals under them, a group's heading with its own subtotal. Lines are drawn with
 * the table's columns (widths, order, hidden columns, column lines) but they are never sorted, never selected, never
 * clicked as a record, and they stay where the host puts them while the records are sorted.
 */
export interface DataTableLine {
  readonly key: string;
  /**
   * `plain` an opening or closing balance, `group` a group's heading, `total` a subtotal under rows, `grand` the whole
   * table's total. Only the look differs.
   */
  readonly tone?: 'plain' | 'group' | 'total' | 'grand';
  /**
   * The line's name, drawn in the first visible data column and spanning every column before the first one that has
   * a cell of its own, so "Cộng phát sinh" is not cut to the width of the date column.
   */
  readonly label?: ReactNode;
  /** The line's amounts by column id. A column with no entry is empty; an entry for a hidden column is not drawn. */
  readonly cells?: Readonly<Record<string, ReactNode>>;
  /** Makes the whole line a button-like row (a group heading that folds); keep a real control in `label` for the keyboard. */
  readonly onClick?: () => void;
  /** What a phone card shows for this line instead of the generic one (the label, then each cell under its column's name). */
  readonly card?: ReactNode;
  /** `data-*` attributes (without the prefix), for tests and for styling hooks. */
  readonly data?: Readonly<Record<string, string | undefined>>;
}

/**
 * Rows grouped under heading and total lines. The groups keep the order in which their first record stands in the
 * table's `data`; the records of a group are sorted by the table's sort like any others, so a heading and its subtotal
 * stay around their own rows.
 */
export interface DataTableGroups<TData> {
  /** The key of the group a record belongs to; an empty key is no group (no heading, no subtotal). */
  readonly by: (original: TData) => string;
  /** The lines above a group's rows (its heading, its opening balance); they stay when the group is folded. */
  readonly head?: (
    key: string,
    rows: readonly TData[],
  ) => readonly DataTableLine[];
  /** The lines under a group's rows (subtotal, closing); the host leaves them out for a folded group. */
  readonly foot?: (
    key: string,
    rows: readonly TData[],
  ) => readonly DataTableLine[];
  /** Groups whose rows are not drawn. */
  readonly collapsed?: ReadonlySet<string>;
}

/**
 * How many of the leading data columns a line's label covers: up to the first column that has a cell of its own, at
 * least one, and all of them when no column has one.
 */
export function labelSpan(
  dataColumnIds: readonly string[],
  cells: DataTableLine['cells'],
): number {
  const first = dataColumnIds.findIndex((id) => cells?.[id] !== undefined);
  return first < 0 ? dataColumnIds.length : Math.max(first, 1);
}

/** Orders items by the first place their group key stands in `order`, rows of one group staying in the given order. */
export function partitionByGroup<T>(
  items: readonly T[],
  keyOf: (item: T) => string,
  rank: (item: T) => number,
): { readonly key: string; readonly items: readonly T[] }[] {
  const first = new Map<string, number>();
  const by = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    first.set(key, Math.min(first.get(key) ?? Infinity, rank(item)));
    const own = by.get(key);
    if (own) own.push(item);
    else by.set(key, [item]);
  }
  return [...by.entries()]
    .sort((a, b) => (first.get(a[0]) ?? 0) - (first.get(b[0]) ?? 0))
    .map(([key, own]) => ({ key, items: own }));
}
