import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import type { LucideIcon } from 'lucide-react';
import {
  useLayoutEffect,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

import { DataTable } from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { Skeleton } from '#components/ui/skeleton';

import { catalogModule } from '../../catalogs/modules.js';

/** One column of a read-only table in a record's tab. */
export interface ReadColumn<T> {
  readonly id: string;
  readonly header: string;
  readonly cell: (row: T) => ReactNode;
  readonly align?: 'end';
  /** The width the column asks for, in px. */
  readonly fit?: number;
  /** The narrowest the column may be squeezed to (default: 96 or its `fit`, whichever is smaller): a button column must not be cut. */
  readonly min?: number;
  /** The columns with the larger number leave first while the table is too narrow. */
  readonly autoHide?: number;
}

/** The table is drawn from this width of its own (px); narrower, each row is a card. */
const TABLE_FROM = 576;

function useBoxWidth(): readonly [
  (node: HTMLDivElement | null) => void,
  number,
] {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!node || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setWidth(node.clientWidth));
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);
  return [setNode, width];
}

/**
 * A small read-only list in a record's tab (the schedule of an auto repeat, its runs, the invoices of a subscription): the
 * shared `DataTable` from 36rem of its own width, a card for each row below it, so nothing scrolls sideways at 390. A tab
 * with nothing to show says so with a short sentence instead of an empty frame; while it reads it shows a skeleton.
 */
export function ReadTable<T>({
  tableId,
  rows,
  columns,
  rowId,
  card,
  loading,
  empty,
}: {
  readonly tableId: string;
  readonly rows: readonly T[] | undefined;
  readonly columns: readonly ReadColumn<T>[];
  readonly rowId: (row: T, index: number) => string;
  /** The card of a row under 36rem; the columns' cells by default, one under the other. */
  readonly card?: (row: T) => ReactNode;
  readonly loading?: boolean;
  readonly empty: {
    readonly icon: LucideIcon;
    readonly title: string;
    readonly text: string;
  };
}): ReactElement {
  const { t } = useTranslation();
  const [attach, width] = useBoxWidth();
  const wide = width === 0 || width >= TABLE_FROM;
  const defs = useMemo<ColumnDef<T>[]>(
    () =>
      columns.map((column): ColumnDef<T> => ({
        id: column.id,
        header: column.header,
        meta: {
          label: column.header,
          plain: true,
          wrap: true,
          align: column.align,
          fitWidth: column.fit ?? 140,
          minWidth: column.min ?? Math.min(column.fit ?? 140, 96),
          ...(column.autoHide ? { autoHide: column.autoHide } : {}),
        },
        cell: ({ row }) => column.cell(row.original),
      })),
    [columns],
  );
  const holdsRows = rows !== undefined && rows.length > 0;
  return (
    <div ref={attach} data-slot='read-table' className='min-w-0'>
      {loading && rows === undefined ? (
        <Skeleton className='h-32 w-full' />
      ) : !holdsRows ? (
        <EmptyState
          icon={empty.icon}
          tone={catalogModule('accounting').tone}
          title={empty.title}
          description={empty.text}
        />
      ) : wide ? (
        <DataTable
          tableId={tableId}
          columns={defs}
          data={rows}
          pagination={false}
          getRowId={(row, index) => rowId(row, index)}
          getColumnLabel={(column) => column.columnDef.meta?.label ?? column.id}
          actionsColumnId={null}
        />
      ) : (
        <ul
          className='flex flex-col gap-2'
          aria-label={t('accounting.recurring.listLabel')}
        >
          {rows.map((row, index) => (
            <li
              key={rowId(row, index)}
              className='flex min-w-0 flex-col gap-1.5 rounded-lg border p-3 text-sm'
            >
              {card
                ? card(row)
                : columns.map((column) => (
                    <span key={column.id} className='min-w-0 break-words'>
                      <span className='block text-[13px] text-muted-foreground'>
                        {column.header}
                      </span>
                      {column.cell(row)}
                    </span>
                  ))}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
