import { useTranslation } from '@nocobase/i18n/client';
import { ChartColumn } from 'lucide-react';
import { useMemo, type ReactElement } from 'react';

import {
  ReportTable,
  type ReportColumn,
} from '#components/accounting-report/report-table';
import { EmptyState } from '#components/empty-state';
import { SegmentedButtons } from '#components/segmented-buttons';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { useFeatureOff } from '#lib/features';
import { ReportState } from '../../stock/reports/report-bar.js';

import {
  ReportChoice,
  ReportFrame,
  ReportPicker,
  ReportRange,
} from './frame.js';
import {
  figure,
  useBuyingReport,
  useReportParams,
  yearStart,
  today,
  columnKey,
  periodLabel,
  type ReportRow,
} from './model.js';

type DocType = 'purchaseOrder' | 'purchaseReceipt' | 'purchaseInvoice';
type Measure = 'value' | 'qty';
type By = 'supplier' | 'supplierGroup' | 'item' | 'itemGroup';
type Period = 'month' | 'quarter' | 'year';

const BY: readonly By[] = ['supplier', 'supplierGroup', 'item', 'itemGroup'];

/**
 * "Phân tích mua theo kỳ" (ERPNext's Purchase Analytics): pick the document, money or quantity, what a row is and the length of the
 * period. The table has one column a period, scrolling sideways, and the name column stays where it is.
 */
export default function AnalysisPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const noGroups = useFeatureOff('itemGroup');
  const defaults = useMemo(
    () => ({
      from: yearStart(),
      to: today(),
      docType: 'purchaseInvoice',
      measure: 'value',
      by: 'supplier',
      period: 'month',
      supplier: '',
      item: '',
      itemGroup: '',
    }),
    [],
  );
  const { params, set, clear } = useReportParams('analysis', defaults);
  const read = useBuyingReport('analysis', params);
  const data = read.data;
  const rows = read.rows;
  const periods = useMemo(() => (data?.columns ?? []).map(columnKey), [data]);
  const qty = params.measure === 'qty';
  const digits = qty ? 4 : 0;

  const columns = useMemo<readonly ReportColumn<ReportRow>[]>(
    () => [
      {
        key: 'label',
        header: t(`purchasingReports.analysis.rows.${params.by}`),
        title: true,
        cell: (row) => String(row.label ?? ''),
        sort: (row) => String(row.label ?? ''),
        total: t('purchasingReports.common.total'),
        fit: 240,
        min: 180,
        pinned: true,
      },
      ...periods.map((period): ReportColumn<ReportRow> => ({
        key: period,
        header: periodLabel(period),
        align: 'end',
        cell: (row) => {
          const value = (row.amounts as Record<string, number> | null)?.[
            period
          ];
          return value === undefined || value === null ? (
            <span className='text-muted-foreground'>{'—'}</span>
          ) : (
            figure(value, language, digits)
          );
        },
        sort: (row) =>
          (row.amounts as Record<string, number> | null)?.[period] ?? null,
        total:
          data?.totals[period] === null || data?.totals[period] === undefined
            ? undefined
            : figure(Number(data.totals[period]), language, digits),
        fit: 130,
        min: 110,
      })),
      {
        key: 'documents',
        header: t('purchasingReports.analysis.documents'),
        align: 'end',
        cell: (row) => figure(Number(row.documents ?? 0), language),
        sort: (row) => Number(row.documents ?? 0),
        total:
          data?.totals.documents === null ||
          data?.totals.documents === undefined
            ? undefined
            : figure(Number(data.totals.documents), language),
        fit: 110,
        min: 90,
      },
      {
        key: 'total',
        header: t('purchasingReports.analysis.total'),
        align: 'end',
        cell: (row) =>
          row.total === null || row.total === undefined ? (
            ''
          ) : (
            <span className='font-medium'>
              {figure(Number(row.total), language, digits)}
            </span>
          ),
        sort: (row) => (row.total === null ? null : Number(row.total)),
        empty: (row) => row.total === null || row.total === undefined,
        total:
          data?.totals.total === null || data?.totals.total === undefined
            ? undefined
            : figure(Number(data.totals.total), language, digits),
        fit: 150,
        min: 120,
      },
    ],
    [t, language, periods, params.by, digits, data],
  );
  const filtered =
    Boolean(params.supplier || params.item || params.itemGroup) ||
    params.docType !== defaults.docType ||
    params.measure !== defaults.measure ||
    params.by !== defaults.by ||
    params.period !== defaults.period;

  const choice = <V extends string>(
    key: string,
    label: string,
    options: readonly V[],
    value: V,
  ): ReactElement => (
    <SegmentedButtons<V>
      ariaLabel={label}
      value={value}
      options={options.map((option) => ({
        value: option,
        label: t(`purchasingReports.analysis.${key}.${option}`),
      }))}
      onChange={(next) => set({ [key]: next })}
    />
  );

  return (
    <ReportFrame
      report='analysis'
      title={t('purchasingReports.analysis.title')}
      icon={ChartColumn}
      params={params}
      onRefresh={read.retry}
      filters={
        <>
          <ReportRange
            from={params.from}
            to={params.to}
            onChange={(from, to) => set({ from, to })}
          />
          <ReportChoice
            slot='purchasing-report-by'
            label={t('purchasingReports.analysis.rowsLabel')}
            value={params.by}
            options={BY.filter(
              (option) => !(noGroups && option === 'itemGroup'),
            ).map((option) => ({
              value: option,
              label: t(`purchasingReports.analysis.rows.${option}`),
            }))}
            onChange={(by) => set({ by })}
          />
          {choice<Period>(
            'period',
            t('purchasingReports.analysis.periodLabel'),
            ['month', 'quarter', 'year'],
            params.period as Period,
          )}
        </>
      }
      more={
        <div className='flex flex-col gap-3'>
          <ReportPicker
            kind='supplier'
            value={params.supplier}
            onChange={(supplier) => set({ supplier })}
          />
          <ReportPicker
            kind='item'
            value={params.item}
            onChange={(item) => set({ item })}
          />
          <ReportPicker
            kind='itemGroup'
            value={params.itemGroup}
            onChange={(itemGroup) => set({ itemGroup })}
          />
        </div>
      }
      moreCount={
        [params.supplier, params.item, params.itemGroup].filter(Boolean).length
      }
      inline={
        <>
          {choice<DocType>(
            'docType',
            t('purchasingReports.analysis.docTypeLabel'),
            ['purchaseOrder', 'purchaseReceipt', 'purchaseInvoice'],
            params.docType as DocType,
          )}
          {choice<Measure>(
            'measure',
            t('purchasingReports.analysis.measureLabel'),
            ['value', 'qty'],
            params.measure as Measure,
          )}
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
              icon={ChartColumn}
              tone='blue'
              {...(filtered
                ? {
                    variant: 'filtered' as const,
                    description: t('purchasingReports.common.emptyFiltered'),
                    onClearFilters: clear,
                  }
                : {
                    title: t('purchasingReports.analysis.emptyTitle'),
                    description: t('purchasingReports.analysis.emptyText'),
                  })}
            />
          ) : (
            <>
              {data.capped ? (
                <p className='text-sm text-muted-foreground'>
                  {t('purchasingReports.common.capped', {
                    count: figure(data.cap, language),
                  })}
                </p>
              ) : null}
              <ReportTable<ReportRow>
                tableId='purchasing.reports.analysis'
                columns={columns}
                rows={rows}
                rowKey={(row, index) => `${row.id}:${index}`}
                hasTotal={!read.hasMore && data.totals.total !== undefined}
                totalLabel={t('purchasingReports.common.total')}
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
          )
        ) : (
          <Skeleton className='h-64 w-full' />
        )}
      </ReportState>
    </ReportFrame>
  );
}
