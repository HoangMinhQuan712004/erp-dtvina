import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { CircleAlert } from 'lucide-react';
import { useMemo, type ReactElement } from 'react';
import { cn } from 'cn';

import { DataTable } from '#components/data-table';
import { Alert, AlertDescription, AlertTitle } from '#components/ui/alert';
import { Skeleton } from '#components/ui/skeleton';
import { useFeatureOff } from '#lib/features';

import {
  type LedgerKind,
  useStockLedgerRows,
  type LedgerRow,
} from './ledger-rows.js';
import { ShortLedger } from './ledger-short.js';
import { formatAmount } from '../catalogs/form-model.js';

/**
 * The "Sổ kho" tab of a stock voucher (docs/design/kho-ui.md, mục 1, bước 8): what a draft would write to the ledger, worked out by the real
 * posting and rolled back (a yellow note says nothing has been written), or the rows an approved voucher wrote (a cancelled one with its
 * reversals dimmed). One read per tab; the server works every figure out.
 */
export function StockLedgerTab({
  kind,
  recordId,
  status,
  version,
  dirty = false,
}: {
  readonly kind: LedgerKind;
  readonly recordId: string;
  readonly status: string;
  readonly version: number;
  /** The form holds changes not saved yet: the preview is of the saved draft. */
  readonly dirty?: boolean;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const short = useFeatureOff('fullEntry');
  const draft = status === 'draft';
  const { rows, ready, error, refused } = useStockLedgerRows(
    kind,
    recordId,
    status,
    version,
  );
  const columns = useMemo<ColumnDef<LedgerRow>[]>(() => {
    const money = (value: number): string =>
      formatAmount(String(Math.round(value * 100) / 100), i18n.language);
    const head = (key: string): string => t(`stockScreens.ledger.${key}`);
    const dim = (row: LedgerRow): string | false =>
      Boolean(row.isCancelled) && 'text-muted-foreground';
    const figure = (
      id: string,
      value: (row: LedgerRow) => number,
      options: { readonly sign?: boolean; readonly fit?: number } = {},
    ): ColumnDef<LedgerRow> => ({
      id,
      accessorFn: value,
      header: head(id),
      meta: {
        label: head(id),
        align: 'end',
        fitWidth: options.fit ?? 120,
        minWidth: 100,
      },
      cell: ({ row }) => {
        const number = value(row.original);
        return (
          <span
            className={cn('block text-right tabular-nums', dim(row.original))}
          >
            {options.sign && number > 0 ? `+${money(number)}` : money(number)}
          </span>
        );
      },
    });
    // The server sends no money to a person without "Giá mua, giá vốn": then no money column either.
    const priced = rows.some((row) => row.valuationRate !== undefined);
    const all: ColumnDef<LedgerRow>[] = [
      {
        id: 'item',
        accessorFn: (row) => row.itemName,
        header: head('item'),
        meta: { label: head('item'), fitWidth: 260, minWidth: 240 },
        cell: ({ row }) => (
          <span
            className={cn(
              'min-w-0 break-words whitespace-normal',
              dim(row.original),
            )}
          >
            {row.original.itemName}
          </span>
        ),
      },
      {
        id: 'warehouse',
        accessorFn: (row) => row.warehouseName,
        header: head('warehouse'),
        meta: {
          label: head('warehouse'),
          wrap: true,
          fitWidth: 190,
          minWidth: 170,
        },
        cell: ({ row }) => (
          <span
            className={cn(
              'min-w-0 break-words whitespace-normal',
              dim(row.original),
            )}
          >
            {row.original.warehouseName}
          </span>
        ),
      },
      ...(rows.some((row) => row.batchNo)
        ? [
            {
              id: 'batchNo',
              accessorFn: (row: LedgerRow) => row.batchNo ?? '',
              header: head('batchNo'),
              meta: { label: head('batchNo'), fitWidth: 120, minWidth: 90 },
              cell: ({ row }: { row: { original: LedgerRow } }) => (
                <span
                  className={cn(
                    'block break-words whitespace-normal',
                    dim(row.original),
                  )}
                >
                  {row.original.batchNo ?? ''}
                </span>
              ),
            } as ColumnDef<LedgerRow>,
          ]
        : []),
      figure('actualQty', (row) => row.actualQty, { sign: true }),
      {
        id: 'uom',
        accessorFn: (row) => row.uomName ?? '',
        header: head('uom'),
        meta: { label: head('uom'), fitWidth: 80, minWidth: 70 },
        cell: ({ row }) => (
          <span className={cn(dim(row.original))}>
            {row.original.uomName ?? ''}
          </span>
        ),
      },
      // A row of a batch shows the price of its batch (value over quantity); the pair's average that the ledger keeps is not what the batch costs.
      figure('valuationRate', (row) =>
        row.batchNo && row.actualQty
          ? Math.abs(row.stockValueDifference / row.actualQty)
          : row.valuationRate,
      ),
      figure('stockValueDifference', (row) => row.stockValueDifference, {
        sign: true,
        fit: 140,
      }),
      figure('qtyAfterTransaction', (row) => row.qtyAfterTransaction),
    ];
    return priced
      ? all
      : all.filter(
          (column) =>
            column.id !== 'valuationRate' &&
            column.id !== 'stockValueDifference',
        );
  }, [t, i18n.language, rows]);

  return (
    <div
      className={cn('flex min-w-0 flex-col gap-3', short && 'flex-1')}
      data-slot='stock-ledger-tab'
    >
      {draft ? (
        <Alert
          data-slot='stock-ledger-preview'
          className='border-(--status-warning)/30 bg-(--status-warning-background)'
        >
          <CircleAlert />
          <AlertTitle>{t('stockScreens.ledger.previewTitle')}</AlertTitle>
          <AlertDescription>
            {t('stockScreens.ledger.previewText')}
            {dirty ? ` ${t('stockScreens.ledger.previewDirty')}` : ''}
          </AlertDescription>
        </Alert>
      ) : null}
      {refused ? (
        <Alert variant='destructive'>
          <CircleAlert />
          <AlertTitle>{t('stockScreens.ledger.refusedTitle')}</AlertTitle>
          <AlertDescription>
            {t(`docs.errors.${refused}`, {
              defaultValue: t('stockScreens.ledger.failed'),
            })}
          </AlertDescription>
        </Alert>
      ) : error ? (
        <Alert variant='destructive'>
          <CircleAlert />
          <AlertTitle>{t('stockScreens.ledger.failed')}</AlertTitle>
        </Alert>
      ) : !ready ? (
        <Skeleton className='h-32 w-full' />
      ) : rows.length && short ? (
        // The tab's own padding, as the other tables of the record have it.
        <ShortLedger rows={rows} />
      ) : rows.length ? (
        <DataTable
          tableId='stock.voucher.ledger'
          columns={columns}
          data={rows}
          pagination={false}
          getRowId={(row, index) => `${row.id}-${index}`}
          getColumnLabel={(column) => column.columnDef.meta?.label ?? column.id}
          actionsColumnId={null}
        />
      ) : (
        <p className='text-sm text-muted-foreground'>
          {t('stockScreens.ledger.empty')}
        </p>
      )}
    </div>
  );
}
