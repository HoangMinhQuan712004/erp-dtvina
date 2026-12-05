import type { ColumnDef } from '@tanstack/react-table';
import { useCallback, useMemo, type ReactElement, type ReactNode } from 'react';

import { DataTable, type DataTableLine } from '#components/data-table';

import type { LineDraft } from './form-model.js';
import type { LineCell } from './lines-editor.js';
import { readingColumnId } from './lines-reading-id.js';

const REM = 16;

/** One row of the reading table: the line and the place it stands in the saved order. */
export interface ReadingRow {
  readonly line: LineDraft;
  readonly index: number;
}

export interface LinesReadingTableProps {
  /** A stable code of the table, so each person's column settings are saved under it (`accounting.salesInvoice.view.items`). */
  readonly tableId: string;
  readonly rows: readonly ReadingRow[];
  readonly cells: readonly LineCell[];
  readonly headingOf: (cell: LineCell) => string;
  readonly isNumber: (cell: LineCell) => boolean;
  /** What the cell of a line draws; the value a sort by this column reads is `sortValue`. */
  readonly render: (row: ReadingRow, cell: LineCell) => ReactNode;
  readonly sortValue: (row: ReadingRow, cell: LineCell) => string | number;
  /** The foot row: the word of the first column and a text under each column that has a figure. */
  readonly total?: {
    readonly label: ReactNode;
    readonly figures: Readonly<Record<string, string>>;
  };
  /** A click on a line, to read the rest of its cells; none means a line is not clickable. */
  readonly onOpen?: (row: ReadingRow) => void;
  /** Which rows `onOpen` applies to (a line with nothing more to show is not clickable); left out, every row. */
  readonly canOpen?: (row: ReadingRow) => boolean;
  /** The line whose details are open: it is framed (`data-selected`, drawn by `styles.css`). */
  readonly selectedKey?: string;
  readonly rowSlot: string;
  /** Rows a page holds; the pager shows only when there are more rows than this. Left out, every row is drawn. */
  readonly pageSize?: number;
}

/**
 * The read-only line table of a record's view (a drawer, a page): the shared `DataTable`, so every column sorts by its
 * heading (on the screen only, the saved order is never touched), widens by its edge, and is shown, hidden and moved from
 * the gear, saved per person under `tableId`. A column leaves by its `drop` when the place is too narrow (docs/design/
 * table.md, "Cột ưu tiên"); the figures of the lines are the foot row.
 */
export function LinesReadingTable({
  tableId,
  rows,
  cells,
  headingOf,
  isNumber,
  render,
  sortValue,
  total,
  onOpen,
  canOpen,
  selectedKey,
  rowSlot,
  pageSize,
}: LinesReadingTableProps): ReactElement {
  const columns = useMemo<ColumnDef<ReadingRow>[]>(
    () =>
      cells.map((cell, position) => {
        const number = isNumber(cell);
        const need = (cell.need ?? 8) * REM;
        const flexible = cell.width?.startsWith('minmax') ?? false;
        const heading = headingOf(cell);
        return {
          id: readingColumnId(cell),
          accessorFn: (row) => sortValue(row, cell),
          header: heading,
          meta: {
            label: heading,
            align: number ? 'end' : 'start',
            // The first column is the line's name; the other columns are cells, not names.
            plain: position > 0,
            // A cell that has a `drop` leaves by it while the place is narrow; the lowest stays longest.
            autoHide: cell.drop,
            fitWidth: Math.round(need + 24),
            // A flexible column carries the long text: it squeezes before any column is left out.
            ...(flexible
              ? { wrap: true, minWidth: Math.max(96, Math.round(need)) }
              : {}),
          },
          cell: ({ row }) => render(row.original, cell),
        };
      }),
    [cells, headingOf, isNumber, render, sortValue],
  );
  const rowData = useCallback(
    (row: ReadingRow) => ({
      'line-slot': rowSlot,
      'line-key': row.line.key,
      selected: row.line.key === selectedKey ? 'true' : undefined,
    }),
    [rowSlot, selectedKey],
  );
  const bottom = useMemo<DataTableLine[]>(
    () =>
      total
        ? [
            {
              key: 'total',
              tone: 'grand',
              label: total.label,
              cells: total.figures,
              data: { line: 'total' },
            },
          ]
        : [],
    [total],
  );
  return (
    <div data-slot='lines-reading' data-row-slot={rowSlot} className='min-w-0'>
      <DataTable
        tableId={tableId}
        columns={columns}
        data={rows}
        pagination={pageSize !== undefined && rows.length > pageSize}
        {...(pageSize !== undefined ? { pageSize, pageSizeOptions: [pageSize] } : {})}
        getRowId={(row) => row.line.key}
        getColumnLabel={(column) => column.columnDef.meta?.label ?? column.id}
        actionsColumnId={null}
        bottomLines={bottom}
        rowClickable={onOpen ? (row) => canOpen?.(row.original) ?? true : () => false}
        rowKeyboard
        rowData={rowData}
        onRowClick={onOpen ? (row) => onOpen(row.original) : undefined}
      />
    </div>
  );
}
