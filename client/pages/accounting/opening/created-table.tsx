import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { useMemo, type ReactElement } from 'react';
import { Link } from 'react-router';

import { DataTable } from '#components/data-table';

import { formatAmount } from '../../catalogs/form-model.js';
import type { Created } from './model.js';

/**
 * The invoices the opening tool has made, as the shared `DataTable` (read only): the number opens the invoice, both columns
 * sort by their heading, and the gear keeps each person's columns under `accounting.opening.created`.
 */
export function CreatedTable({
  created,
  ownPath,
}: {
  readonly created: readonly Created[];
  readonly ownPath: string | undefined;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const columns = useMemo<ColumnDef<Created>[]>(() => {
    const number = t('accountingReports.columns.voucher');
    const amount = t('accountingInvoice.columns.amount');
    return [
      {
        id: 'number',
        accessorFn: (item) => item.number ?? item.id,
        header: number,
        meta: { label: number, fitWidth: 220, minWidth: 140, wrap: true },
        cell: ({ row }) => {
          const item = row.original;
          return ownPath ? (
            <Link
              to={`${ownPath}/${item.kind === 'purchase' ? 'purchase-invoices' : 'sales-invoices'}/${encodeURIComponent(item.id)}`}
              className='min-w-0 rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
              data-slot='created-link'
            >
              {item.number ?? item.id}
            </Link>
          ) : (
            <span className='min-w-0 font-medium'>
              {item.number ?? item.id}
            </span>
          );
        },
      },
      {
        id: 'amount',
        accessorFn: (item) => item.amount ?? Number.NEGATIVE_INFINITY,
        header: amount,
        meta: { label: amount, align: 'end', fitWidth: 190, minWidth: 150 },
        cell: ({ row }) => (
          <span className='tabular-nums'>
            {row.original.amount === null
              ? ''
              : formatAmount(String(row.original.amount), i18n.language)}
          </span>
        ),
      },
    ];
  }, [t, i18n.language, ownPath]);
  return (
    <DataTable
      tableId='accounting.opening.created'
      columns={columns}
      data={created}
      pagination={false}
      getRowId={(item) => item.id}
      getColumnLabel={(column) => column.columnDef.meta?.label ?? column.id}
      actionsColumnId={null}
    />
  );
}
