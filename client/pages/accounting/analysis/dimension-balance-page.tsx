import { useTranslation } from '@nocobase/i18n/client';
import { Layers3Icon } from 'lucide-react';
import { useMemo, type ReactElement } from 'react';
import { Link, useResolvedPath } from 'react-router';

import { FilterChip, type ReportFilter } from '#components/accounting-report/filter-bar';
import { ChipList, ChipPicker, SelectField, SwitchFilter } from '#components/accounting-report/filters';
import { useReportFormat } from '#components/accounting-report/format';
import { ReportTable, type ReportColumn } from '#components/accounting-report/report-table';
import { ReportPage, ReportState } from '#components/accounting-report/report-frame';
import { useReportExport } from '#components/accounting-report/report-hooks';
import { ReportToolbar } from '#components/accounting-report/report-toolbar';
import { ledgerQuery } from '../financial/model.js';
import { useFinancialRead, useFiscalYears } from '../financial/use-financial.js';

import { ledgerFilterOf, useDimensionChoices, withFilters } from './analysis-shared.js';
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

const LEVELS = ['1', '2', '3', '4', '5'] as const;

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

  const fiscalYear = url.text('fiscalYear') || current?.id || '';
  const dimension = url.text('dimension') || 'costCenter';
  const values = url.list('dimensionValues');
  const valuesKey = values.join(',');
  const level = url.text('accountLevel');
  const showZero = url.flag('showZeroValues');
  const flipSign = url.flag('flipSign');
  const chosen = choices.find((choice) => choice.value === dimension) ?? choices[0];
  const body = useMemo(
    () =>
      fiscalYear
        ? {
            fiscalYear,
            dimension,
            ...(valuesKey ? { dimensionValues: valuesKey.split(',') } : {}),
            ...(level ? { accountLevel: Number(level) } : {}),
            ...(showZero ? { showZeroValues: true } : {}),
            ...(flipSign ? { flipSign: true } : {}),
          }
        : null,
    [fiscalYear, dimension, valuesKey, level, showZero, flipSign],
  );
  const read = useFinancialRead<Result>('accounting/reports/dimensionBalance', body);
  const result = read.data;
  const tooMany = read.failure?.reason === 'ACCOUNTING_REPORT_TOO_MANY_DIMENSION_VALUES';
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
          <span style={{ paddingInlineStart: `${row.indent * 12}px` }} className={row.isGroup ? 'font-semibold' : undefined}>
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
        header: raw ? `${chosen?.label ?? ''} ${column.label}`.trim() : column.label,
        align: 'end',
        total: format.money(result?.total[column.key] ?? 0),
        cell: (row) => {
          const value = row.values[column.key] ?? 0;
          if (!value) return '';
          const text = format.money(flipSign ? value : value);
          if (row.isGroup) return text;
          return (
            <Link
              to={`${ledger}?${withFilters(
                ledgerQuery({ accounts: [row.account], from: result!.from, to: result!.to }),
                ledgerFilterOf(dimension, column.key),
              )}`}
              className='inline-flex pointer-coarse:min-h-11 items-center underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring'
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
      total: format.money(Object.values(result?.total ?? {}).reduce((sum, n) => sum + n, 0)),
      cell: (row) => <span className='font-semibold'>{row.total ? format.money(row.total) : ''}</span>,
    });
    return out;
  }, [result, t, format, raw, chosen, flipSign, ledger, dimension]);

  const secondary: ReportFilter[] = [
    {
      key: 'dimensionValues',
      label: t('analysis.filters.values'),
      control: chosen ? (
        <ChipPicker
          label={t('analysis.filters.values')}
          noun={chosen.label.toLocaleLowerCase()}
          source={chosen.source}
          ids={values}
          onChange={(ids) => url.set({ dimensionValues: ids })}
          icon={Layers3Icon}
          fill
          addText={t('analysis.filters.addValue', { name: chosen.label })}
        />
      ) : null,
      on: values.length > 0,
      // The server refuses more than 12 values: the refusal is said at the filter that holds them, once.
      error: tooMany
        ? t('analysis.dimensionBalance.tooMany.text', {
            count: Number(read.failure?.metadata.values ?? 0),
            max: Number(read.failure?.metadata.max ?? 12),
            name: chosen?.label.toLocaleLowerCase() ?? '',
          })
        : undefined,
      chips: chosen ? (
        <ChipList
          label={t('analysis.filters.values')}
          named
          source={chosen.source}
          ids={values}
          onChange={(ids) => url.set({ dimensionValues: ids })}
          className='contents'
        />
      ) : null,
    },
    {
      key: 'accountLevel',
      label: t('analysis.filters.level'),
      control: (
        <SelectField
          label={t('analysis.filters.level')}
          value={level || 'all'}
          className='sm:w-full'
          options={[
            { value: 'all', label: t('analysis.filters.levelAll') },
            ...LEVELS.map((n) => ({ value: n, label: t('analysis.filters.levelN', { n }) })),
          ]}
          onChange={(value) => url.set({ accountLevel: value === 'all' ? '' : value })}
        />
      ),
      on: Boolean(level),
      chips: (
        <FilterChip
          label={t('analysis.filters.level')}
          text={t('analysis.filters.levelN', { n: level })}
          onRemove={() => url.set({ accountLevel: '' })}
        />
      ),
    },
    {
      key: 'showZeroValues',
      kind: 'switch',
      toggle: { label: t('analysis.filters.zeroChip'), set: (value) => url.set({ showZeroValues: value }), value: showZero },
      label: t('analysis.filters.zero'),
      hint: t('analysis.filters.zeroHint'),
      control: (
        <SwitchFilter label={t('analysis.filters.zero')} checked={showZero} onChange={(value) => url.set({ showZeroValues: value })} />
      ),
      on: showZero,
      chips: <FilterChip label='' text={t('analysis.filters.zeroChip')} onRemove={() => url.set({ showZeroValues: false })} />,
    },
    {
      key: 'flipSign',
      kind: 'switch',
      toggle: { label: t('analysis.filters.flipChip'), set: (value) => url.set({ flipSign: value }), value: flipSign },
      label: t('analysis.filters.flip'),
      hint: t('analysis.filters.flipHint'),
      control: <SwitchFilter label={t('analysis.filters.flip')} checked={flipSign} onChange={(value) => url.set({ flipSign: value })} />,
      on: flipSign,
      chips: <FilterChip label='' text={t('analysis.filters.flipChip')} onRemove={() => url.set({ flipSign: false })} />,
    },
  ];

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
      description={t('analysis.dimensionBalance.description')}
      icon={Layers3Icon}
      readings={['sign', 'columns', 'total'].map((term) => ({
        term: t(`analysis.dimensionBalance.reading.${term}`),
        meaning: t(`analysis.dimensionBalance.reading.${term}Meaning`),
      }))}
      exporting={exporter.button}
      filterBar={
        <ReportToolbar
          viewsId='accounting.reports.dimensionBalance.views'
          main={
            <div className='flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center'>
              <SelectField
                named
                label={t('analysis.filters.fiscalYear')}
                value={fiscalYear}
                options={years.map((year) => ({ value: year.id, label: year.name }))}
                onChange={(id) => url.set({ fiscalYear: id === current?.id ? '' : id })}
                className='sm:w-56'
              />
              <SelectField
                named
                label={t('analysis.filters.dimension')}
                value={dimension}
                options={choices.map((choice) => ({ value: choice.value, label: choice.label }))}
                onChange={(value) => url.set({ dimension: value === 'costCenter' ? '' : value, dimensionValues: [] })}
                className='sm:w-64'
              />
            </div>
          }
          filters={secondary}
          filtered={Boolean(url.text('fiscalYear')) && url.text('fiscalYear') !== current?.id || dimension !== 'costCenter' || values.length > 0 || Boolean(level) || showZero || flipSign}
          onClear={url.clear}
        />
      }
    >
      <div data-slot='analysis-body' className='flex min-w-0 flex-col gap-3'>
        {tooMany ? null : (
          <ReportState
            report={read}
            showing={Boolean(result)}
            empty={read.status === 'ready' && (result?.rows.length ?? 0) === 0}
            emptyTitle={t('analysis.dimensionBalance.emptyTitle')}
            summary={t('analysis.dimensionBalance.emptyText')}
            onClearFilters={url.clear}
          >
            {result ? (
              <ReportTable
                tableId='accounting.reports.dimensionBalance'
                columns={columns}
                rows={result.rows}
                rowKey={(row) => row.account}
                rowData={(row) => ({ account: row.accountNumber ?? '' })}
                cardSkip={(row, column) => column.key.startsWith('v:') && !row.values[column.key.slice(2)]}
              />
            ) : null}
          </ReportState>
        )}
      </div>
      {exporter.dialog}
    </ReportPage>
  );
}
