import type {
  ColumnDef,
  OnChangeFn,
  PaginationState,
  Row,
} from '@tanstack/react-table';
import { useReportsBase } from '../../pages/accounting/reports/reports-base.js';
import { useCallback, useMemo, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';

import { DataTable, type DataTableLine } from '#components/data-table';
import { REPORT_PAGE_SIZES } from '../../pages/accounting/reports/use-report-paging.js';

/**
 * What a flat report (the ledger checks, the profitability, the ratios, the summary of the parties, the balances by dimension) says
 * about each column. The table itself is the application's `DataTable` (heads that stick, sort by heading, columns a person resizes and
 * hides, column lines, one total line), so these reports look and remember like every other report; this file only turns the short
 * description below into the column definitions, the total line and the phone card.
 */
export interface ReportColumn<Item> {
  readonly key: string;
  /** The heading, as text (it is also the card's label and the name in "Cấu hình cột"). */
  readonly header: string;
  readonly align?: 'end';
  readonly cell: (row: Item, index: number) => ReactNode;
  /** The cell of the total line. */
  readonly total?: ReactNode;
  /** The column is the title of the phone card, not a pair of label and figure. */
  readonly title?: boolean;
  /** The column is left out of the card (its figure is said by another cell). */
  readonly cardHidden?: boolean;
  /** This row has nothing to say in the column. A column empty in every row is not drawn (a blank column only takes room). */
  readonly empty?: (row: Item) => boolean;
  /** What the heading sorts by; no value means the heading does not sort. */
  readonly sort?: (row: Item) => string | number | null;
  /**
   * Which column leaves first when the table's place is too narrow (higher leaves first; no number means the column never leaves). A
   * report of many figures keeps the name and the answer and lets the detail go, as ERPNext's "Columns" does on a small screen.
   */
  readonly hideRank?: number;
  /** The room the column asks for, in px; 140 for a figure, 220 for text by default. */
  readonly fit?: number;
  readonly min?: number;
  /** The column stays at the left edge while the others scroll under it (the name column of a table of many periods). */
  readonly pinned?: boolean;
}

/** The room a heading asks for on one line: about 7px a letter plus the cell's padding and the sort mark, at most 260px. */
function headWidth(header: string): number {
  return Math.min(260, header.length * 7 + 44);
}

export function ReportTable<Item>({
  tableId,
  columns,
  rows,
  rowKey,
  rowData,
  totalLabel,
  hasTotal,
  cardSkip,
  paging,
}: {
  /** The id the person's column choices are kept under. */
  readonly tableId: string;
  readonly columns: readonly ReportColumn<Item>[];
  readonly rows: readonly Item[];
  readonly rowKey: (row: Item, index: number) => string;
  /** `data-*` attributes of a row, for tests and styling. */
  readonly rowData?: (
    row: Item,
  ) => Readonly<Record<string, string | undefined>>;
  readonly totalLabel?: ReactNode;
  readonly hasTotal?: boolean;
  /** A row's cell that has nothing to say is left out of its card. */
  readonly cardSkip?: (row: Item, column: ReportColumn<Item>) => boolean;
  /** The rows are one page of a longer report (the server cut it): numbered pages, `count` rows in all. */
  readonly paging?: {
    readonly page: number;
    readonly pageSize: number;
    readonly count: number;
    readonly onChange: (next: {
      readonly page?: number;
      readonly pageSize?: number;
    }) => void;
  };
}): ReactElement {
  const sellerReports = useReportsBase() === 'sales';
  const shown = useMemo(
    () =>
      columns.filter(
        (column) => !column.empty || rows.some((row) => !column.empty?.(row)),
      ),
    [columns, rows],
  );
  const titleColumn = shown.find((column) => column.title) ?? shown[0];
  const total = hasTotal ?? shown.some((column) => column.total !== undefined);
  const indexOf = useMemo(
    () => new Map(rows.map((row, index) => [row, index] as const)),
    [rows],
  );

  const defs = useMemo<ColumnDef<Item>[]>(
    () =>
      shown.map((column): ColumnDef<Item> => {
        const sortable = column.sort !== undefined;
        return {
          id: column.key,
          accessorFn: (row) => column.sort?.(row) ?? null,
          // A heading wraps to its second line, never runs out of its cell (rule 22; an empty column is as wide as its heading on two lines).
          header: () => (
            <span className='block whitespace-normal'>{column.header}</span>
          ),
          enableSorting: sortable,
          meta: {
            label: column.header,
            ...(column.align === 'end'
              ? { align: 'end' as const }
              : { wrap: true }),
            plain: true,
            ...(column.pinned ? { defaultPinned: true } : {}),
            ...(column.hideRank !== undefined
              ? { autoHide: column.hideRank }
              : {}),
            // A heading is as wide as its words on one line (12px, medium: about 7px a letter, 24px of padding and the sort mark),
            // never wider than 260px, then it wraps to its second line (rule 22: a head never overflows its cell).
            fitWidth:
              column.fit ??
              Math.max(
                column.align === 'end' ? 140 : 220,
                headWidth(column.header),
              ),
            minWidth:
              column.min ??
              Math.max(
                column.align === 'end' ? 110 : 140,
                Math.min(headWidth(column.header), 180),
              ),
          },
          cell: ({ row }) => {
            const content = column.cell(row.original, row.index);
            return column.align === 'end' ? (
              <span className='whitespace-nowrap tabular-nums'>{content}</span>
            ) : (
              <span className='min-w-0 break-words whitespace-normal'>
                {content}
              </span>
            );
          },
        };
      }),
    [shown],
  );

  const bottomLines = useMemo<DataTableLine[]>(() => {
    if (!total || !titleColumn) return [];
    return [
      {
        key: 'total',
        tone: 'grand',
        label: totalLabel ?? titleColumn.total,
        cells: Object.fromEntries(
          shown
            .filter(
              (column) => column !== titleColumn && column.total !== undefined,
            )
            .map((column) => [column.key, column.total]),
        ),
        data: { line: 'total' },
        card: (
          <span className='flex flex-col gap-1.5 font-semibold'>
            <span className='min-w-0 break-words'>
              {totalLabel ?? titleColumn.total}
            </span>
            {shown
              .filter(
                (column) =>
                  column !== titleColumn &&
                  column.total !== undefined &&
                  !column.cardHidden,
              )
              .map((column) => (
                <span
                  key={column.key}
                  className='flex items-baseline justify-between gap-3 text-sm'
                >
                  <span className='text-xs font-normal text-muted-foreground'>
                    {column.header}
                  </span>
                  <span className='text-end tabular-nums whitespace-nowrap'>
                    {column.total}
                  </span>
                </span>
              ))}
          </span>
        ),
      },
    ];
  }, [total, shown, titleColumn, totalLabel]);

  const renderCard = useCallback(
    (tableRow: Row<Item>): ReactNode => {
      const row = tableRow.original;
      const index = indexOf.get(row) ?? tableRow.index;
      const data = rowData?.(row) ?? {};
      return (
        <div
          data-slot='report-card'
          {...Object.fromEntries(
            Object.entries(data).map(([name, value]) => [
              `data-${name}`,
              value,
            ]),
          )}
          className='flex flex-col gap-1.5 rounded-lg border bg-card p-3 text-sm'
        >
          <div className='min-w-0 font-medium break-words'>
            {titleColumn?.cell(row, index)}
          </div>
          {shown
            .filter(
              (column) =>
                column !== titleColumn &&
                !column.cardHidden &&
                !cardSkip?.(row, column),
            )
            .map((column) => (
              <div
                key={column.key}
                className='flex items-baseline justify-between gap-3'
              >
                <span className='text-xs text-muted-foreground'>
                  {column.header}
                </span>
                <span
                  className={cn(
                    'min-w-0',
                    column.align === 'end'
                      ? 'text-end tabular-nums whitespace-nowrap'
                      : 'break-words',
                  )}
                >
                  {column.cell(row, index)}
                </span>
              </div>
            ))}
        </div>
      );
    },
    [shown, titleColumn, indexOf, rowData, cardSkip],
  );

  const paginationState: PaginationState | undefined = paging
    ? { pageIndex: paging.page - 1, pageSize: paging.pageSize }
    : undefined;
  const onPaginationChange = useCallback<OnChangeFn<PaginationState>>(
    (updater) => {
      if (!paging || !paginationState) return;
      const next =
        typeof updater === 'function' ? updater(paginationState) : updater;
      if (next.pageSize !== paging.pageSize)
        paging.onChange({ pageSize: next.pageSize });
      else paging.onChange({ page: next.pageIndex + 1 });
    },
    // eslint-disable-next-line @eslint-react/exhaustive-deps, react-hooks/exhaustive-deps -- `paginationState` is built from `paging`
    [paging],
  );

  return (
    <DataTable
      tableId={tableId}
      columns={defs}
      data={rows}
      {...(paging && paginationState
        ? {
            manualPagination: true,
            numberedPages: true,
            rowCount: paging.count,
            paginationState,
            onPaginationChange,
            pageSizeOptions: REPORT_PAGE_SIZES,
            showSelectedCount: false,
            pageBounds: {
              hasPrevious: paging.page > 1,
              hasNext: paging.page * paging.pageSize < paging.count,
            },
          }
        : { pagination: false })}
      getRowId={(row, index) => rowKey(row, index)}
      getColumnLabel={(column) => column.columnDef.meta?.label ?? column.id}
      noPhoneSort={sellerReports}
      bottomLines={bottomLines}
      renderCard={renderCard}
      actionsColumnId={null}
      {...(rowData ? { rowData } : {})}
    />
  );
}
