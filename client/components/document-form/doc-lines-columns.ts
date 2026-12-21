import {
  clampWidth,
  resolveColumns,
  toSettings,
  type ResolvedColumns,
  type TableSettings,
} from '#components/data-table/column-settings';

import type { DocLineColumn } from './doc-lines.js';

/**
 * A line table's columns the person arranged (owner 2026-12-06, "kéo cột và cấu hình cột": ERPNext's grid saves a column's
 * width and which columns show, per person). They are kept where `DataTable` keeps its own (`/api/me/tableSettings/:tableId`),
 * in the same shape, so the two kinds of table behave and store alike.
 */

/** The narrowest a figure or text column is dragged; the item's name keeps room to read. */
export const MIN_LINE_COLUMN_PX = 64;
export const MIN_NAME_COLUMN_PX = 160;
export const MAX_LINE_COLUMN_PX = 600;
/** What an arrow key (and Shift arrow) moves a column's edge by. */
export const RESIZE_STEP_PX = 8;
export const RESIZE_BIG_STEP_PX = 32;

/** A column the line cannot do without: the item's or account's name, and any a table marks `required`. It never hides. */
export const isRequiredColumn = (column: DocLineColumn): boolean =>
  column.required === true || column.role === 'name';

export function clampLineWidth(column: DocLineColumn, px: number): number {
  const floor =
    column.role === 'name' ? MIN_NAME_COLUMN_PX : MIN_LINE_COLUMN_PX;
  return Math.min(MAX_LINE_COLUMN_PX, Math.max(floor, Math.round(px)));
}

/**
 * The id the settings are kept under: the table's own (`tableId`), else made from its column keys, so every table of
 * one kind (all sales invoices' item lines) shares one arrangement without each host naming it. At most 100 characters.
 */
export function lineTableId(
  columns: readonly DocLineColumn[],
  tableId?: string,
): string {
  const raw =
    tableId ?? `lines.${columns.map((column) => column.key).join('-')}`;
  return raw.replace(/[^A-Za-z0-9._-]/gu, '_').slice(0, 100);
}

export interface LineColumnView {
  /** The columns the table draws, in the person's order, a hidden one left out. */
  readonly shown: readonly DocLineColumn[];
  /** The columns left out: their cells stay reachable in the line's panel. */
  readonly hidden: readonly DocLineColumn[];
  /** The width in px a person gave a column. */
  readonly widths: Readonly<Record<string, number>>;
  readonly resolved: ResolvedColumns;
}

export function arrangeLineColumns(
  columns: readonly DocLineColumn[],
  saved: TableSettings | null | undefined,
): LineColumnView {
  const declared = columns.map((column) => column.key);
  const defaultHidden = columns.filter((column) => column.defaultHidden).map((column) => column.key);
  const resolved = resolveColumns(declared, saved, defaultHidden, defaultPinnedOf(columns));
  const byKey = new Map(columns.map((column) => [column.key, column]));
  const ordered = resolved.order.flatMap((key) => {
    const column = byKey.get(key);
    return column ? [column] : [];
  });
  // A required column is shown whatever was saved (a column marked required since the person hid it).
  const isHidden = (column: DocLineColumn): boolean =>
    resolved.hidden.has(column.key) && !isRequiredColumn(column);
  const widths: Record<string, number> = {};
  for (const column of ordered) {
    const saved = resolved.widths[column.key];
    if (saved !== undefined) widths[column.key] = clampLineWidth(column, saved);
  }
  return {
    shown: ordered.filter((column) => !isHidden(column)),
    hidden: ordered.filter(isHidden),
    widths,
    resolved,
  };
}

/** The settings to store for the arrangement `next` of `columns` (null: nothing differs from the code's own). */
export function lineSettingsOf(
  columns: readonly DocLineColumn[],
  next: ResolvedColumns,
): TableSettings | null {
  return toSettings(
    columns.map((column) => column.key),
    {
      order: next.order,
      widths: Object.fromEntries(
        Object.entries(next.widths).map(([key, width]) => [
          key,
          clampWidth(width),
        ]),
      ),
      hidden: next.hidden,
      pinned: next.pinned,
    },
    columns.filter((column) => column.defaultHidden).map((column) => column.key),
    defaultPinnedOf(columns),
  );
}

/** The columns pinned until a person arranges the table (a narrow drawer scrolls the figures under them; coordinator 2026-12-21). */
function defaultPinnedOf(columns: readonly DocLineColumn[]): string[] {
  return columns.filter((column) => column.defaultPinned).map((column) => column.key);
}
