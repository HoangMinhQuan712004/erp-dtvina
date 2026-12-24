import { useTranslation } from '@nocobase/i18n/client';
import { TrendingUp } from 'lucide-react';
import { useCallback, useMemo, type ReactElement } from 'react';
import {
  Link,
  Outlet,
  useLocation,
  useParams,
  useSearchParams,
} from 'react-router';
import { cn } from 'cn';

import {
  ReportTable,
  type ReportColumn,
} from '#components/accounting-report/report-table';
import { EmptyState } from '#components/empty-state';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import { RouteDrawer } from '#components/route-drawer';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { ReportState } from '../../stock/reports/report-bar.js';

import { ReportFrame, ReportPicker, ReportRange } from './frame.js';
import { ItemHistoryTable } from './history-parts.js';
import {
  dayText,
  documentPath,
  figure,
  useBuyingReport,
  useReportParams,
  columnKey,
  monthLabel,
  type ReportRow,
} from './model.js';

/** Where an item's purchases open: a drawer over the report, keeping its filters. */
const HISTORY_PATH = '/purchasing/reports/item-history';

const DEFAULTS = { to: '', supplier: '', item: '', itemGroup: '' } as const;

/**
 * "Lịch sử giá theo mặt hàng": one row an item, with its last purchase, a small six-month line of the price, the change against the
 * purchase before it and where another supplier gave a lower price. A row opens the purchases of the item one by one.
 */
export default function ItemHistoryPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const { search } = useLocation();
  const { params, set, clear } = useReportParams('itemHistory', DEFAULTS);
  const read = useBuyingReport('itemHistory', params);
  const data = read.data;
  const months = useMemo(() => (data?.columns ?? []).map(columnKey), [data]);
  const filtered = Object.values(params).some(Boolean);
  const openTo = useCallback(
    (row: ReportRow): string | undefined =>
      row.id
        ? `${HISTORY_PATH}/${encodeURIComponent(row.id)}${search}`
        : undefined,
    [search],
  );
  const cheaperTo = useCallback(
    (row: ReportRow): string | undefined => {
      const to = openTo(row);
      if (!to) return undefined;
      const next = new URLSearchParams(search);
      next.set('cheaper', String(row.cheaperSupplier ?? ''));
      return `${HISTORY_PATH}/${encodeURIComponent(row.id)}?${next.toString()}`;
    },
    [openTo, search],
  );
  const rows = read.rows;

  return (
    <ReportFrame
      report='itemHistory'
      title={t('purchasingReports.itemHistory.title')}
      icon={TrendingUp}
      params={params}
      onRefresh={read.retry}
      filters={
        <>
          <ReportPicker
            kind='item'
            value={params.item}
            onChange={(item) => set({ item })}
          />
          <ReportPicker
            kind='supplier'
            value={params.supplier}
            onChange={(supplier) => set({ supplier })}
          />
          <ReportPicker
            kind='itemGroup'
            value={params.itemGroup}
            onChange={(itemGroup) => set({ itemGroup })}
          />
          <ReportRange
            from=''
            to={params.to}
            onChange={(_from, to) => set({ to })}
          />
        </>
      }
    >
      <ReportState
        loading={read.loading && !data}
        error={read.error && !data ? read.error : null}
        retry={read.retry}
      >
        {data ? (
          rows.length === 0 ? (
            <EmptyState
              icon={TrendingUp}
              tone='blue'
              {...(filtered
                ? {
                    variant: 'filtered' as const,
                    description: t('purchasingReports.common.emptyFiltered'),
                    onClearFilters: clear,
                  }
                : {
                    title: t('purchasingReports.itemHistory.emptyTitle'),
                    description: t('purchasingReports.itemHistory.emptyText'),
                  })}
            />
          ) : (
            <>
              <p className='text-sm text-muted-foreground'>
                {t('purchasingReports.itemHistory.hint', {
                  from: months[0] ? monthLabel(months[0]) : '',
                  to: months.at(-1) ? monthLabel(months.at(-1) as string) : '',
                })}
              </p>
              <ItemHistoryTable
                tableId='purchasing.reports.itemHistory'
                rows={rows}
                months={months}
                openTo={openTo}
                cheaperTo={cheaperTo}
              />
              <div className='flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground'>
                <span data-slot='purchasing-report-count'>
                  {t('purchasingReports.common.shown', {
                    shown: figure(rows.length, i18n.language),
                    total: figure(data.total, i18n.language),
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
          )
        ) : (
          <Skeleton className='h-64 w-full' />
        )}
      </ReportState>
      <Outlet />
    </ReportFrame>
  );
}

/**
 * The purchases of one item, one by one (the row that opens): the day, the document that opens, the supplier, the quantity and the
 * price per unit it was bought in. The purchases of the supplier the "nơi khác rẻ hơn" button named are marked.
 */
export function ItemPurchasesDrawer(): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const { item = '' } = useParams();
  const [search] = useSearchParams();
  const cheaper = search.get('cheaper') ?? '';
  const read = useBuyingReport('itemHistory', {
    item,
    detail: 'true',
    supplier: search.get('supplier') ?? '',
    to: search.get('to') ?? '',
  });
  const rows = read.rows;
  const name = String(rows[0]?.itemName ?? '');
  const lowest = read.data?.totals.lowest ?? null;
  const highest = read.data?.totals.highest ?? null;
  const columns = useMemo<readonly ReportColumn<ReportRow>[]>(
    () => [
      {
        key: 'date',
        header: t('purchasingReports.itemHistory.detail.date'),
        title: true,
        cell: (row) => dayText(row.date),
        sort: (row) => String(row.date ?? ''),
        fit: 110,
        min: 96,
      },
      {
        key: 'rateByStockUnit',
        header: t('purchasingReports.itemHistory.detail.rate'),
        align: 'end',
        cell: (row) =>
          row.rateByStockUnit === null || row.rateByStockUnit === undefined
            ? ''
            : figure(Number(row.rateByStockUnit), language, 2),
        empty: (row) =>
          row.rateByStockUnit === null || row.rateByStockUnit === undefined,
        fit: 130,
        min: 100,
      },
      {
        key: 'supplierName',
        header: t('purchasingReports.itemHistory.detail.supplier'),
        cell: (row) => (
          <span
            className={cn(
              cheaper &&
                row.supplierName === cheaper &&
                'rounded-md bg-tone-green-surface px-1.5 py-0.5 text-tone-green-foreground',
            )}
          >
            {String(row.supplierName ?? '')}
          </span>
        ),
        fit: 200,
        min: 140,
      },
      {
        key: 'qty',
        header: t('purchasingReports.itemHistory.detail.qty'),
        align: 'end',
        cell: (row) => figure(Number(row.qty ?? 0), language, 4),
        fit: 110,
        min: 90,
      },
      {
        key: 'uomName',
        header: t('purchasingReports.itemHistory.detail.uom'),
        cell: (row) => String(row.uomName ?? ''),
        fit: 80,
        min: 64,
      },
      {
        key: 'amount',
        header: t('purchasingReports.itemHistory.detail.amount'),
        align: 'end',
        cell: (row) =>
          row.amount === null || row.amount === undefined
            ? ''
            : figure(Number(row.amount), language),
        empty: (row) => row.amount === null || row.amount === undefined,
        fit: 130,
        min: 100,
      },
      {
        key: 'number',
        header: t('purchasingReports.itemHistory.detail.number'),
        cell: (row) => {
          const to = documentPath(String(row.type), String(row.documentId));
          const label = String(row.number ?? '');
          return to ? (
            <Link
              to={to}
              className='inline-flex font-medium text-primary pointer-coarse:min-h-11 pointer-coarse:items-center underline-offset-2 hover:underline focus-visible:underline'
              data-slot='purchasing-report-open'
            >
              {label}
            </Link>
          ) : (
            label
          );
        },
        fit: 150,
        min: 120,
      },
      {
        key: 'type',
        header: t('purchasingReports.itemHistory.detail.type'),
        cell: (row) =>
          t(`purchasingReports.itemHistory.detail.types.${String(row.type)}`, {
            defaultValue: String(row.type ?? ''),
          }),
        fit: 130,
        min: 100,
      },
    ],
    [t, language, cheaper],
  );
  return (
    <RouteDrawer
      title={name || t('purchasingReports.itemHistory.title')}
      description={t('purchasingReports.itemHistory.detail.title')}
      resizeKey='purchasing.reports.itemPurchases'
      // The price per purchase is what it is opened for: wide enough for every column without scrolling sideways.
      className={DRAWER_WIDTH.record}
    >
      <div
        className='flex flex-col gap-3 p-4 sm:p-6'
        data-slot='item-purchases'
      >
        {lowest !== null && highest !== null ? (
          <p className='text-sm text-muted-foreground'>
            {t('purchasingReports.itemHistory.detail.range', {
              low: figure(Number(lowest), language, 2),
              high: figure(Number(highest), language, 2),
            })}
          </p>
        ) : null}
        {cheaper ? (
          <p
            className='text-sm text-tone-green-foreground'
            data-slot='item-purchases-cheaper'
          >
            {t('purchasingReports.itemHistory.detail.cheaper', {
              supplier: cheaper,
            })}
          </p>
        ) : null}
        {read.loading && !rows.length ? (
          <Skeleton className='h-48 w-full' />
        ) : (
          <ReportTable<ReportRow>
            tableId='purchasing.reports.itemPurchases'
            columns={columns}
            rows={rows}
            rowKey={(row, index) => `${row.id}:${index}`}
            hasTotal={false}
          />
        )}
        {read.hasMore ? (
          <Button
            type='button'
            variant='outline'
            size='sm'
            disabled={read.loadingMore}
            onClick={() => void read.loadMore()}
            className='self-start pointer-coarse:min-h-11'
          >
            {t('purchasingReports.common.more')}
          </Button>
        ) : null}
      </div>
    </RouteDrawer>
  );
}
