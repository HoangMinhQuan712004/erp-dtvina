import { useTranslation } from '@nocobase/i18n/client';
import { LayersIcon, ListOrderedIcon, TagsIcon } from 'lucide-react';
import { Outlet } from 'react-router';
import { useMemo, type ReactElement } from 'react';

import type { ReportFilter } from '#components/accounting-report/filter-bar';
import { ChipList, ChipPicker, PickChip, PickField } from '#components/accounting-report/filters';
import { useReportFormat } from '#components/accounting-report/format';
import { ReportPage, ReportState } from '#components/accounting-report/report-frame';
import { useReportExport } from '#components/accounting-report/report-hooks';
import { ReportTable, type ReportColumn } from '#components/accounting-report/report-table';
import { ReportToolbar } from '#components/accounting-report/report-toolbar';
import { usePeriodPresets } from '#components/data-table';
import { DateRangeField } from '#components/date-range-panel';

import { AssetStatusBadge } from '../assets/status.js';
import { useUrlParams } from '../analysis/use-url-params.js';
import { useFinancialRead } from '../financial/use-financial.js';
import { useFinanceBookFilters } from '../reports/finance-book-filters.js';
import { useReportPaging } from '../reports/use-report-paging.js';
import { useVoucherOpener } from '../reports/voucher.js';
import { DAY, monthRange, type LedgerResult, type LedgerRow } from './model.js';
import { AssetNumber, VoucherNumber } from './shared.js';
import { useAssetHref } from './use-asset-href.js';

const CATEGORY_SOURCE = 'accounting/reports/assets/options/assetCategory';
const ASSET_SOURCE = 'accounting/reports/assets/options/asset';
const COST_CENTER_SOURCE = 'accounting/options/costCenter';

/**
 * "Sổ khấu hao tài sản" (ERPNext Asset Depreciation Ledger): each depreciation entry of a period, card by card, with the depreciation
 * accumulated and the value left after it. The filters are ERPNext's: the days (the last month by default), the card, the category,
 * the cost centres and the finance book.
 */
export function AssetDepreciationLedgerPage(): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const url = useUrlParams();
  const paging = useReportPaging();
  const href = useAssetHref();
  const opener = useVoucherOpener();
  const presets = usePeriodPresets({ periodGroups: ['past', 'current'] });
  const range = monthRange();
  const from = DAY.test(url.text('from')) ? url.text('from') : range.from;
  const to = DAY.test(url.text('to')) ? url.text('to') : range.to;
  const asset = url.text('asset');
  const category = url.text('category');
  const costCenters = url.list('costCenters');
  const centersKey = costCenters.join(',');
  const financeBook = url.text('financeBook');
  const includeDefault = url.text('includeDefaultBookEntries') !== '0';
  const { page, pageSize } = paging;
  const back = { page: '' };

  const body = useMemo(
    () => ({
      from,
      to,
      ...(asset ? { asset } : {}),
      ...(category ? { assetCategory: category } : {}),
      ...(centersKey ? { costCenters: centersKey.split(',') } : {}),
      ...(financeBook ? { financeBook } : {}),
      ...(includeDefault ? {} : { includeDefaultBookAssets: false }),
      page,
      limit: pageSize,
    }),
    [from, to, asset, category, centersKey, financeBook, includeDefault, page, pageSize],
  );
  const read = useFinancialRead<LedgerResult>('accounting/reports/assets/depreciationLedger', body);
  const result = read.data;

  const columns = useMemo<ReportColumn<LedgerRow>[]>(
    () => [
      {
        key: 'number',
        header: t('assetReports.ledger.col.asset'),
        title: true,
        fit: 150,
        total: t('assetReports.common.total'),
        sort: (row) => row.number ?? '',
        cell: (row) => <AssetNumber id={row.asset} number={row.number} href={href} />,
      },
      {
        key: 'assetName',
        header: t('assetReports.ledger.col.assetName'),
        fit: 220,
        sort: (row) => row.assetName ?? '',
        cell: (row) => row.assetName ?? '',
      },
      {
        key: 'depreciationDate',
        header: t('assetReports.ledger.col.depreciationDate'),
        fit: 120,
        sort: (row) => row.depreciationDate,
        cell: (row) => format.date(row.depreciationDate),
      },
      {
        key: 'netPurchaseAmount',
        header: t('assetReports.ledger.col.netPurchaseAmount'),
        align: 'end',
        hideRank: 3,
        sort: (row) => row.netPurchaseAmount,
        cell: (row) => format.money(row.netPurchaseAmount),
      },
      {
        key: 'openingAccumulatedDepreciation',
        header: t('assetReports.ledger.col.openingAccumulatedDepreciation'),
        align: 'end',
        hideRank: 2,
        sort: (row) => row.openingAccumulatedDepreciation,
        cell: (row) => format.money(row.openingAccumulatedDepreciation),
      },
      {
        key: 'depreciationAmount',
        header: t('assetReports.ledger.col.depreciationAmount'),
        align: 'end',
        sort: (row) => row.depreciationAmount,
        total: result ? format.money(result.total.depreciationAmount) : undefined,
        cell: (row) => <span className='font-semibold'>{format.money(row.depreciationAmount)}</span>,
      },
      {
        key: 'accumulatedDepreciationAmount',
        header: t('assetReports.ledger.col.accumulatedDepreciationAmount'),
        align: 'end',
        sort: (row) => row.accumulatedDepreciationAmount,
        cell: (row) => format.money(row.accumulatedDepreciationAmount),
      },
      {
        key: 'valueAfterDepreciation',
        header: t('assetReports.ledger.col.valueAfterDepreciation'),
        align: 'end',
        sort: (row) => row.valueAfterDepreciation,
        cell: (row) => format.money(row.valueAfterDepreciation),
      },
      {
        key: 'depreciationEntry',
        header: t('assetReports.ledger.col.depreciationEntry'),
        fit: 150,
        hideRank: 1,
        cell: (row) =>
          row.depreciationEntry ? (
            <VoucherNumber
              opener={opener}
              type='journalEntry'
              id={row.depreciationEntry.id}
              number={row.depreciationEntry.number}
            />
          ) : null,
      },
      {
        key: 'assetCategory',
        header: t('assetReports.ledger.col.assetCategory'),
        hideRank: 5,
        sort: (row) => row.assetCategory?.name ?? '',
        cell: (row) => row.assetCategory?.name ?? '',
      },
      {
        key: 'costCenter',
        header: t('assetReports.ledger.col.costCenter'),
        hideRank: 6,
        sort: (row) => row.costCenter?.name ?? '',
        cell: (row) => row.costCenter?.name ?? '',
      },
      {
        key: 'status',
        header: t('assetReports.ledger.col.status'),
        fit: 150,
        hideRank: 7,
        cell: (row) => (row.status ? <AssetStatusBadge status={row.status} size='sm' /> : null),
      },
      {
        key: 'purchaseDate',
        header: t('assetReports.ledger.col.purchaseDate'),
        fit: 120,
        hideRank: 4,
        sort: (row) => row.purchaseDate ?? '',
        cell: (row) => (row.purchaseDate ? format.date(row.purchaseDate) : ''),
      },
    ],
    [t, format, result, href, opener],
  );

  const bookFilters = useFinanceBookFilters(
    { financeBook, includeDefaultBookEntries: includeDefault },
    (patch) => {
      if ('financeBook' in patch) url.set({ financeBook: patch.financeBook ?? '', includeDefaultBookEntries: '', ...back });
      if ('includeDefaultBookEntries' in patch)
        url.set({ includeDefaultBookEntries: patch.includeDefaultBookEntries ? '' : '0', ...back });
    },
  );
  const centerNoun = t('assetReports.common.costCenter');
  const secondary: ReportFilter[] = [
    {
      key: 'asset',
      label: t('assetReports.ledger.col.asset'),
      control: (
        <PickField
          label={t('assetReports.ledger.col.asset')}
          noun={t('assetReports.common.assetNoun')}
          source={ASSET_SOURCE}
          value={asset}
          icon={ListOrderedIcon}
          emptyText={t('assetReports.common.anyAsset')}
          className='sm:w-full'
          onChange={(id) => url.set({ asset: id, ...back })}
        />
      ),
      on: Boolean(asset),
      chips: (
        <PickChip
          label={t('assetReports.ledger.col.asset')}
          source={ASSET_SOURCE}
          id={asset}
          onRemove={() => url.set({ asset: '', ...back })}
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
    ...bookFilters,
  ];

  // The ⋯ menu ("In", "Xuất"): the screen's filters without its page; the file holds every row.
  const exporter = useReportExport(
    'assetDepreciationLedger',
    body && read.status === 'ready' ? { ...body, page: undefined, limit: undefined } : null,
    t('assetReports.ledger.title'),
    { refresh: read.retry },
  );

  return (
    <ReportPage
      title={t('assetReports.ledger.title')}
      description={t('assetReports.ledger.description')}
      icon={ListOrderedIcon}
      readings={[]}
      exporting={exporter.button}
      filterBar={
        <ReportToolbar
          viewsId='accounting.reports.assetLedger.views'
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
          filters={secondary}
          filtered={
            from !== range.from ||
            to !== range.to ||
            Boolean(asset) ||
            Boolean(category) ||
            costCenters.length > 0 ||
            Boolean(financeBook) ||
            !includeDefault
          }
          onClear={url.clear}
        />
      }
    >
      <ReportState
        report={read}
        showing={Boolean(result)}
        empty={read.status === 'ready' && (result?.rows.length ?? 0) === 0}
        emptyTitle={t('assetReports.ledger.emptyTitle')}
        summary={t('assetReports.ledger.emptyText')}
        onClearFilters={url.clear}
      >
        {result ? (
          <ReportTable
            tableId='accounting.reports.assetLedger'
            columns={columns}
            rows={result.rows}
            rowKey={(row, index) => `${row.depreciationEntry?.id ?? row.asset}:${row.depreciationDate}:${index}`}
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
