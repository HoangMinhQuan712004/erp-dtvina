import type { ColumnDef } from '@tanstack/react-table';
import { useCallback, type ReactElement, type ReactNode } from 'react';

import { DataTable } from '#components/data-table';

/**
 * One of the two lists of what is open for the party, as the shared `DataTable` (see `use-columns.tsx` for the columns). The
 * checkbox column and "select this page" are the table's own, the columns sort by their heading, and what is ticked comes
 * back through `onPick`. Under 768px each row is a card with its tick. Not a line editor: nothing in it is typed. What is
 * ticked is counted in the dock, not in this head.
 */
export function PickTable<Row>({
  tableId,
  slot,
  title,
  empty,
  rows,
  columns,
  rowKey,
  card,
  onPick,
  note,
}: {
  readonly tableId: string;
  readonly slot: string;
  readonly title: string;
  readonly empty: string;
  readonly rows: readonly Row[];
  readonly columns: ColumnDef<Row>[];
  readonly rowKey: (row: Row) => string;
  readonly card: (row: Row, select: ReactNode, toggle: () => void) => ReactNode;
  readonly onPick: (rows: readonly Row[]) => void;
  /** Said under the heading when the list was cut to its limit. */
  readonly note?: ReactNode;
}): ReactElement {
  const rowData = useCallback(
    () => ({ 'line-slot': slot.replace('-table', '-row') }),
    [slot],
  );
  return (
    <section
      data-slot={slot}
      className='flex min-w-0 flex-col gap-2 rounded-lg border bg-card p-3'
    >
      <h3 className='text-sm font-semibold max-md:sr-only'>
        {title}{' '}
        <span className='font-normal text-muted-foreground'>
          ({rows.length})
        </span>
      </h3>
      {note}
      {rows.length === 0 ? (
        <p
          data-slot='entries-empty'
          className='rounded-lg border border-dashed px-3 py-6 text-center text-sm text-muted-foreground'
        >
          {empty}
        </p>
      ) : (
        <DataTable
          tableId={tableId}
          columns={columns}
          data={rows}
          pagination={false}
          getRowId={rowKey}
          getColumnLabel={(column) => column.columnDef.meta?.label ?? column.id}
          actionsColumnId={null}
          bulkActions={() => []}
          onSelectionChange={onPick}
          quietSelection
          // A press anywhere on a row ticks it, as the lists did when each row was a label.
          onRowClick={(row) => row.toggleSelected()}
          rowKeyboard
          rowData={rowData}
          renderCard={(row, parts) =>
            card(row.original, parts.select, () => row.toggleSelected())
          }
        />
      )}
    </section>
  );
}
