import type { ColumnDef } from '@tanstack/react-table';
import type { ReactNode } from 'react';

import { useListData } from '#hooks/use-list-data';

/** The pieces the K57b report pages share (docs/design/kho-ui-k57.md, mục 5 và 9): a read hook, a filter list and a column helper. */
export function useTraceData<T>(
  path: string,
  query: Readonly<Record<string, string>>,
  active: boolean,
): ReturnType<typeof useListData<{ data: T }>> {
  const text = new URLSearchParams(
    Object.entries(query).filter(([, value]) => value !== ''),
  ).toString();
  return useListData<{ data: T }>(`${path}${text ? `?${text}` : ''}`, {
    active,
    keepPreviousData: true,
    scopes: ['stock/ledger', 'stock/trace', 'stock/serials', 'documents/batch'],
  });
}

/** One column of a report table: numbers sit at the end. */
export function column<Row>(
  id: string,
  label: string,
  value: (row: Row) => string | number,
  options: {
    readonly cell?: (row: Row) => ReactNode;
    readonly end?: boolean;
    readonly width?: number;
  } = {},
): ColumnDef<Row> {
  return {
    id,
    accessorFn: value,
    header: label,
    meta: {
      label,
      fitWidth: options.width ?? 140,
      minWidth: Math.min(90, options.width ?? 90),
      ...(options.end ? { align: 'end' as const } : {}),
    },
    cell: ({ row }) =>
      options.end ? (
        <span className='block text-right tabular-nums'>
          {options.cell ? options.cell(row.original) : value(row.original)}
        </span>
      ) : options.cell ? (
        options.cell(row.original)
      ) : (
        String(value(row.original))
      ),
  };
}
