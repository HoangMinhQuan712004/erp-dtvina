/* eslint-disable react-refresh/only-export-components -- a helper the tests and the page share */
import { useTranslation } from '@nocobase/i18n/client';
import { Layers3Icon, Scale } from 'lucide-react';
import { useMemo, type ReactElement } from 'react';
import { Link, useResolvedPath } from 'react-router';
import { cn } from 'cn';

import {
  FilterChip,
  type ReportFilter,
} from '#components/accounting-report/filter-bar';
import {
  ChipList,
  ChipPicker,
  SelectField,
  SwitchFilter,
} from '#components/accounting-report/filters';
import { useReportFormat } from '#components/accounting-report/format';
import {
  ReportPage,
  ReportState,
} from '#components/accounting-report/report-frame';
import { useReportExport } from '#components/accounting-report/report-hooks';
import {
  ReportTable,
  type ReportColumn,
} from '#components/accounting-report/report-table';
import {
  ReportToolbar,
  type ReportOption,
} from '#components/accounting-report/report-toolbar';

import {
  ledgerFilterOf,
  useDimensionChoices,
  withFilters,
} from '../analysis/analysis-shared.js';
import { useUrlParams } from '../analysis/use-url-params.js';
import { ledgerQuery } from '../financial/model.js';
import { useFiscalYears } from '../financial/use-financial.js';
import { useReportPaging } from '../reports/use-report-paging.js';
import { BudgetChart } from './chart.js';
import {
  useBudgetVariance,
  type Amounts,
  type VarianceResult,
} from './use-variance.js';

const PERIODS = ['monthly', 'quarterly', 'halfYearly', 'yearly'] as const;
type Period = (typeof PERIODS)[number];

type Row = VarianceResult['rows'][number];

const monthOf = (day: string): number => Number(day.slice(5, 7));
const yearOf = (day: string): number => Number(day.slice(0, 4));

/**
 * The words of a period of the report from its two days: "Th3/2026" for a month, "Th1 - Th3/2026" for a quarter or a half year,
 * "Năm 2026" for a fiscal year that is a calendar year. A span that crosses a year says both. Never an ISO date.
 */
export function periodLabel(
  t: (key: string, values?: Record<string, unknown>) => string,
  period: Period,
  from: string,
  to: string,
): string {
  const a = monthOf(from);
  const b = monthOf(to);
  const ya = yearOf(from);
  const yb = yearOf(to);
  if (period === 'monthly')
    return t('accounting.budgetReport.label.month', { month: a, year: ya });
  if (period === 'yearly' && a === 1 && yb === ya)
    return t('accounting.budgetReport.label.year', { year: ya });
  if (ya !== yb)
    return t('accounting.budgetReport.label.spanAcross', {
      from: a,
      fromYear: ya,
      to: b,
      toYear: yb,
    });
  return t('accounting.budgetReport.label.span', { from: a, to: b, year: ya });
}

/**
 * "Ngân sách và thực tế" (ERPNext Budget Variance Report): for each value of "Ngân sách cho" and account with an approved budget over the
 * years, the budget, the actual and the variance (budget less actual) of each period, and the totals unless the period is a year.
 * The filters are ERPNext's (from year, to year, period, budget against, values, cumulative) and are on the URL; the rows are read a
 * page at a time by number (the server cuts them and counts the whole); the chart is the sum of every row, over all pages. A figure of
 * the actual opens the General Ledger of that account, value and period.
 */
export function BudgetVariancePage(): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const url = useUrlParams();
  const { years, current } = useFiscalYears();
  const choices = useDimensionChoices();
  const here = useResolvedPath('.').pathname;
  const ledger = here.replace(/\/[^/]+\/?$/u, '/general-ledger');

  const fromYear = url.text('fromFiscalYear') || current?.id || '';
  const toYear = url.text('toFiscalYear') || current?.id || '';
  const periodText = url.text('period');
  const period: Period = (PERIODS as readonly string[]).includes(periodText)
    ? (periodText as Period)
    : 'yearly';
  const against = url.text('budgetAgainst') || 'costCenter';
  const chosen =
    choices.find((choice) => choice.value === against) ?? choices[0];
  const values = url.list('values');
  const valuesKey = values.join(',');
  const cumulative = url.flag('cumulative') && period !== 'yearly';
  const { page, pageSize, setPaging } = useReportPaging();

  /** Every change of a filter goes back to page 1. */
  const setFilter = (patch: Parameters<typeof url.set>[0]): void =>
    url.set({ ...patch, page: '' });

  const query = useMemo<Record<string, string> | null>(
    () =>
      fromYear && toYear
        ? {
            fromFiscalYear: fromYear,
            toFiscalYear: toYear,
            period,
            budgetAgainst: against,
            ...(valuesKey ? { values: valuesKey } : {}),
            ...(cumulative ? { cumulative: 'true' } : {}),
            limit: String(pageSize),
            offset: String((page - 1) * pageSize),
          }
        : null,
    [fromYear, toYear, period, against, valuesKey, cumulative, page, pageSize],
  );
  const read = useBudgetVariance(query);
  const result = read.data;
  const yearly = period === 'yearly';

  const labels = useMemo(
    () =>
      (result?.periods ?? []).map((item) =>
        periodLabel(t, period, item.from, item.to),
      ),
    [result, period, t],
  );

  const columns = useMemo<ReportColumn<Row>[]>(() => {
    if (!result) return [];
    const ledgerLink = (
      row: Row,
      from: string,
      to: string,
      text: string,
    ): ReactElement => (
      <Link
        to={`${ledger}?${withFilters(
          ledgerQuery({ accounts: [row.account], from, to }),
          ledgerFilterOf(result.against, row.value),
        )}`}
        aria-label={t('accounting.budgetReport.openLedger', {
          account: row.accountLabel,
        })}
        className='inline-flex items-center rounded-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11'
      >
        {text}
      </Link>
    );
    const varianceCell = (amount: number): ReactElement => (
      <span className={cn('tabular-nums', amount < 0 && 'text-destructive')}>
        {format.money(amount)}
      </span>
    );
    const out: ReportColumn<Row>[] = [
      {
        key: 'value',
        header: chosen?.label ?? result.againstLabel,
        title: true,
        fit: 200,
        min: 140,
        total: t('accounting.budgetReport.columns.total'),
        sort: (row) => row.valueLabel,
        cell: (row) => <span className='font-medium'>{row.valueLabel}</span>,
      },
      {
        key: 'account',
        header: t('accounting.budgetReport.columns.account'),
        fit: 240,
        min: 160,
        sort: (row) => row.accountLabel,
        cell: (row) => row.accountLabel,
      },
    ];
    const first = result.periods[0]?.from ?? '';
    result.periods.forEach((span, index) => {
      const label = labels[index] ?? '';
      const sum = (pick: (item: Amounts) => number): number =>
        result.chart[index] ? pick(result.chart[index]) : 0;
      // The figures of a period go away from the last when the place is narrow; the totals and the first period stay.
      const rank = result.periods.length - index;
      out.push(
        {
          key: `b:${index}`,
          hideRank: rank,
          header: `${t('accounting.budgetReport.columns.budget')} ${label}`,
          align: 'end',
          fit: 150,
          total: format.money(sum((item) => item.budget)),
          cell: (row) => format.money(row.periods[index]?.budget ?? 0),
        },
        {
          key: `a:${index}`,
          hideRank: rank,
          header: `${t('accounting.budgetReport.columns.actual')} ${label}`,
          align: 'end',
          fit: 150,
          total: format.money(sum((item) => item.actual)),
          cell: (row) =>
            ledgerLink(
              row,
              cumulative ? first : span.from,
              span.to,
              format.money(row.periods[index]?.actual ?? 0),
            ),
        },
        {
          key: `v:${index}`,
          hideRank: rank,
          header: `${t('accounting.budgetReport.columns.variance')} ${label}`,
          align: 'end',
          fit: 150,
          total: varianceCell(sum((item) => item.variance)),
          cell: (row) => varianceCell(row.periods[index]?.variance ?? 0),
        },
      );
    });
    if (!yearly) {
      const whole = (pick: (item: Amounts) => number): number =>
        result.chart.reduce((total, item) => total + pick(item), 0);
      const last = result.periods[result.periods.length - 1]?.to ?? '';
      out.push(
        {
          key: 'b:total',
          header: `${t('accounting.budgetReport.columns.budget')} ${t('accounting.budgetReport.columns.total').toLocaleLowerCase()}`,
          align: 'end',
          fit: 150,
          total: cumulative
            ? undefined
            : format.money(whole((item) => item.budget)),
          cell: (row) => (row.total ? format.money(row.total.budget) : ''),
        },
        {
          key: 'a:total',
          header: `${t('accounting.budgetReport.columns.actual')} ${t('accounting.budgetReport.columns.total').toLocaleLowerCase()}`,
          align: 'end',
          fit: 150,
          total: cumulative
            ? undefined
            : format.money(whole((item) => item.actual)),
          cell: (row) =>
            row.total
              ? ledgerLink(row, first, last, format.money(row.total.actual))
              : '',
        },
        {
          key: 'v:total',
          header: `${t('accounting.budgetReport.columns.variance')} ${t('accounting.budgetReport.columns.total').toLocaleLowerCase()}`,
          align: 'end',
          fit: 150,
          total: cumulative
            ? undefined
            : varianceCell(whole((item) => item.variance)),
          cell: (row) => (row.total ? varianceCell(row.total.variance) : ''),
        },
      );
    }
    return out;
  }, [result, chosen, labels, t, format, ledger, yearly, cumulative]);

  const secondary: ReportFilter[] = [
    {
      key: 'values',
      label: t('accounting.budgetReport.filters.values'),
      control: chosen ? (
        <ChipPicker
          label={t('accounting.budgetReport.filters.values')}
          noun={chosen.label.toLocaleLowerCase()}
          source={chosen.source}
          ids={values}
          onChange={(ids) => setFilter({ values: ids })}
          icon={Layers3Icon}
          fill
          addText={t('accounting.budgetReport.filters.addValue', {
            name: chosen.label.toLocaleLowerCase(),
          })}
        />
      ) : null,
      on: values.length > 0,
      chips: chosen ? (
        <ChipList
          label={t('accounting.budgetReport.filters.values')}
          named
          source={chosen.source}
          ids={values}
          onChange={(ids) => setFilter({ values: ids })}
          className='contents'
        />
      ) : null,
    },
    ...(yearly
      ? []
      : [
          {
            key: 'cumulative',
            kind: 'switch' as const,
            toggle: {
              label: t('accounting.budgetReport.filters.cumulativeChip'),
              set: (value: boolean) => setFilter({ cumulative: value }),
              value: cumulative,
            },
            label: t('accounting.budgetReport.filters.cumulative'),
            hint: t('accounting.budgetReport.filters.cumulativeHint'),
            control: (
              <SwitchFilter
                label={t('accounting.budgetReport.filters.cumulative')}
                checked={cumulative}
                onChange={(value: boolean) => setFilter({ cumulative: value })}
              />
            ),
            on: cumulative,
            chips: (
              <FilterChip
                label=''
                text={t('accounting.budgetReport.filters.cumulativeChip')}
                onRemove={() => setFilter({ cumulative: false })}
              />
            ),
          },
        ]),
  ];

  const yearOptions = years.map((year) => ({
    value: year.id,
    label: year.name,
  }));
  const filtered =
    (Boolean(url.text('fromFiscalYear')) &&
      url.text('fromFiscalYear') !== current?.id) ||
    (Boolean(url.text('toFiscalYear')) &&
      url.text('toFiscalYear') !== current?.id) ||
    period !== 'yearly' ||
    against !== 'costCenter' ||
    values.length > 0 ||
    cumulative;

  // Under 640px only the first year stays on the line; the others fold into "Lọc" (a chip says what departs), as every report does.
  const periodChoice = t(`accounting.budgetReport.periods.${period}`);
  const options: ReportOption[] = [
    {
      key: 'toFiscalYear',
      label: t('accounting.budgetReport.filters.toYear'),
      control: (
        <SelectField
          named
          search
          label={t('accounting.budgetReport.filters.toYear')}
          value={toYear}
          options={yearOptions}
          onChange={(id) =>
            setFilter({ toFiscalYear: id === current?.id ? '' : id })
          }
          className='sm:w-52'
        />
      ),
      on:
        Boolean(url.text('toFiscalYear')) &&
        url.text('toFiscalYear') !== current?.id,
      chips: (
        <FilterChip
          label={t('accounting.budgetReport.filters.toYear')}
          text={years.find((year) => year.id === toYear)?.name ?? ''}
          onRemove={() => setFilter({ toFiscalYear: '' })}
        />
      ),
    },
    {
      key: 'period',
      label: t('accounting.budgetReport.filters.period'),
      control: (
        <SelectField
          named
          label={t('accounting.budgetReport.filters.period')}
          value={period}
          options={PERIODS.map((item) => ({
            value: item,
            label: t(`accounting.budgetReport.periods.${item}`),
          }))}
          onChange={(value) =>
            setFilter({
              period: value === 'yearly' ? '' : value,
              ...(value === 'yearly' ? { cumulative: false } : {}),
            })
          }
          className='sm:w-48'
        />
      ),
      on: period !== 'yearly',
      chips: (
        <FilterChip
          label={t('accounting.budgetReport.filters.period')}
          text={periodChoice}
          onRemove={() => setFilter({ period: '', cumulative: false })}
        />
      ),
    },
    {
      key: 'against',
      label: t('accounting.budgetReport.filters.against'),
      control: (
        <SelectField
          named
          search
          label={t('accounting.budgetReport.filters.against')}
          value={against}
          options={choices.map((choice) => ({
            value: choice.value,
            label: choice.label,
          }))}
          onChange={(value) =>
            setFilter({
              budgetAgainst: value === 'costCenter' ? '' : value,
              values: [],
            })
          }
          className='sm:w-64'
        />
      ),
      on: against !== 'costCenter',
      chips: (
        <FilterChip
          label={t('accounting.budgetReport.filters.against')}
          text={chosen?.label ?? ''}
          onRemove={() => setFilter({ budgetAgainst: '', values: [] })}
        />
      ),
    },
  ];

  // The ⋯ menu ("In", "Xuất"): the report's own filters, every row (the screen cuts pages of rows).
  const exporter = useReportExport(
    'budgetVariance',
    read.status === 'ready' && fromYear && toYear
      ? {
          fromFiscalYear: fromYear,
          toFiscalYear: toYear,
          period,
          budgetAgainst: against,
          ...(values.length ? { values } : {}),
          ...(cumulative ? { cumulative: true } : {}),
        }
      : null,
    t('accounting.budgetReport.title'),
    {
      refresh: read.retry,
      labels: { total: t('accounting.budgetReport.columns.total') },
    },
  );

  return (
    <ReportPage
      title={t('accounting.budgetReport.title')}
      icon={Scale}
      exporting={exporter.button}
      filterBar={
        <ReportToolbar
          reportKey='accounting.reports.budgetVariance'
          main={
            <div className='flex min-w-0 flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center'>
              <SelectField
                named
                search
                label={t('accounting.budgetReport.filters.fromYear')}
                value={fromYear}
                options={yearOptions}
                onChange={(id) =>
                  setFilter({ fromFiscalYear: id === current?.id ? '' : id })
                }
                className='sm:w-52'
              />
            </div>
          }
          filters={secondary}
          options={options}
          filtered={filtered}
          onClear={url.clear}
        />
      }
    >
      <div
        data-slot='budget-report-body'
        className='flex min-w-0 flex-col gap-3'
      >
        <ReportState
          report={read}
          showing={Boolean(result)}
          waiting={
            years.length === 0 && !current
              ? t('accounting.budgetReport.noYears')
              : undefined
          }
          empty={read.status === 'ready' && (result?.rows.length ?? 0) === 0}
          emptyTitle={t('accounting.budgetReport.emptyTitle')}
        >
          {result ? (
            <>
              <BudgetChart periods={result.chart} labels={labels} />
              <ReportTable
                tableId='accounting.reports.budgetVariance'
                columns={columns}
                rows={result.rows}
                rowKey={(row) => `${row.value}|${row.account}`}
                rowData={(row) => ({ account: row.account, value: row.value })}
                paging={{
                  page,
                  pageSize,
                  count: result.total,
                  onChange: setPaging,
                }}
              />
            </>
          ) : null}
        </ReportState>
      </div>
      {exporter.dialog}
    </ReportPage>
  );
}
