import { useTranslation } from '@nocobase/i18n/client';
import { ScaleIcon, TagsIcon } from 'lucide-react';
import { Outlet } from 'react-router';
import { useMemo, type ReactElement } from 'react';

import { FilterChip, type ReportFilter } from '#components/accounting-report/filter-bar';
import { PickChip, PickField, SelectField } from '#components/accounting-report/filters';
import { useReportFormat } from '#components/accounting-report/format';
import { ReportPage, ReportState } from '#components/accounting-report/report-frame';
import { useReportExport } from '#components/accounting-report/report-hooks';
import { ReportTable, type ReportColumn } from '#components/accounting-report/report-table';
import { ReportToolbar, type ReportOption } from '#components/accounting-report/report-toolbar';
import { usePeriodPresets } from '#components/data-table';
import { DateRangeField } from '#components/date-range-panel';

import { useUrlParams } from '../analysis/use-url-params.js';
import { useFinancialRead, useFiscalYears } from '../financial/use-financial.js';
import { useFinanceBookFilters } from '../reports/finance-book-filters.js';
import { useReportPaging } from '../reports/use-report-paging.js';
import {
  BALANCE_KEYS,
  DAY,
  type BalanceKey,
  type BalanceRow,
  type BalancesResult,
} from './model.js';
import { AssetNumber } from './shared.js';
import { useAssetHref } from './use-asset-href.js';

const CATEGORY_SOURCE = 'accounting/reports/assets/options/assetCategory';
const ASSET_SOURCE = 'accounting/reports/assets/options/asset';

/** The columns that are headed by a day: the day before the period starts, or the day it ends. */
const DATED: Readonly<Partial<Record<BalanceKey, 'from' | 'to'>>> = {
  valueAsOnFromDate: 'from',
  valueAsOnToDate: 'to',
  accumulatedDepreciationAsOnFromDate: 'from',
  accumulatedDepreciationAsOnToDate: 'to',
  netAssetValueAsOnFromDate: 'from',
  netAssetValueAsOnToDate: 'to',
};

/** Which column leaves first when the place is narrow (the higher the number the sooner); the net value at the end has no number and never leaves. */
const RANK: Readonly<Partial<Record<BalanceKey, number>>> = {
  depreciationAmountDuringThePeriod: 1,
  valueAsOnToDate: 2,
  accumulatedDepreciationAsOnToDate: 3,
  valueOfNewPurchase: 4,
  valueAsOnFromDate: 5,
  accumulatedDepreciationAsOnFromDate: 6,
  netAssetValueAsOnFromDate: 7,
  adjustmentDuringPeriod: 8,
  valueOfSoldAsset: 9,
  valueOfScrappedAsset: 10,
  valueOfCapitalizedAsset: 11,
  depreciationEliminatedDuringThePeriod: 12,
  depreciationEliminatedViaReversal: 13,
};

/**
 * "Khấu hao và số dư tài sản" (ERPNext Asset Depreciations and Balances): by category or by card, the cost and the accumulated
 * depreciation at the start and the end of a period and what moved them in between. The filters are ERPNext's: the days (the fiscal
 * year that holds today by default), the grouping, the category or the card, and the finance book.
 */
export function AssetBalancesPage(): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const url = useUrlParams();
  const paging = useReportPaging();
  const href = useAssetHref();
  const presets = usePeriodPresets({ periodGroups: ['past', 'current'] });
  const { current, ready } = useFiscalYears();
  const from = DAY.test(url.text('from')) ? url.text('from') : (current?.start ?? '');
  const to = DAY.test(url.text('to')) ? url.text('to') : (current?.end ?? '');
  const group = url.text('group') === 'asset' ? 'asset' : 'assetCategory';
  const asset = group === 'asset' ? url.text('asset') : '';
  const category = group === 'assetCategory' ? url.text('category') : '';
  const financeBook = url.text('financeBook');
  const { page, pageSize } = paging;
  const back = { page: '' };

  // Until the fiscal years have answered there is no default period to read.
  const waiting = !ready && !(DAY.test(url.text('from')) && DAY.test(url.text('to')));
  const body = useMemo(
    () =>
      waiting
        ? null
        : {
            groupBy: group,
            ...(from ? { from } : {}),
            ...(to ? { to } : {}),
            ...(category ? { assetCategory: category } : {}),
            ...(asset ? { asset } : {}),
            ...(financeBook ? { financeBook } : {}),
            page,
            limit: pageSize,
          },
    [waiting, group, from, to, category, asset, financeBook, page, pageSize],
  );
  const read = useFinancialRead<BalancesResult>('accounting/reports/assets/balances', body);
  const result = read.data;

  const columns = useMemo<ReportColumn<BalanceRow>[]>(() => {
    const dayBefore = result ? format.date(result.dayBeforeFrom) : '';
    const last = result ? format.date(result.to) : '';
    const lead: ReportColumn<BalanceRow>[] =
      group === 'asset'
        ? [
            {
              key: 'number',
              header: t('assetReports.balances.col.asset'),
              title: true,
              fit: 150,
              total: t('assetReports.common.total'),
              sort: (row) => row.number ?? '',
              cell: (row) => (row.asset ? <AssetNumber id={row.asset} number={row.number} href={href} /> : null),
            },
            {
              key: 'assetName',
              header: t('assetReports.balances.col.assetName'),
              fit: 220,
              sort: (row) => row.assetName ?? '',
              cell: (row) => row.assetName ?? '',
            },
          ]
        : [
            {
              key: 'assetCategory',
              header: t('assetReports.balances.col.assetCategory'),
              title: true,
              fit: 240,
              total: t('assetReports.common.total'),
              sort: (row) => row.assetCategory?.name ?? '',
              cell: (row) => row.assetCategory?.name ?? '',
            },
          ];
    return [
      ...lead,
      ...BALANCE_KEYS.map((key): ReportColumn<BalanceRow> => {
        const day = DATED[key];
        const rank = RANK[key];
        return {
          key,
          header: t(`assetReports.balances.col.${key}`, { date: day === 'from' ? dayBefore : last }),
          align: 'end',
          fit: 150,
          ...(rank ? { hideRank: rank } : {}),
          sort: (row) => row[key],
          total: result ? format.money(result.total[key]) : undefined,
          cell: (row) =>
            key === 'netAssetValueAsOnToDate' ? (
              <span className='font-semibold'>{format.money(row[key])}</span>
            ) : (
              format.money(row[key])
            ),
        };
      }),
    ];
  }, [group, result, format, t, href]);

  const bookFilters = useFinanceBookFilters(
    { financeBook, includeDefaultBookEntries: true },
    (patch) => {
      if ('financeBook' in patch) url.set({ financeBook: patch.financeBook ?? '', ...back });
    },
    undefined,
    false,
  );
  const secondary: ReportFilter[] =
    group === 'asset'
      ? [
          {
            key: 'asset',
            label: t('assetReports.balances.col.asset'),
            control: (
              <PickField
                label={t('assetReports.balances.col.asset')}
                noun={t('assetReports.common.assetNoun')}
                source={ASSET_SOURCE}
                value={asset}
                icon={ScaleIcon}
                emptyText={t('assetReports.common.anyAsset')}
                className='sm:w-full'
                onChange={(id) => url.set({ asset: id, ...back })}
              />
            ),
            on: Boolean(asset),
            chips: (
              <PickChip
                label={t('assetReports.balances.col.asset')}
                source={ASSET_SOURCE}
                id={asset}
                onRemove={() => url.set({ asset: '', ...back })}
              />
            ),
          },
          ...bookFilters,
        ]
      : [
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
          ...bookFilters,
        ];

  const groupLabel = t('assetReports.balances.group');
  const groupOptions = [
    { value: 'assetCategory', label: t('assetReports.balances.groupCategory') },
    { value: 'asset', label: t('assetReports.balances.groupAsset') },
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
          onChange={(value) => url.set({ group: value === 'assetCategory' ? '' : value, asset: '', category: '', ...back })}
          className='sm:w-60'
        />
      ),
      on: group !== 'assetCategory',
      chips: (
        <FilterChip
          label={groupLabel}
          text={groupOptions.find((option) => option.value === group)?.label ?? ''}
          onRemove={() => url.set({ group: '', asset: '', ...back })}
        />
      ),
    },
  ];

  // The ⋯ menu ("In", "Xuất"): the screen's filters without its page; the file holds every row.
  const exporter = useReportExport(
    'assetBalances',
    body && read.status === 'ready' ? { ...body, page: undefined, limit: undefined } : null,
    t('assetReports.balances.title'),
    { refresh: read.retry },
  );

  return (
    <ReportPage
      title={t('assetReports.balances.title')}
      description={t('assetReports.balances.description')}
      icon={ScaleIcon}
      readings={[]}
      exporting={exporter.button}
      filterBar={
        <ReportToolbar
          viewsId='accounting.reports.assetBalances.views'
          main={
            <DateRangeField
              className='w-full sm:w-72 max-sm:[&_button>svg:first-child]:hidden'
              label={t('accountingReports.filters.range')}
              from={from}
              to={to}
              presets={presets}
              onChange={(start, end) => {
                if (start && end) url.set({ from: start, to: end, ...back });
              }}
            />
          }
          options={options}
          filters={secondary}
          filtered={
            Boolean(url.text('from')) ||
            Boolean(url.text('to')) ||
            group !== 'assetCategory' ||
            Boolean(asset) ||
            Boolean(category) ||
            Boolean(financeBook)
          }
          onClear={url.clear}
        />
      }
    >
      <ReportState
        report={read}
        showing={Boolean(result)}
        waiting={waiting ? t('assetReports.common.waiting') : undefined}
        empty={read.status === 'ready' && (result?.rows.length ?? 0) === 0}
        emptyTitle={t('assetReports.balances.emptyTitle')}
        summary={t('assetReports.balances.emptyText')}
        onClearFilters={url.clear}
      >
        {result ? (
          <ReportTable
            tableId={`accounting.reports.assetBalances.${group}`}
            columns={columns}
            rows={result.rows}
            rowKey={(row) => row.key}
            hasTotal
            paging={{ page: result.page, pageSize, count: result.count, onChange: paging.setPaging }}
          />
        ) : null}
      </ReportState>
      <Outlet />
      {exporter.dialog}
    </ReportPage>
  );
}
