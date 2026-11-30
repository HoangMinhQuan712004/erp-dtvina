import { useTranslation } from '@nocobase/i18n/client';
import { TrendingUpIcon } from 'lucide-react';
import { useMemo, type ReactElement } from 'react';

import {
  FilterChip,
  type ReportFilter,
} from '#components/accounting-report/filter-bar';
import {
  SelectField,
  SwitchFilter,
} from '#components/accounting-report/filters';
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
import {
  useFinancialRead,
  useFiscalYears,
} from '../financial/use-financial.js';

import {
  analysisBookBody,
  useAnalysisBook,
  useAnalysisPeriod,
  useDimensionChoices,
} from './analysis-shared.js';
import { useUrlParams } from './use-url-params.js';

interface Row {
  readonly key: string | null;
  readonly label: string;
  readonly parent: string | null;
  readonly indent: number;
  readonly income: number;
  readonly expense: number;
  readonly profit: number;
}

interface Result {
  readonly from: string;
  readonly to: string;
  readonly rows: readonly Row[];
  readonly total: {
    readonly income: number;
    readonly expense: number;
    readonly profit: number;
  };
}

/**
 * R14, "Khả năng sinh lời" (ERPNext `profitability_analysis`): income, expense and profit for each cost centre or project (or
 * dimension), the tree rolled up to its parent. Lines with no value are their own row, so the total agrees with the profit of B02.
 */
export function ProfitabilityPage(): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const url = useUrlParams();
  const { years, current } = useFiscalYears();
  const choices = useDimensionChoices();
  const period = useAnalysisPeriod(url, years, current);
  const fiscalYear = period.fiscalYear;
  const basedOn = url.text('basedOn') || 'costCenter';
  const showZero = url.flag('showZeroValues');
  const periodKey = JSON.stringify(period.body);
  const bookBody = analysisBookBody(url, true);
  const bookKey = JSON.stringify(bookBody);
  const body = useMemo(
    () =>
      fiscalYear
        ? {
            fiscalYear,
            basedOn,
            ...(showZero ? { showZeroValues: true } : {}),
            ...(JSON.parse(periodKey) as Record<string, string>),
            ...(JSON.parse(bookKey) as Record<string, string | boolean>),
          }
        : null,
    [fiscalYear, basedOn, showZero, periodKey, bookKey],
  );
  const read = useFinancialRead<Result>(
    'accounting/reports/profitability',
    body,
  );
  const book = useAnalysisBook(url, read.failure?.reason, true);
  const result = read.data;

  const columns: ReportColumn<Row>[] = [
    {
      key: 'label',
      header: choices.find((choice) => choice.value === basedOn)?.label ?? '',
      title: true,
      total: t('analysis.total'),
      cell: (row) => (
        <span
          style={{ paddingInlineStart: `${row.indent * 12}px` }}
          className={
            row.key === null ? 'italic text-muted-foreground' : undefined
          }
        >
          {row.key === null
            ? t('analysis.profitability.noDimension')
            : row.label}
        </span>
      ),
    },
    {
      key: 'income',
      header: t('analysis.profitability.income'),
      align: 'end',
      sort: (row) => row.income,
      total: result ? format.money(result.total.income) : '',
      cell: (row) => format.money(row.income),
    },
    {
      key: 'expense',
      header: t('analysis.profitability.expense'),
      align: 'end',
      sort: (row) => row.expense,
      total: result ? format.money(result.total.expense) : '',
      cell: (row) => format.money(row.expense),
    },
    {
      key: 'profit',
      header: t('analysis.profitability.profit'),
      align: 'end',
      sort: (row) => row.profit,
      total: result ? format.money(result.total.profit) : '',
      cell: (row) => (
        <span className={row.profit < 0 ? 'text-destructive' : undefined}>
          {format.money(row.profit)}
        </span>
      ),
    },
  ];

  const secondary: ReportFilter[] = [
    {
      key: 'showZeroValues',
      kind: 'switch',
      toggle: {
        label: t('analysis.filters.zeroChip'),
        set: (value) => url.set({ showZeroValues: value }),
        value: showZero,
      },
      label: t('analysis.filters.zero'),
      hint: t('analysis.filters.zeroHint'),
      control: (
        <SwitchFilter
          label={t('analysis.filters.zero')}
          checked={showZero}
          onChange={(value) => url.set({ showZeroValues: value })}
        />
      ),
      on: showZero,
      chips: (
        <FilterChip
          label=''
          text={t('analysis.filters.zeroChip')}
          onRemove={() => url.set({ showZeroValues: false })}
        />
      ),
    },
    ...book.filters,
  ];

  // The ⋯ menu ("In", "Xuất"): the first column is headed by the dimension on screen; the tree is indented by "Include indentation".
  const exporter = useReportExport(
    'profitability',
    read.status === 'ready' ? body : null,
    t('analysis.profitability.title'),
    {
      refresh: read.retry,
      tree: true,
      labels: {
        dimension:
          choices.find((choice) => choice.value === basedOn)?.label ?? '',
      },
    },
  );
  return (
    <ReportPage
      title={t('analysis.profitability.title')}
      icon={TrendingUpIcon}
      exporting={exporter.button}
      filterBar={
        <ReportToolbar
          viewsId='accounting.reports.profitability.views'
          main={
            <div className='flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center'>
              {period.main}
              <SelectField
                named
                label={t('analysis.profitability.basedOn')}
                value={basedOn}
                options={choices.map((choice) => ({
                  value: choice.value,
                  label: choice.label,
                }))}
                onChange={(value) =>
                  url.set({ basedOn: value === 'costCenter' ? '' : value })
                }
                className='sm:w-64'
              />
            </div>
          }
          filters={secondary}
          filtered={
            period.changed || basedOn !== 'costCenter' || showZero || book.on
          }
          onClear={url.clear}
        />
      }
    >
      <ReportState
        report={read}
        showing={Boolean(result)}
        empty={read.status === 'ready' && (result?.rows.length ?? 0) === 0}
        emptyTitle={t('analysis.profitability.emptyTitle')}
        summary={t('analysis.profitability.emptyText')}
        onClearFilters={url.clear}
      >
        {result ? (
          <ReportTable
            tableId='accounting.reports.profitability'
            columns={columns}
            rows={result.rows}
            rowKey={(row, index) => `${row.key ?? 'none'}:${index}`}
          />
        ) : null}
      </ReportState>
      {exporter.dialog}
    </ReportPage>
  );
}
