/** The table as it stands on screen, for the Excel file and for paper: same columns, same groups, same total. */
import { cellText, isFigure } from './words.js';
import type { Column, Formats, Line, Value } from './model.js';
import type { TFunction } from './specs.js';
import type { View } from './view.js';

export interface Printed {
  readonly columns: readonly Column[];
  readonly rows: readonly { level: 'row' | 'group' | 'total'; line: Line; label?: string }[];
}

/** The columns a person sees, in their order, and the rows under the groups left open. */
export function printed(
  view: View,
  columns: readonly Column[],
  visible: readonly string[],
  collapsed: ReadonlySet<string>,
  totalLabel: string,
): Printed {
  const byId = new Map(columns.map((column) => [column.id, column]));
  const shown = (visible.length ? visible : columns.map((column) => column.id)).flatMap((id) => {
    const column = byId.get(id);
    return column && column.kind !== 'action' ? [column] : [];
  });
  const rows: Printed['rows'][number][] = [];
  if (view.groups.length)
    for (const group of view.groups) {
      rows.push({ level: 'group', line: group.line, label: group.title });
      if (!collapsed.has(group.key)) for (const line of group.rows) rows.push({ level: 'row', line });
    }
  else for (const line of view.rows) rows.push({ level: 'row', line });
  if (view.rows.length) rows.push({ level: 'total', line: view.total, label: totalLabel });
  return { columns: shown, rows };
}

/** A group or total line shows only the columns that add up; its name stands in the first one. */
export const lineText = (row: Printed['rows'][number], column: Column, at: number, t: TFunction, fmt: Formats): string => {
  if (row.level !== 'row' && at === 0) return row.label ?? '';
  if (row.level !== 'row' && !column.total) return '';
  return cellText(column, row.line, t, fmt);
};

export function excelBody(sheet: Printed, title: string, subtitle: string, t: TFunction, fmt: Formats) {
  return {
    title,
    subtitle,
    columns: sheet.columns.map((column) => ({
      title: t(column.title),
      group: column.group ?? '',
      format:
        column.kind === 'percent' || column.kind === 'change'
          ? ('percent' as const)
          : column.kind === 'money' || column.kind === 'number'
            ? ('number' as const)
            : ('text' as const),
      width: column.kind === 'name' ? 42 : column.kind === 'text' ? 28 : 16,
    })),
    rows: sheet.rows.map((row) => ({
      level: row.level,
      cells: sheet.columns.map((column, at): Value => {
        const text = lineText(row, column, at, t, fmt);
        if (!text) return null;
        const value = row.line.v[column.id];
        // Figures go in as figures; words (new, unchanged, days late, already asked for) as the screen says them.
        const numeric = isFigure(column) && typeof value === 'number' && column.text?.(row.line) === undefined;
        if (!numeric || (at === 0 && row.level !== 'row')) return text;
        if (column.kind === 'change' && (value === Number.MAX_SAFE_INTEGER || value === -1 || value === 0)) return text;
        return value;
      }),
    })),
  };
}
