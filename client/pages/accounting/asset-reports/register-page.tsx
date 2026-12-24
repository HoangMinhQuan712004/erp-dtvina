import { useTranslation } from '@nocobase/i18n/client';
import { BoxesIcon, LayersIcon, TagsIcon } from 'lucide-react';
import { Outlet } from 'react-router';
import { useMemo, type ReactElement } from 'react';

import {
  FilterChip,
  type ReportFilter,
} from '#components/accounting-report/filter-bar';
import {
  ChipList,
  ChipPicker,
  PickChip,
  PickField,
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
import { usePeriodPresets } from '#components/data-table';
import { DateRangeField } from '#components/date-range-panel';

import { AssetStatusBadge } from '../assets/status.js';
import {
  useFiscalYears,
  useFinancialRead,
} from '../financial/use-financial.js';
import { useFinanceBookFilters } from '../reports/finance-book-filters.js';
import { useReportPaging } from '../reports/use-report-paging.js';
import { useUrlParams } from '../analysis/use-url-params.js';
import {
  DAY,
  yearRange,
  type RegisterResult,
  type RegisterRow,
} from './model.js';
import { RegisterChart } from './register-chart.js';
import { AssetNumber } from './shared.js';
import { useAssetHref } from './use-asset-href.js';

const CATEGORY_SOURCE = 'accounting/reports/assets/options/assetCategory';
const COST_CENTER_SOURCE = 'accounting/options/costCenter';

type Period = '' | 'fiscalYear' | 'dateRange';

/**
 * "Sổ tài sản cố định" (ERPNext Fixed Asset Register): each card with what it cost, what was depreciated and what is left, or the same
 * added up by category or by location, with the monthly chart of the value and the depreciation. The filters are ERPNext's own: the
 * status, the category, the cost centres, the existing assets, the finance book, and the period by fiscal years or by days over the
 * purchase date or the day the card became available.
 */
export function AssetRegisterPage(): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const url = useUrlParams();
  const paging = useReportPaging();
  const href = useAssetHref();
  const presets = usePeriodPresets({ periodGroups: ['past', 'current'] });
  const { years, current, ready } = useFiscalYears();
  const range = yearRange();

  const statusText = url.text('status');
  const status =
    statusText === 'disposed'
      ? 'disposed'
      : statusText === 'all'
        ? ''
        : 'inLocation';
  const group =
    (['assetCategory', 'location'] as const).find(
      (name) => name === url.text('group'),
    ) ?? '';
  const period: Period =
    url.text('period') === 'fiscalYear'
      ? 'fiscalYear'
      : url.text('period') === 'dateRange'
        ? 'dateRange'
        : '';
  const from = DAY.test(url.text('from')) ? url.text('from') : range.from;
  const to = DAY.test(url.text('to')) ? url.text('to') : range.to;
  const fromYear = url.text('fromYear') || current?.id || '';
  const toYear = url.text('toYear') || current?.id || '';
  const basis =
    url.text('basis') === 'availableForUseDate'
      ? 'availableForUseDate'
      : 'purchaseDate';
  const category = url.text('category');
  const costCenters = url.list('costCenters');
  const centersKey = costCenters.join(',');
  const existing = url.flag('existing');
  const financeBook = url.text('financeBook');
  const includeDefault = url.text('includeDefaultBookEntries') !== '0';
  const { page, pageSize } = paging;

  const waiting = period === 'fiscalYear' && !ready;
  const body = useMemo(
    () =>
      waiting
        ? null
        : {
            status,
            groupBy: group,
            filterBasedOn: period,
            ...(period === 'dateRange' ? { fromDate: from, toDate: to } : {}),
            ...(period === 'fiscalYear' && fromYear && toYear
              ? { fromFiscalYear: fromYear, toFiscalYear: toYear }
              : {}),
            ...(period ? { dateBasedOn: basis } : {}),
            ...(category ? { assetCategory: category } : {}),
            ...(centersKey ? { costCenters: centersKey.split(',') } : {}),
            ...(existing ? { onlyExistingAssets: true } : {}),
            ...(financeBook ? { financeBook } : {}),
            ...(includeDefault ? {} : { includeDefaultBookAssets: false }),
            page,
            limit: pageSize,
          },
    [
      waiting,
      status,
      group,
      period,
      from,
      to,
      fromYear,
      toYear,
      basis,
      category,
      centersKey,
      existing,
      financeBook,
      includeDefault,
      page,
      pageSize,
    ],
  );
  const read = useFinancialRead<RegisterResult>(
    'accounting/reports/assets/register',
    body,
  );
  const result = read.data;
  const grouped = result?.groupBy ?? group;

  const money = (value: number) => format.money(value);
  const figures = (total: boolean): ReportColumn<RegisterRow>[] => {
    const sums = result?.total;
    return [
      {
        key: 'netPurchaseAmount',
        header: t('assetReports.register.col.netPurchaseAmount'),
        align: 'end',
        sort: (row) => row.netPurchaseAmount,
        total: total && sums ? money(sums.netPurchaseAmount) : undefined,
        cell: (row) => money(row.netPurchaseAmount),
      },
      {
        key: 'assetValue',
        header: t('assetReports.register.col.assetValue'),
        align: 'end',
        sort: (row) => row.assetValue,
        total: total && sums ? money(sums.assetValue) : undefined,
        cell: (row) => (
          <span className='font-semibold'>{money(row.assetValue)}</span>
        ),
      },
      {
        key: 'openingAccumulatedDepreciation',
        header: t('assetReports.register.col.openingAccumulatedDepreciation'),
        align: 'end',
        hideRank: 2,
        sort: (row) => row.openingAccumulatedDepreciation,
        total:
          total && sums
            ? money(sums.openingAccumulatedDepreciation)
            : undefined,
        cell: (row) => money(row.openingAccumulatedDepreciation),
      },
      {
        key: 'depreciatedAmount',
        header: t('assetReports.register.col.depreciatedAmount'),
        align: 'end',
        hideRank: 1,
        sort: (row) => row.depreciatedAmount,
        total: total && sums ? money(sums.depreciatedAmount) : undefined,
        cell: (row) => money(row.depreciatedAmount),
      },
    ];
  };

  const columns = useMemo<ReportColumn<RegisterRow>[]>(() => {
    if (grouped)
      return [
        {
          key: 'group',
          header: t(`assetReports.register.col.${grouped}`),
          title: true,
          fit: 280,
          total: t('assetReports.common.total'),
          sort: (row) =>
            (grouped === 'location'
              ? row.location?.name
              : row.assetCategory?.name) ?? '',
          cell: (row) =>
            (grouped === 'location'
              ? row.location?.name
              : row.assetCategory?.name) ?? '',
        },
        ...figures(true),
      ];
    return [
      {
        key: 'number',
        header: t('assetReports.register.col.number'),
        title: true,
        fit: 150,
        total: t('assetReports.common.total'),
        sort: (row) => row.number ?? '',
        cell: (row) =>
          row.asset ? (
            <AssetNumber id={row.asset} number={row.number} href={href} />
          ) : null,
      },
      {
        key: 'assetName',
        header: t('assetReports.register.col.assetName'),
        fit: 220,
        sort: (row) => row.assetName ?? '',
        cell: (row) => row.assetName ?? '',
      },
      {
        key: 'assetCategory',
        header: t('assetReports.register.col.assetCategory'),
        hideRank: 5,
        sort: (row) => row.assetCategory?.name ?? '',
        cell: (row) => row.assetCategory?.name ?? '',
      },
      {
        key: 'status',
        header: t('assetReports.register.col.status'),
        fit: 150,
        cell: (row) =>
          row.status ? (
            <AssetStatusBadge status={row.status} size='sm' />
          ) : null,
      },
      {
        key: 'purchaseDate',
        header: t('assetReports.register.col.purchaseDate'),
        fit: 120,
        hideRank: 4,
        sort: (row) => row.purchaseDate ?? '',
        cell: (row) => (row.purchaseDate ? format.date(row.purchaseDate) : ''),
      },
      {
        key: 'availableForUseDate',
        header: t('assetReports.register.col.availableForUseDate'),
        fit: 130,
        hideRank: 6,
        sort: (row) => row.availableForUseDate ?? '',
        cell: (row) =>
          row.availableForUseDate ? format.date(row.availableForUseDate) : '',
      },
      ...figures(true),
      {
        key: 'costCenter',
        header: t('assetReports.register.col.costCenter'),
        hideRank: 7,
        sort: (row) => row.costCenter?.name ?? '',
        cell: (row) => row.costCenter?.name ?? '',
      },
      {
        key: 'department',
        header: t('assetReports.register.col.department'),
        hideRank: 8,
        empty: (row) => !row.department,
        cell: (row) => row.department ?? '',
      },
      {
        key: 'vendorName',
        header: t('assetReports.register.col.vendorName'),
        hideRank: 9,
        empty: (row) => !row.vendorName,
        sort: (row) => row.vendorName ?? '',
        cell: (row) => row.vendorName ?? '',
      },
      {
        key: 'location',
        header: t('assetReports.register.col.location'),
        hideRank: 3,
        sort: (row) => row.location?.name ?? '',
        cell: (row) => row.location?.name ?? '',
      },
    ];
    // eslint-disable-next-line @eslint-react/exhaustive-deps, react-hooks/exhaustive-deps -- `figures` is rebuilt with `result` and `format`
  }, [grouped, t, result, format, href]);

  const back = { page: '' };
  const bookFilters = useFinanceBookFilters(
    { financeBook, includeDefaultBookEntries: includeDefault },
    (patch) => {
      if ('financeBook' in patch)
        url.set({
          financeBook: patch.financeBook ?? '',
          includeDefaultBookEntries: '',
          ...back,
        });
      if ('includeDefaultBookEntries' in patch)
        url.set({
          includeDefaultBookEntries: patch.includeDefaultBookEntries ? '' : '0',
          ...back,
        });
    },
  );

  const statusOptions = [
    {
      value: 'inLocation',
      label: t('assetReports.register.filters.inLocation'),
    },
    { value: 'disposed', label: t('assetReports.register.filters.disposed') },
    { value: 'all', label: t('assetReports.register.filters.statusAll') },
  ];
  const statusLabel = t('assetReports.register.filters.status');
  const centerNoun = t('assetReports.common.costCenter');
  const secondary: ReportFilter[] = [
    {
      key: 'status',
      label: statusLabel,
      control: (
        <SelectField
          label={statusLabel}
          value={
            statusText === 'disposed' || statusText === 'all'
              ? statusText
              : 'inLocation'
          }
          options={statusOptions}
          onChange={(value) =>
            url.set({ status: value === 'inLocation' ? '' : value, ...back })
          }
          className='w-full sm:w-full'
        />
      ),
      on: status !== 'inLocation',
      chips: (
        <FilterChip
          label={statusLabel}
          text={
            statusOptions.find(
              (option) => option.value === (status === '' ? 'all' : status),
            )?.label ?? ''
          }
          onRemove={() => url.set({ status: '', ...back })}
        />
      ),
    },
    {
      key: 'category',
      label: t('assetReports.common.assetCategory'),
      control: (
        <PickField
          label={t('assetReports.common.assetCategory')}
          noun={t('assetReports.common.assetCategoryNoun')}
          source={CATEGORY_SOURCE}
          value={category}
          icon={TagsIcon}
          emptyText={t('assetReports.common.anyCategory')}
          className='sm:w-full'
          onChange={(id) => url.set({ category: id, ...back })}
        />
      ),
      on: Boolean(category),
      chips: (
        <PickChip
          label={t('assetReports.common.assetCategory')}
          source={CATEGORY_SOURCE}
          id={category}
          onRemove={() => url.set({ category: '', ...back })}
        />
      ),
    },
    {
      key: 'costCenters',
      label: centerNoun,
      control: (
        <ChipPicker
          label={centerNoun}
          noun={centerNoun.toLocaleLowerCase()}
          source={COST_CENTER_SOURCE}
          ids={costCenters}
          icon={LayersIcon}
          fill
          addText={t('assetReports.common.addCostCenter')}
          onChange={(ids) => url.set({ costCenters: ids, ...back })}
        />
      ),
      on: costCenters.length > 0,
      chips: (
        <ChipList
          label={centerNoun}
          named
          source={COST_CENTER_SOURCE}
          ids={costCenters}
          className='contents'
          onChange={(ids) => url.set({ costCenters: ids, ...back })}
        />
      ),
    },
    ...(period
      ? [
          {
            key: 'basis',
            label: t('assetReports.register.filters.basis'),
            control: (
              <SelectField
                label={t('assetReports.register.filters.basis')}
                value={basis}
                options={[
                  {
                    value: 'purchaseDate',
                    label: t('assetReports.register.filters.basisPurchase'),
                  },
                  {
                    value: 'availableForUseDate',
                    label: t('assetReports.register.filters.basisAvailable'),
                  },
                ]}
                onChange={(value) =>
                  url.set({
                    basis: value === 'purchaseDate' ? '' : value,
                    ...back,
                  })
                }
                className='w-full sm:w-full'
              />
            ),
            on: basis !== 'purchaseDate',
            chips: (
              <FilterChip
                label={t('assetReports.register.filters.basis')}
                text={t('assetReports.register.filters.basisAvailable')}
                onRemove={() => url.set({ basis: '', ...back })}
              />
            ),
          } satisfies ReportFilter,
        ]
      : []),
    {
      key: 'existing',
      kind: 'switch',
      label: t('assetReports.register.filters.existing'),
      toggle: {
        label: t('assetReports.register.filters.existingChip'),
        value: existing,
        set: (value) => url.set({ existing: value, ...back }),
      },
      control: (
        <SwitchFilter
          label={t('assetReports.register.filters.existing')}
          checked={existing}
          onChange={(value) => url.set({ existing: value, ...back })}
        />
      ),
      on: existing,
      chips: (
        <FilterChip
          label=''
          text={t('assetReports.register.filters.existingChip')}
          onRemove={() => url.set({ existing: false, ...back })}
        />
      ),
    },
    ...bookFilters,
  ];

  const groupLabel = t('assetReports.register.filters.group');
  const groupOptions = [
    { value: '', label: t('assetReports.register.filters.groupNone') },
    {
      value: 'assetCategory',
      label: t('assetReports.register.filters.groupCategory'),
    },
    {
      value: 'location',
      label: t('assetReports.register.filters.groupLocation'),
    },
  ];
  const options: ReportOption[] = [
    {
      key: 'group',
      label: groupLabel,
      control: (
        <SelectField
          named
          label={groupLabel}
          value={group}
          options={groupOptions}
          onChange={(value) => url.set({ group: value, ...back })}
          className='sm:w-60'
        />
      ),
      on: Boolean(group),
      chips: (
        <FilterChip
          label={groupLabel}
          text={
            groupOptions.find((option) => option.value === group)?.label ?? ''
          }
          onRemove={() => url.set({ group: '', ...back })}
        />
      ),
    },
  ];

  const periodLabel = t('assetReports.register.filters.period');
  const yearOptions = years.map((year) => ({
    value: year.id,
    label: year.name,
  }));
  const filtered =
    status !== 'inLocation' ||
    Boolean(group) ||
    Boolean(period) ||
    basis !== 'purchaseDate' ||
    Boolean(category) ||
    costCenters.length > 0 ||
    existing ||
    Boolean(financeBook) ||
    !includeDefault;

  // The ⋯ menu ("In", "Xuất"): the screen's filters without its page; the file holds every row.
  const exporter = useReportExport(
    'assetRegister',
    body && read.status === 'ready'
      ? { ...body, page: undefined, limit: undefined }
      : null,
    t('assetReports.register.title'),
    { refresh: read.retry },
  );

  return (
    <ReportPage
      title={t('assetReports.register.title')}
      icon={BoxesIcon}
      exporting={exporter.button}
      filterBar={
        <ReportToolbar
          reportKey='accounting.reports.assetRegister'
          main={
            <div className='flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center'>
              <SelectField
                named
                label={periodLabel}
                value={period}
                options={[
                  {
                    value: '',
                    label: t('assetReports.register.filters.periodNone'),
                  },
                  {
                    value: 'fiscalYear',
                    label: t('assetReports.register.filters.periodYear'),
                  },
                  {
                    value: 'dateRange',
                    label: t('assetReports.register.filters.periodRange'),
                  },
                ]}
                onChange={(value) => url.set({ period: value, ...back })}
                className='sm:w-64'
              />
              {period === 'dateRange' ? (
                <DateRangeField
                  className='w-full sm:w-72 max-sm:[&_button>svg:first-child]:hidden'
                  label={t('accountingReports.filters.range')}
                  from={from}
                  to={to}
                  presets={presets}
                  onChange={(start, end) => {
                    if (start && end)
                      url.set({ from: start, to: end, ...back });
                  }}
                />
              ) : null}
              {period === 'fiscalYear' ? (
                <>
                  <SelectField
                    named
                    search
                    label={t('assetReports.register.filters.fromYear')}
                    value={fromYear}
                    options={yearOptions}
                    onChange={(id) =>
                      url.set({
                        fromYear: id === current?.id ? '' : id,
                        ...back,
                      })
                    }
                    className='sm:w-52'
                  />
                  <SelectField
                    named
                    search
                    label={t('assetReports.register.filters.toYear')}
                    value={toYear}
                    options={yearOptions}
                    onChange={(id) =>
                      url.set({ toYear: id === current?.id ? '' : id, ...back })
                    }
                    className='sm:w-52'
                  />
                </>
              ) : null}
            </div>
          }
          options={options}
          filters={secondary}
          filtered={filtered}
          onClear={url.clear}
        />
      }
    >
      <ReportState
        report={read}
        showing={Boolean(result)}
        waiting={waiting ? t('assetReports.common.waiting') : undefined}
        empty={read.status === 'ready' && (result?.rows.length ?? 0) === 0}
        emptyTitle={t('assetReports.register.emptyTitle')}
      >
        {result ? (
          <div className='flex min-w-0 flex-col gap-3'>
            <ReportTable
              tableId={`accounting.reports.assetRegister.${grouped || 'cards'}`}
              columns={columns}
              rows={result.rows}
              rowKey={(row, index) =>
                row.asset ??
                row.assetCategory?.id ??
                row.location?.id ??
                String(index)
              }
              hasTotal
              paging={{
                page: result.page,
                pageSize,
                count: result.count,
                onChange: paging.setPaging,
              }}
            />
            {/* Under the table: the body is the longest part of a report (wave 5b). */}
            {result.chart ? (
              <RegisterChart
                labels={result.chart.labels}
                assetValue={result.chart.assetValue}
                depreciatedAmount={result.chart.depreciatedAmount}
              />
            ) : null}
          </div>
        ) : null}
      </ReportState>
      <Outlet />
      {exporter.dialog}
    </ReportPage>
  );
}
