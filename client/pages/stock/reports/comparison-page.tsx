import { useTranslation } from '@nocobase/i18n/client';
import type {
  ColumnDef,
  OnChangeFn,
  PaginationState,
  Row as TableRow,
} from '@tanstack/react-table';
import { Scale } from 'lucide-react';
import { useCallback, useMemo, type ReactElement } from 'react';
import { useNavigate } from 'react-router';
import { cn } from 'cn';

import { DataTable } from '#components/data-table';
import { DatePicker } from '#components/date-picker';
import { Alert, AlertTitle } from '#components/ui/alert';
import { dayText } from '#lib/day-text';

import {
  ReportCard,
  ReportFrame,
  ReportPicker,
  ReportState,
} from './report-bar.js';
import {
  figure,
  signed,
  today,
  useReportParams,
  useStockReport,
  voucherPath,
  type Account,
} from './model.js';

/**
 * Giá trị kho so với sổ cái (docs/design/kho-ui.md, mục 5; ERPNext `stock_and_account_value_comparison`): per stock account the value the
 * stock holds against the general ledger, and the vouchers where the two differ. It only reports; the fix is made on the voucher itself.
 */
interface Row {
  readonly kind: 'stock' | 'ledger';
  readonly voucherType: string;
  readonly voucherNo: string;
  readonly number: string | null;
  readonly date: string | null;
  readonly stockValue: number;
  readonly accountValue: number;
  readonly difference: number;
}

interface Comparison {
  readonly available: boolean;
  readonly reason?: 'periodic';
  readonly asOf: string;
  readonly byAccount: readonly {
    readonly account: Account;
    readonly stockValue: number;
    readonly glBalance: number;
    readonly difference: number;
  }[];
  readonly rows: readonly Row[];
  readonly total: number;
  readonly truncated: boolean;
}

const SIZES = [25, 50, 100] as const;

export function StockComparisonPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const language = i18n.language;
  const defaults = useMemo(
    () => ({ asOf: today(), account: '', page: '1', size: '50' }),
    [],
  );
  const { params, set } = useReportParams(defaults);
  const size = Number(params.size) || 50;
  const page = Math.max(1, Number(params.page) || 1);
  const report = useStockReport<Comparison>('comparison', {
    asOf: params.asOf,
    account: params.account,
    offset: String((page - 1) * size),
    limit: String(size),
  });
  const data = report.data;

  const columns = useMemo<ColumnDef<Row>[]>(() => {
    const head = (key: string): string => t(`stockReports.comparison.${key}`);
    const money = (
      id: 'stockValue' | 'accountValue' | 'difference',
    ): ColumnDef<Row> => ({
      id,
      accessorFn: (row) => row[id],
      header: head(id),
      meta: { label: head(id), align: 'end', fitWidth: 140, minWidth: 110 },
      cell: ({ row }) => (
        <span
          className={cn(
            'block text-right tabular-nums',
            id === 'difference' && 'font-medium text-destructive',
          )}
        >
          {id === 'difference'
            ? signed(row.original[id], language)
            : figure(row.original[id], language)}
        </span>
      ),
    });
    return [
      {
        id: 'voucher',
        accessorFn: (row) => row.number ?? row.voucherNo,
        header: head('voucher'),
        meta: {
          label: head('voucher'),
          fitWidth: 220,
          minWidth: 160,
          wrap: true,
        },
        cell: ({ row }) => (
          <span className='min-w-0 break-words whitespace-normal'>
            {row.original.number ?? row.original.voucherNo}
            <span className='block text-xs text-muted-foreground'>
              {t(
                row.original.kind === 'ledger'
                  ? 'stockReports.comparison.kindLedger'
                  : 'stockReports.comparison.kindStock',
              )}
            </span>
          </span>
        ),
      },
      {
        id: 'date',
        accessorFn: (row) => row.date ?? '',
        header: head('date'),
        meta: { label: head('date'), fitWidth: 110, minWidth: 95 },
        cell: ({ row }) =>
          row.original.date ? dayText(row.original.date) : '',
      },
      money('stockValue'),
      money('accountValue'),
      money('difference'),
    ];
  }, [t, language]);

  const renderCard = useCallback(
    (tableRow: TableRow<Row>) => {
      const row = tableRow.original;
      return (
        <ReportCard
          slot='stock-comparison-row'
          title={row.number ?? row.voucherNo}
          aside={row.date ? dayText(row.date) : undefined}
          note={t(
            row.kind === 'ledger'
              ? 'stockReports.comparison.kindLedger'
              : 'stockReports.comparison.kindStock',
          )}
          fields={[
            {
              label: t('stockReports.comparison.stockValue'),
              value: figure(row.stockValue, language),
            },
            {
              label: t('stockReports.comparison.accountValue'),
              value: figure(row.accountValue, language),
            },
            {
              label: t('stockReports.comparison.difference'),
              value: signed(row.difference, language),
              danger: true,
            },
          ]}
          to={voucherPath(row.voucherType, row.voucherNo)}
        />
      );
    },
    [t, language],
  );

  const paginationState: PaginationState = {
    pageIndex: page - 1,
    pageSize: size,
  };
  const onPaginationChange = useCallback<OnChangeFn<PaginationState>>(
    (updater) => {
      const next =
        typeof updater === 'function' ? updater(paginationState) : updater;
      if (next.pageSize !== size) set({ size: String(next.pageSize) });
      else set({ page: String(next.pageIndex + 1) });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- built from `page` and `size`
    [page, size, set],
  );

  return (
    <ReportFrame
      title={t('stockReports.comparison.title')}
      icon={Scale}
      reportKey='comparison'
      params={params}
      filters={
        <>
          <DatePicker
            className='w-full sm:w-44'
            label={t('stockReports.comparison.asOf')}
            value={params.asOf}
            onChange={(asOf) => set({ asOf })}
          />
          <ReportPicker
            kind='account'
            value={params.account}
            onChange={(account) => set({ account })}
          />
        </>
      }
    >
      <ReportState
        loading={report.loading && !data}
        error={report.error}
        retry={report.retry}
      >
        {data && !data.available ? (
          <Alert>
            <AlertTitle>{t('stockReports.comparison.periodic')}</AlertTitle>
          </Alert>
        ) : data ? (
          <>
            <section
              data-slot='stock-comparison-accounts'
              aria-label={t('stockReports.comparison.byAccount')}
              className='grid gap-2'
            >
              {data.byAccount.map((line) => (
                <div
                  key={line.account.id}
                  className='flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 rounded-lg border px-4 py-2 text-sm'
                >
                  <span className='font-medium'>
                    {line.account.number} {line.account.name}
                  </span>
                  <span className='tabular-nums text-muted-foreground'>
                    {t('stockReports.comparison.stockValue')}:{' '}
                    {figure(line.stockValue, language)}
                    {', '}
                    {t('stockReports.comparison.accountValue')}:{' '}
                    {figure(line.glBalance, language)}
                    {', '}
                    <span
                      className={cn(
                        'font-medium',
                        Math.abs(line.difference) >= 1 && 'text-destructive',
                      )}
                    >
                      {t('stockReports.comparison.difference')}:{' '}
                      {signed(line.difference, language)}
                    </span>
                  </span>
                </div>
              ))}
            </section>
            {data.rows.length === 0 ? (
              <p className='text-sm text-muted-foreground'>
                {t('stockReports.comparison.balanced')}
              </p>
            ) : (
              <DataTable
                tableId='stock.reports.comparison'
                columns={columns}
                data={data.rows}
                manualPagination
                numberedPages
                rowCount={data.total}
                paginationState={paginationState}
                onPaginationChange={onPaginationChange}
                pageSizeOptions={SIZES}
                showSelectedCount={false}
                getRowId={(row) => `${row.voucherType}-${row.voucherNo}`}
                getColumnLabel={(column) =>
                  column.columnDef.meta?.label ?? column.id
                }
                actionsColumnId={null}
                renderCard={renderCard}
                rowClickable={(row) =>
                  voucherPath(
                    row.original.voucherType,
                    row.original.voucherNo,
                  ) !== undefined
                }
                onRowClick={(row) => {
                  const path = voucherPath(
                    row.original.voucherType,
                    row.original.voucherNo,
                  );
                  if (path) void navigate(path);
                }}
              />
            )}
          </>
        ) : null}
      </ReportState>
    </ReportFrame>
  );
}

export default StockComparisonPage;
