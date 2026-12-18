import { useTranslation } from '@nocobase/i18n/client';
import {
  ClipboardList,
  FileClock,
  Scale,
  ShoppingBasket,
  type LucideIcon,
} from 'lucide-react';
import { useMemo, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import {
  ReportTable,
  type ReportColumn,
} from '#components/accounting-report/report-table';
import { Button } from '#components/ui/button';
import { Toggle } from '#components/ui/toggle';
import { Skeleton } from '#components/ui/skeleton';
import { EmptyState } from '#components/empty-state';
import { ReportState } from '../../stock/reports/report-bar.js';

import {
  ReportChoice,
  ReportFrame,
  ReportPicker,
  ReportRange,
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
 * Four of the six reports are a flat list of lines under filters: "Đơn mua còn thiếu", "Yêu cầu còn phải đặt và nhận", "Hàng nhận chưa
 * có hoá đơn" and "So sánh báo giá". One page draws them all from a description of the report (its filters and columns); the
 * table is the shared `ReportTable` (heads that stick, columns a person resizes and hides, a phone card). A price column is
 * left out when the server sent `null` for every row (a person without the price group); the document number opens the document.
 */
type ListReport =
  'openOrders' | 'openRequests' | 'unbilledReceipts' | 'quotationComparison';

interface Description {
  readonly icon: LucideIcon;
  /** The filters that stand in the row and the ones under "Lọc". */
  readonly row: readonly string[];
  readonly more: readonly string[];
  readonly defaults: Readonly<Record<string, string>>;
  readonly type: string;
  readonly idKey: string;
}

const DESCRIPTIONS: Readonly<Record<ListReport, Description>> = {
  openOrders: {
    icon: ShoppingBasket,
    row: ['range', 'supplier', 'item', 'warehouse'],
    more: ['itemGroup'],
    defaults: {
      from: '',
      to: '',
      supplier: '',
      item: '',
      itemGroup: '',
      warehouse: '',
      onlyLate: '',
    },
    type: 'purchaseOrder',
    idKey: 'orderId',
  },
  openRequests: {
    icon: ClipboardList,
    row: ['range', 'item', 'warehouse', 'purpose'],
    more: ['itemGroup'],
    defaults: {
      from: '',
      to: '',
      item: '',
      itemGroup: '',
      warehouse: '',
      purpose: '',
    },
    type: 'materialRequest',
    idKey: 'requestId',
  },
  unbilledReceipts: {
    icon: FileClock,
    row: ['to', 'supplier', 'item', 'warehouse'],
    more: ['itemGroup'],
    defaults: {
      from: '',
      to: '',
      supplier: '',
      item: '',
      itemGroup: '',
      warehouse: '',
    },
    type: 'purchaseReceipt',
    idKey: 'voucherId',
  },
  quotationComparison: {
    icon: Scale,
    row: ['item', 'supplier'],
    more: ['itemGroup'],
    defaults: { item: '', supplier: '', itemGroup: '' },
    type: 'supplierQuotation',
    idKey: 'quotationId',
  },
};

const PURPOSES = ['purchase', 'transfer', 'issue'] as const;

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

function ListReportPage({
  report,
}: {
  readonly report: ListReport;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const own = DESCRIPTIONS[report];
  const defaults = useMemo(() => own.defaults, [own]);
  const { params, set, clear } = useReportParams(report, defaults);
  const read = useBuyingReport(report, params);
  const data = read.data;
  const rows = read.rows;

  const heads = (key: string): string =>
    t(`purchasingReports.${report}.cols.${key}`);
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
  const qty = (key: string, danger = false): ReportColumn<ReportRow> => ({
    key,
    header: heads(key),
    align: 'end',
    cell: (row) =>
      row[key] === null || row[key] === undefined ? (
        ''
      ) : (
        <span
          className={cn(
            danger && Number(row[key]) > 0 && 'font-medium text-destructive',
          )}
        >
          {figure(Number(row[key]), language, 4)}
        </span>
      ),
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
  const number = (title = false): ReportColumn<ReportRow> => ({
    key: 'number',
    header: heads('number'),
    title,
    cell: (row) => {
      const to = documentPath(own.type, String(row[own.idKey] ?? ''));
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
  });
  const item: ReportColumn<ReportRow> = {
    key: 'item',
    header: heads('item'),
    cell: (row) => <ItemCell row={row} />,
    sort: (row) => String(row.itemName ?? ''),
    fit: 240,
    min: 160,
  };

  const columns: readonly ReportColumn<ReportRow>[] = useMemo(() => {
    if (report === 'openOrders')
      return [
        number(true),
        text('supplierName'),
        day('date'),
        day('scheduleDate'),
        item,
        text('warehouseName'),
        text('uomName', false),
        qty('qty'),
        qty('receivedQty'),
        qty('toReceiveQty'),
        qty('invoicedQty'),
        qty('toInvoiceQty'),
        qty('daysLate', true),
        money('openValue'),
      ];
    if (report === 'openRequests')
      return [
        number(true),
        {
          key: 'purpose',
          header: heads('purpose'),
          cell: (row: ReportRow) =>
            t(`purchasingReports.purposes.${String(row.purpose)}`, {
              defaultValue: String(row.purpose ?? ''),
            }),
          fit: 140,
        },
        day('date'),
        day('scheduleDate'),
        item,
        text('warehouseName'),
        text('uomName', false),
        qty('qty'),
        qty('orderedQty'),
        qty('toOrderQty', true),
        qty('receivedQty'),
        qty('toReceiveQty'),
        {
          key: 'late',
          header: heads('late'),
          cell: (row: ReportRow) =>
            row.late ? (
              <span className='font-medium text-destructive'>
                {t('purchasingReports.common.late')}
              </span>
            ) : (
              ''
            ),
          fit: 90,
        },
      ];
    if (report === 'unbilledReceipts')
      return [
        number(true),
        text('supplierName'),
        day('date'),
        qty('daysWaiting'),
        item,
        text('warehouseName'),
        text('uomName', false),
        qty('qty'),
        qty('returnedQty'),
        qty('invoicedQty'),
        qty('waitingQty'),
        money('amount'),
      ];
    return [
      item,
      number(),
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
  }, [report, data, language, t]);

  const pickers: Record<string, ReactNode> = {
    range: (
      <ReportRange
        key='range'
        from={params.from ?? ''}
        to={params.to ?? ''}
        onChange={(from, to) => set({ from, to })}
      />
    ),
    to: (
      <ReportRange
        key='to'
        from={params.from ?? ''}
        to={params.to ?? ''}
        onChange={(from, to) => set({ from, to })}
      />
    ),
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
    warehouse: (
      <ReportPicker
        key='warehouse'
        kind='warehouse'
        value={params.warehouse ?? ''}
        onChange={(warehouse) => set({ warehouse })}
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
    purpose: (
      <ReportChoice
        key='purpose'
        slot='purchasing-report-purpose'
        label={t('purchasingReports.common.purpose')}
        value={params.purpose || 'purchase'}
        options={PURPOSES.map((purpose) => ({
          value: purpose,
          label: t(`purchasingReports.purposes.${purpose}`),
        }))}
        onChange={(purpose) =>
          set({ purpose: purpose === 'purchase' ? '' : purpose })
        }
      />
    ),
  };
  const moreCount = own.more.filter((key) => params[key]).length;
  const filtered = Object.entries(params).some(
    ([key, value]) => value !== '' && value !== defaults[key],
  );
  const title = t(`purchasingReports.${report}.title`);

  return (
    <ReportFrame
      report={report}
      title={title}
      icon={own.icon}
      params={params}
      onRefresh={read.retry}
      filters={own.row.map((key) => pickers[key])}
      more={
        own.more.length ? (
          <div className='flex flex-col gap-3'>
            {own.more.map((key) => pickers[key])}
          </div>
        ) : undefined
      }
      moreCount={moreCount}
      inline={
        report === 'openOrders' ? (
          <Toggle
            variant='outline'
            pressed={params.onlyLate === 'true'}
            onPressedChange={(on) => set({ onlyLate: on ? 'true' : '' })}
            aria-label={t('purchasingReports.openOrders.onlyLate')}
            data-slot='purchasing-report-late'
            className='pointer-coarse:min-h-11'
          >
            {t('purchasingReports.openOrders.onlyLate')}
          </Toggle>
        ) : undefined
      }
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
                icon={own.icon}
                tone='blue'
                {...(filtered
                  ? {
                      variant: 'filtered' as const,
                      description: t('purchasingReports.common.emptyFiltered'),
                      onClearFilters: clear,
                    }
                  : {
                      title: t(`purchasingReports.${report}.emptyTitle`),
                      description: t(`purchasingReports.${report}.emptyText`),
                    })}
              />
            ) : (
              <>
                <ReportTable<ReportRow>
                  tableId={`purchasing.reports.${report}`}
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

export const OpenOrdersPage = (): ReactElement => (
  <ListReportPage report='openOrders' />
);
export const OpenRequestsPage = (): ReactElement => (
  <ListReportPage report='openRequests' />
);
export const UnbilledReceiptsPage = (): ReactElement => (
  <ListReportPage report='unbilledReceipts' />
);
export const QuotationComparisonPage = (): ReactElement => (
  <ListReportPage report='quotationComparison' />
);
