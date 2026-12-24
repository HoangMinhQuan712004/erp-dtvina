import { useTranslation } from '@nocobase/i18n/client';
import { Layers3Icon } from 'lucide-react';
import { useMemo, type ReactElement } from 'react';
import { Link, useResolvedPath } from 'react-router';

import type { ReportFilter } from '#components/accounting-report/filter-bar';
import { SelectField } from '#components/accounting-report/filters';
import { useReportFormat } from '#components/accounting-report/format';
import {
  ReportTable,
  type ReportColumn,
} from '#components/accounting-report/report-table';
import {
  ReportPage,
  ReportState,
} from '#components/accounting-report/report-frame';
import { useReportExport } from '#components/accounting-report/report-hooks';
import { ReportToolbar } from '#components/accounting-report/report-toolbar';
import { ledgerQuery } from '../financial/model.js';
import {
  useFinancialRead,
  useFiscalYears,
} from '../financial/use-financial.js';

import {
  analysisBookBody,
  ledgerFilterOf,
  useAnalysisBook,
  useAnalysisPeriod,
  useDimensionChoices,
  withFilters,
} from './analysis-shared.js';
import { useUrlParams } from './use-url-params.js';

interface Row {
  readonly account: string;
  readonly accountNumber: string | null;
  readonly name: string;
  readonly indent: number;
  readonly isGroup: boolean;
  readonly values: Readonly<Record<string, number>>;
  readonly total: number;
}

interface Result {
  readonly from: string;
  readonly to: string;
  readonly dimension: string;
  readonly columns: readonly { key: string; label: string }[];
  readonly rows: readonly Row[];
  readonly total: Readonly<Record<string, number>>;
}

/**
 * R13, "Số dư theo chiều" (ERPNext `dimension_wise_accounts_balance_report`): the account tree with a column for each value of the
 * dimension chosen and one for the total, debit minus credit. A figure opens the general ledger of that account, value and period.
 */
export function DimensionBalancePage(): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const url = useUrlParams();
  const { years, current } = useFiscalYears();
  const choices = useDimensionChoices();
  const here = useResolvedPath('.').pathname;
  const ledger = here.replace(/\/[^/]+\/?$/u, '/general-ledger');

  const period = useAnalysisPeriod(url, years, current);
  const fiscalYear = period.fiscalYear;
  const dimension = url.text('dimension') || 'costCenter';
  const chosen =
    choices.find((choice) => choice.value === dimension) ?? choices[0];
  const periodKey = JSON.stringify(period.body);
  const bookKey = JSON.stringify(analysisBookBody(url, false));
  const body = useMemo(
    () =>
      fiscalYear
        ? {
            fiscalYear,
            dimension,
            ...(JSON.parse(periodKey) as Record<string, string>),
            ...(JSON.parse(bookKey) as Record<string, string>),
          }
        : null,
    [fiscalYear, dimension, periodKey, bookKey],
  );
  const read = useFinancialRead<Result>(
    'accounting/reports/dimensionBalance',
    body,
  );
  const book = useAnalysisBook(url, read.failure?.reason, false);
  const result = read.data;
  const raw = dimension.startsWith('dimension');

  const columns = useMemo<ReportColumn<Row>[]>(() => {
    const out: ReportColumn<Row>[] = [
      {
        key: 'account',
        header: t('analysis.col.account'),
        title: true,
        fit: 280,
        min: 200,
        total: t('analysis.total'),
        cell: (row) => (
          <span
            style={{ paddingInlineStart: `${row.indent * 12}px` }}
            className={row.isGroup ? 'font-semibold' : undefined}
          >
            {[row.accountNumber, row.name].filter(Boolean).join(' ')}
          </span>
        ),
      },
    ];
    // The total and the account stay; the values of the dimension leave from the last when the place is narrow.
    for (const [position, column] of (result?.columns ?? []).entries()) {
      out.push({
        key: `v:${column.key}`,
        hideRank: position + 1,
        header: raw
          ? `${chosen?.label ?? ''} ${column.label}`.trim()
          : column.label,
        align: 'end',
        total: format.money(result?.total[column.key] ?? 0),
        cell: (row) => {
          const value = row.values[column.key] ?? 0;
          if (!value) return '';
          const text = format.money(value);
          if (row.isGroup) return text;
          return (
            <Link
              to={`${ledger}?${withFilters(
                ledgerQuery({
                  accounts: [row.account],
                  from: result!.from,
                  to: result!.to,
                }),
                ledgerFilterOf(dimension, column.key),
              )}`}
              className='inline-flex pointer-coarse:min-h-11 items-start pointer-coarse:py-2.5 in-data-[slot=table-cell]:pointer-coarse:-my-2.5 underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring'
            >
              {text}
            </Link>
          );
        },
      });
    }
    out.push({
      key: 'total',
      header: t('analysis.col.total'),
      align: 'end',
      total: format.money(
        Object.values(result?.total ?? {}).reduce((sum, n) => sum + n, 0),
      ),
      cell: (row) => (
        <span className='font-semibold'>
          {row.total ? format.money(row.total) : ''}
        </span>
      ),
    });
    return out;
  }, [result, t, format, raw, chosen, ledger, dimension]);

  const secondary: ReportFilter[] = [...book.filters];

  // The ⋯ menu ("In", "Xuất"): an account tree with a column for each value of the dimension.
  const exporter = useReportExport(
    'dimensionBalance',
    read.status === 'ready' ? body : null,
    t('analysis.dimensionBalance.title'),
    { refresh: read.retry, tree: true },
  );
  return (
    <ReportPage
      title={t('analysis.dimensionBalance.title')}
      icon={Layers3Icon}
      exporting={exporter.button}
      filterBar={
        <ReportToolbar
          reportKey='accounting.reports.dimensionBalance'
          main={
            <div className='flex min-w-0 flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center'>
              {period.main}
              <SelectField
                named
                search
                label={t('analysis.filters.dimension')}
                value={dimension}
                options={choices.map((choice) => ({
                  value: choice.value,
                  label: choice.label,
                }))}
                onChange={(value) =>
                  url.set({ dimension: value === 'costCenter' ? '' : value })
                }
                className='sm:w-64'
              />
            </div>
          }
          filters={secondary}
          filtered={period.changed || dimension !== 'costCenter' || book.on}
          onClear={url.clear}
        />
      }
    >
      <div data-slot='analysis-body' className='flex min-w-0 flex-col gap-3'>
        <ReportState
          report={read}
          showing={Boolean(result)}
          empty={read.status === 'ready' && (result?.rows.length ?? 0) === 0}
          emptyTitle={t('analysis.dimensionBalance.emptyTitle')}
        >
          {result ? (
            <ReportTable
              tableId='accounting.reports.dimensionBalance'
              columns={columns}
              rows={result.rows}
              rowKey={(row) => row.account}
              rowData={(row) => ({ account: row.accountNumber ?? '' })}
              cardSkip={(row, column) =>
                column.key.startsWith('v:') && !row.values[column.key.slice(2)]
              }
            />
          ) : null}
        </ReportState>
      </div>
      {exporter.dialog}
    </ReportPage>
  );
}
