import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef, Row as TableRow } from '@tanstack/react-table';
import { Sigma } from 'lucide-react';
import { useCallback, useMemo, type ReactElement } from 'react';
import { cn } from 'cn';

import { DataTable, type DataTableLine } from '#components/data-table';
import { Alert, AlertDescription, AlertTitle } from '#components/ui/alert';

import { PrintButton } from './print-button.js';
import {
  ReportCard,
  ReportFrame,
  ReportPicker,
  ReportRange,
  ReportState,
} from './report-bar.js';
import {
  figure,
  monthStart,
  signed,
  today,
  useReportParams,
  useStockReport,
  type Account,
} from './model.js';
import { useFeatureOff } from '#lib/features';

/**
 * Bảng tổng hợp chi tiết vật liệu, dụng cụ, sản phẩm, hàng hoá (S11-DN of TT99, S07-DNN of TT133; docs/design/kho-ui.md, mục 5): one row an
 * item, the opening, in, out and closing values, and under it the check against the general ledger the circular asks for.
 */
interface Row {
  readonly itemCode: string;
  readonly number: string | null;
  readonly name: string | null;
  readonly opening: number;
  readonly inValue: number;
  readonly outValue: number;
  readonly closing: number;
}

type Figures = {
  readonly opening: number;
  readonly debit: number;
  readonly credit: number;
  readonly closing: number;
};

interface Summary {
  readonly framework: string;
  readonly perpetual: boolean;
  readonly account: Account | null;
  readonly rows: readonly Row[];
  readonly totals: {
    readonly opening: number;
    readonly inValue: number;
    readonly outValue: number;
    readonly closing: number;
  };
  readonly check: (Figures & { readonly differences: Figures }) | null;
  readonly truncated: boolean;
}

const KEYS = ['opening', 'debit', 'credit', 'closing'] as const;

export function StockSummaryPage(): ReactElement {
  const { t, i18n } = useTranslation();
  // Kế toán off: no contra account, no account lines, no check against the ledger (tat-phan-he-kiem-ke 2.24, 2.25, 2.27).
  const noAccounting = useFeatureOff('accounting');
  const language = i18n.language;
  const defaults = useMemo(
    () => ({ from: monthStart(), to: today(), account: '', warehouse: '' }),
    [],
  );
  const { params, set } = useReportParams(defaults);
  const report = useStockReport<Summary>('summary', params);
  const data = report.data;

  const columns = useMemo<ColumnDef<Row>[]>(() => {
    const head = (key: string): string => t(`stockReports.summary.${key}`);
    // A period company's issue and closing figures are provisional until the close (k1-phuong-phap 4.8): the heading says so.
    const named = (id: string): string =>
      data && !data.perpetual && (id === 'outValue' || id === 'closing')
        ? `${head(id)} (${t('stockReports.book.estimated')})`
        : head(id);
    const money = (
      id: 'opening' | 'inValue' | 'outValue' | 'closing',
    ): ColumnDef<Row> => ({
      id,
      accessorFn: (row) => row[id],
      header: named(id),
      meta: { label: named(id), align: 'end', fitWidth: 140, minWidth: 110 },
      cell: ({ row }) => (
        <span className='block text-right tabular-nums'>
          {figure(row.original[id], language)}
        </span>
      ),
    });
    return [
      {
        id: 'code',
        accessorFn: (row) => row.number ?? row.itemCode,
        header: head('code'),
        meta: { label: head('code'), fitWidth: 130, minWidth: 100 },
        cell: ({ row }) => row.original.number ?? row.original.itemCode,
      },
      {
        id: 'name',
        accessorFn: (row) => row.name ?? '',
        header: head('name'),
        meta: { label: head('name'), fitWidth: 280, minWidth: 200, wrap: true },
        cell: ({ row }) => (
          <span className='min-w-0 break-words whitespace-normal'>
            {row.original.name}
          </span>
        ),
      },
      money('opening'),
      money('inValue'),
      money('outValue'),
      money('closing'),
    ];
  }, [t, language, data]);

  const renderCard = useCallback(
    (tableRow: TableRow<Row>) => {
      const row = tableRow.original;
      return (
        <ReportCard
          slot='stock-summary-row'
          title={row.name ?? ''}
          aside={row.number ?? row.itemCode}
          fields={[
            {
              label: t('stockReports.summary.opening'),
              value: figure(row.opening, language),
            },
            {
              label: t('stockReports.summary.inValue'),
              value: figure(row.inValue, language),
            },
            {
              label: t('stockReports.summary.outValue'),
              value: figure(row.outValue, language),
            },
            {
              label: t('stockReports.summary.closing'),
              value: figure(row.closing, language),
            },
          ]}
        />
      );
    },
    [t, language],
  );

  const bottom = useMemo<DataTableLine[]>(
    () =>
      data
        ? [
            {
              key: 'total',
              tone: 'grand',
              label: t('stockReports.common.total'),
              cells: {
                opening: figure(data.totals.opening, language),
                inValue: figure(data.totals.inValue, language),
                outValue: figure(data.totals.outValue, language),
                closing: figure(data.totals.closing, language),
              },
            },
          ]
        : [],
    [data, t, language],
  );

  const check = data?.check;
  const off =
    check !== null &&
    check !== undefined &&
    Object.values(check.differences).some((value) => Math.abs(value) >= 1);

  return (
    <ReportFrame
      title={t('stockReports.summary.title')}
      icon={Sigma}
      reportKey='summary'
      params={params}
      actions={
        <PrintButton
          report='summary'
          framework={data?.framework}
          params={params}
          label={t('stockReports.print.summaryTitle')}
        />
      }
      filters={
        <>
          <ReportRange
            from={params.from}
            to={params.to}
            onChange={(from, to) => set({ from, to })}
          />
          <ReportPicker
            kind='account'
            value={params.account}
            onChange={(account) => set({ account })}
          />
          <ReportPicker
            kind='warehouse'
            value={params.warehouse}
            onChange={(warehouse) => set({ warehouse })}
          />
        </>
      }
    >
      <ReportState
        loading={report.loading && !data}
        error={report.error}
        retry={report.retry}
      >
        {data ? (
          <>
            {!data.perpetual ? (
              <p className='text-sm text-muted-foreground'>
                {t('stockReports.book.periodicNote')}
              </p>
            ) : null}
            {data.truncated ? (
              <p className='text-sm text-muted-foreground'>
                {t('stockReports.common.truncated')}
              </p>
            ) : null}
            {data.rows.length === 0 ? (
              <p className='text-sm text-muted-foreground'>
                {t('stockReports.common.empty')}
              </p>
            ) : (
              <DataTable
                tableId='stock.reports.summary'
                columns={columns}
                data={data.rows}
                pagination={false}
                showSelectedCount={false}
                getRowId={(row) => row.itemCode}
                getColumnLabel={(column) =>
                  column.columnDef.meta?.label ?? column.id
                }
                actionsColumnId={null}
                bottomLines={bottom}
                renderCard={renderCard}
              />
            )}
            {check && data.account && data.perpetual && !noAccounting ? (
              <Alert
                data-slot='stock-summary-check'
                variant={off ? 'destructive' : 'default'}
              >
                <AlertTitle>
                  {t(
                    off
                      ? 'stockReports.summary.checkDiff'
                      : 'stockReports.summary.checkOk',
                    { account: data.account.number ?? data.account.name ?? '' },
                  )}
                </AlertTitle>
                <AlertDescription>
                  <dl className='grid grid-cols-[auto_repeat(4,minmax(0,1fr))] gap-x-4 gap-y-1 text-sm tabular-nums'>
                    <dt />
                    {KEYS.map((key) => (
                      <dd
                        key={key}
                        className='text-right text-muted-foreground'
                      >
                        {t(`stockReports.summary.${key}`)}
                      </dd>
                    ))}
                    <dt>{t('stockReports.summary.glFigure')}</dt>
                    {KEYS.map((key) => (
                      <dd key={key} className='text-right'>
                        {figure(check[key], language)}
                      </dd>
                    ))}
                    <dt>{t('stockReports.summary.difference')}</dt>
                    {KEYS.map((key) => (
                      <dd
                        key={key}
                        className={cn(
                          'text-right',
                          Math.abs(check.differences[key]) >= 1 &&
                            'text-destructive',
                        )}
                      >
                        {signed(check.differences[key], language)}
                      </dd>
                    ))}
                  </dl>
                </AlertDescription>
              </Alert>
            ) : null}
          </>
        ) : null}
      </ReportState>
    </ReportFrame>
  );
}

export default StockSummaryPage;
