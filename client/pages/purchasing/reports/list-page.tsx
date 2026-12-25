import { useTranslation } from '@nocobase/i18n/client';
import {
  Scale,
} from 'lucide-react';
import { useMemo, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import {
  ReportTable,
  type ReportColumn,
} from '#components/accounting-report/report-table';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { EmptyState } from '#components/empty-state';
import { ReportState } from '../../stock/reports/report-bar.js';

import {
  ReportFrame,
  ReportPicker,
} from './frame.js';
import {
  dayText,
  documentPath,
  figure,
  useBuyingReport,
  useReportParams,
  type ReportRow,
} from './model.js';

/**
 * "So sánh báo giá": the lines of the supplier quotations side by side under filters, on the shared `ReportTable` (heads that stick,
 * columns a person resizes and hides, a phone card). A price column is left out when the server sent `null` for every row (a person
 * without the price group); the document number opens the document. The other lists of Mua hàng are tabs of "Báo cáo".
 */
const DEFAULTS: Readonly<Record<string, string>> = { item: '', supplier: '', itemGroup: '' };
const TYPE = 'supplierQuotation';

function ItemCell({ row }: { readonly row: ReportRow }): ReactElement {
  const name = String(row.itemName ?? '');
  const code = String(row.itemNo ?? '');
  return (
    <span className='flex min-w-0 flex-col'>
      <span className='break-words'>{name}</span>
      {code && code !== name ? (
        <span className='text-xs text-muted-foreground'>{code}</span>
      ) : null}
    </span>
  );
}

export function QuotationComparisonPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const { params, set, clear } = useReportParams('quotationComparison', DEFAULTS);
  const read = useBuyingReport('quotationComparison', params);
  const data = read.data;
  const rows = read.rows;

  const heads = (key: string): string =>
    t(`purchasingReports.quotationComparison.cols.${key}`);
  const text = (key: string, wrap = true): ReportColumn<ReportRow> => ({
    key,
    header: heads(key),
    cell: (row) => String(row[key] ?? ''),
    sort: (row) => String(row[key] ?? ''),
    ...(wrap ? { fit: 220, min: 140 } : { fit: 140 }),
  });
  const day = (key: string): ReportColumn<ReportRow> => ({
    key,
    header: heads(key),
    cell: (row) => dayText(row[key]),
    sort: (row) => String(row[key] ?? ''),
    fit: 120,
    min: 100,
  });
  const qty = (key: string): ReportColumn<ReportRow> => ({
    key,
    header: heads(key),
    align: 'end',
    cell: (row) => (row[key] === null || row[key] === undefined ? '' : figure(Number(row[key]), language, 4)),
    ...(data?.totals[key] !== undefined && data?.totals[key] !== null
      ? { total: figure(Number(data.totals[key]), language, 4) }
      : {}),
    sort: (row) => (row[key] === null ? null : Number(row[key])),
    fit: 120,
    min: 90,
  });
  const money = (key: string): ReportColumn<ReportRow> => ({
    key,
    header: heads(key),
    align: 'end',
    cell: (row) =>
      row[key] === null || row[key] === undefined
        ? ''
        : figure(Number(row[key]), language),
    ...(data?.totals[key] !== undefined && data?.totals[key] !== null
      ? { total: figure(Number(data.totals[key]), language) }
      : {}),
    sort: (row) => (row[key] === null ? null : Number(row[key])),
    // Left out for a person without the price group: the server sends `null` for every row.
    empty: (row) => row[key] === null || row[key] === undefined,
    fit: 150,
    min: 110,
  });
  const number: ReportColumn<ReportRow> = {
    key: 'number',
    header: heads('number'),
    cell: (row) => {
      const to = documentPath(TYPE, String(row.quotationId ?? ''));
      const label = String(row.number ?? '');
      return to ? (
        <Link
          to={to}
          className='inline-flex font-medium whitespace-nowrap pointer-coarse:min-h-11 pointer-coarse:items-center underline-offset-2 hover:underline focus-visible:underline'
          data-slot='purchasing-report-open'
        >
          {label}
        </Link>
      ) : (
        label
      );
    },
    sort: (row) => String(row.number ?? ''),
    fit: 160,
    min: 160,
  };
  const item: ReportColumn<ReportRow> = {
    key: 'item',
    header: heads('item'),
    cell: (row) => <ItemCell row={row} />,
    sort: (row) => String(row.itemName ?? ''),
    fit: 240,
    min: 160,
  };

  const columns: readonly ReportColumn<ReportRow>[] = useMemo(() => {
    return [
      item,
      number,
      text('supplierName'),
      day('date'),
      day('validTill'),
      qty('deliveryDays'),
      text('uomName', false),
      qty('qty'),
      money('rate'),
      {
        ...money('rateByStockUnit'),
        cell: (row: ReportRow) =>
          row.rateByStockUnit === null || row.rateByStockUnit === undefined ? (
            ''
          ) : (
            <span
              className={cn(
                Boolean(row.lowest) &&
                  'font-semibold text-tone-green-foreground',
              )}
            >
              {figure(Number(row.rateByStockUnit), language, 2)}
              {row.lowest ? (
                <span className='ml-1.5 rounded-md bg-tone-green-surface px-1.5 py-0.5 text-xs font-medium'>
                  {t('purchasingReports.quotationComparison.lowest')}
                </span>
              ) : null}
            </span>
          ),
      },
    ];
    // The figures of the totals follow the data.
    // eslint-disable-next-line react-hooks/exhaustive-deps, @eslint-react/exhaustive-deps
  }, [data, language, t]);

  const pickers: Record<string, ReactNode> = {
    supplier: (
      <ReportPicker
        key='supplier'
        kind='supplier'
        value={params.supplier ?? ''}
        onChange={(supplier) => set({ supplier })}
      />
    ),
    item: (
      <ReportPicker
        key='item'
        kind='item'
        value={params.item ?? ''}
        onChange={(next) => set({ item: next })}
      />
    ),
    itemGroup: (
      <ReportPicker
        key='itemGroup'
        kind='itemGroup'
        value={params.itemGroup ?? ''}
        onChange={(itemGroup) => set({ itemGroup })}
      />
    ),
  };
  const moreCount = params.itemGroup ? 1 : 0;
  const filtered = Object.entries(params).some(
    ([key, value]) => value !== '' && value !== DEFAULTS[key],
  );
  const title = t('purchasingReports.quotationComparison.title');

  return (
    <ReportFrame
      report='quotationComparison'
      title={title}
      icon={Scale}
      params={params}
      onRefresh={read.retry}
      filters={[pickers.item, pickers.supplier]}
      more={<div className='flex flex-col gap-3'>{pickers.itemGroup}</div>}
      moreCount={moreCount}
    >
      <ReportState
        loading={read.loading && !data}
        error={read.error && !data ? read.error : null}
        retry={read.retry}
      >
        {data ? (
          <>
            {data.capped ? (
              <p className='text-sm text-muted-foreground'>
                {t('purchasingReports.common.capped', {
                  count: figure(data.cap, language),
                })}
              </p>
            ) : null}
            {rows.length === 0 ? (
              <EmptyState
                icon={Scale}
                tone='blue'
                {...(filtered
                  ? {
                      variant: 'filtered' as const,
                      description: t('purchasingReports.common.emptyFiltered'),
                      onClearFilters: clear,
                    }
                  : {
                      title: t('purchasingReports.quotationComparison.emptyTitle'),
                      description: t('purchasingReports.quotationComparison.emptyText'),
                    })}
              />
            ) : (
              <>
                <ReportTable<ReportRow>
                  tableId='purchasing.reports.quotationComparison'
                  columns={columns}
                  rows={rows}
                  rowKey={(row, index) => `${row.id}:${index}`}
                  totalLabel={t('purchasingReports.common.total')}
                  hasTotal={
                    data.totals !== undefined &&
                    Object.values(data.totals).some(
                      (value) => value !== null && value !== undefined,
                    ) &&
                    !read.hasMore
                  }
                />
                <div className='flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground'>
                  <span data-slot='purchasing-report-count'>
                    {t('purchasingReports.common.shown', {
                      shown: figure(rows.length, language),
                      total: figure(data.total, language),
                    })}
                  </span>
                  {read.hasMore ? (
                    <Button
                      type='button'
                      variant='outline'
                      size='sm'
                      disabled={read.loadingMore}
                      onClick={() => void read.loadMore()}
                      data-slot='purchasing-report-more'
                      className='pointer-coarse:min-h-11'
                    >
                      {t('purchasingReports.common.more')}
                    </Button>
                  ) : null}
                </div>
              </>
            )}
          </>
        ) : (
          <Skeleton className='h-64 w-full' />
        )}
      </ReportState>
    </ReportFrame>
  );
}
