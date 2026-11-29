import { type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';

/**
 * A plain report table for the lists that are read whole (the ledger checks, balances by dimension, profitability, ratios, the
 * summary of the parties): thin lines between the columns, amounts on the right and never broken, a total line under the rows.
 * From 768px it is a table; under that every row is a card (the first column is its title, each other column a label and its figure),
 * so nothing scrolls sideways under a finger.
 */
export interface GridColumn<Row> {
  readonly key: string;
  readonly header: ReactNode;
  /** The header as text, for the card's label when `header` is not text. */
  readonly label?: string;
  readonly align?: 'end';
  /** The cell. */
  readonly cell: (row: Row, index: number) => ReactNode;
  /** The cell of the total line. */
  readonly total?: ReactNode;
  /** The column is the title of the card, not a pair of label and figure. */
  readonly title?: boolean;
  /** The column is left out of the card (its figure is said by another cell). */
  readonly cardHidden?: boolean;
  readonly className?: string;
}

export function ReportGrid<Row>({
  columns,
  rows,
  rowKey,
  rowProps,
  totalLabel,
  caption,
  hasTotal,
  cardSkip,
}: {
  readonly columns: readonly GridColumn<Row>[];
  readonly rows: readonly Row[];
  readonly rowKey: (row: Row, index: number) => string;
  /** Data attributes and the like for a row. */
  readonly rowProps?: (row: Row) => {
    readonly className?: string;
    readonly data?: Readonly<Record<string, string | undefined>>;
  };
  readonly totalLabel?: ReactNode;
  readonly caption: string;
  readonly hasTotal?: boolean;
  /** A row's cell that has nothing to say is left out of its card. */
  readonly cardSkip?: (row: Row, column: GridColumn<Row>) => boolean;
}): ReactElement {
  const total = hasTotal ?? columns.some((column) => column.total !== undefined);
  const titleColumn = columns.find((column) => column.title) ?? columns[0];
  const attrs = (row: Row) => {
    const props = rowProps?.(row);
    return {
      className: props?.className,
      ...Object.fromEntries(
        Object.entries(props?.data ?? {}).map(([name, value]) => [`data-${name}`, value]),
      ),
    };
  };
  return (
    <div data-slot='report-grid' className='min-w-0'>
      <div className='hidden overflow-x-auto rounded-lg border md:block'>
        <table className='w-full border-collapse text-sm'>
          <caption className='sr-only'>{caption}</caption>
          <thead>
            <tr className='border-b bg-muted/40 text-xs text-muted-foreground'>
              {columns.map((column, at) => (
                <th
                  key={column.key}
                  scope='col'
                  className={cn(
                    'px-3 py-2 font-medium',
                    at > 0 && 'border-s',
                    column.align === 'end' ? 'text-end' : 'text-start',
                    column.className,
                  )}
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const { className, ...rest } = attrs(row);
              return (
                <tr
                  key={rowKey(row, index)}
                  data-slot='report-grid-row'
                  {...rest}
                  className={cn('border-b align-top', className)}
                >
                  {columns.map((column, at) => (
                    <td
                      key={column.key}
                      className={cn(
                        'px-3 py-2',
                        at > 0 && 'border-s',
                        column.align === 'end'
                          ? 'text-end tabular-nums whitespace-nowrap'
                          : 'break-words',
                        column.className,
                      )}
                    >
                      {column.cell(row, index)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
          {total ? (
            <tfoot>
              <tr data-slot='report-grid-total' className='border-t bg-muted/50 font-semibold'>
                {columns.map((column, at) => (
                  <td
                    key={column.key}
                    className={cn(
                      'px-3 py-2',
                      at > 0 && 'border-s',
                      column.align === 'end' ? 'text-end tabular-nums whitespace-nowrap' : 'break-words',
                    )}
                  >
                    {at === 0 ? (totalLabel ?? column.total) : column.total}
                  </td>
                ))}
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>

      <ul aria-label={caption} className='flex flex-col gap-2 md:hidden'>
        {rows.map((row, index) => {
          const { className, ...rest } = attrs(row);
          return (
            <li
              key={rowKey(row, index)}
              data-slot='report-grid-card'
              {...rest}
              className={cn('flex flex-col gap-1.5 rounded-lg border bg-card p-3 text-sm', className)}
            >
              <div className='min-w-0 font-medium break-words'>{titleColumn?.cell(row, index)}</div>
              {columns
                .filter(
                  (column) =>
                    column !== titleColumn &&
                    !column.cardHidden &&
                    !cardSkip?.(row, column),
                )
                .map((column) => (
                  <div key={column.key} className='flex items-baseline justify-between gap-3'>
                    <span className='text-xs text-muted-foreground'>{column.label ?? column.header}</span>
                    <span
                      className={cn(
                        'min-w-0',
                        column.align === 'end' ? 'text-end tabular-nums whitespace-nowrap' : 'break-words',
                      )}
                    >
                      {column.cell(row, index)}
                    </span>
                  </div>
                ))}
            </li>
          );
        })}
        {total ? (
          <li
            data-slot='report-grid-total'
            className='flex flex-col gap-1.5 rounded-lg border bg-muted/50 p-3 text-sm font-semibold'
          >
            <div className='min-w-0 break-words'>{totalLabel ?? titleColumn?.total}</div>
            {columns
              .filter((column) => column !== titleColumn && column.total !== undefined && !column.cardHidden)
              .map((column) => (
                <div key={column.key} className='flex items-baseline justify-between gap-3'>
                  <span className='text-xs font-normal text-muted-foreground'>{column.label ?? column.header}</span>
                  <span className='text-end tabular-nums whitespace-nowrap'>{column.total}</span>
                </div>
              ))}
          </li>
        ) : null}
      </ul>
    </div>
  );
}
