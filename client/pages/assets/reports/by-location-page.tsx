import { ExportButtons } from './export-buttons.js';
import { useTranslation } from '@nocobase/i18n/client';
import { MapPinIcon, TagsIcon } from 'lucide-react';
import { useMemo, type ReactElement } from 'react';
import { Link } from 'react-router';

import {
  PickChip,
  PickField,
  SelectField,
} from '#components/accounting-report/filters';
import {
  FilterChip,
  type ReportFilter,
} from '#components/accounting-report/filter-bar';
import {
  ReportPage,
  ReportState,
} from '#components/accounting-report/report-frame';
import {
  ReportTable,
  type ReportColumn,
} from '#components/accounting-report/report-table';
import { ReportToolbar } from '#components/accounting-report/report-toolbar';

import { useFeatureOff, useTypeClosed } from '#lib/features';

import { useUrlParams } from '../../accounting/analysis/use-url-params.js';
import { useFinancialRead } from '../../accounting/financial/use-financial.js';
import { useReportPaging } from '../../accounting/reports/use-report-paging.js';
import {
  ASSET_STATUS_FILTERS,
  ASSET_STATUS_OFF,
  type ByLocationResult,
  type ByLocationRow,
} from './model.js';

const LOCATION_SOURCE = 'assets/reports/options/location';
const CATEGORY_SOURCE = 'assets/reports/options/assetCategory';

/**
 * "Thiết bị theo nơi dùng" (docs/design/tai-san-khong-ke-toan.md, 5): the cards by the place they are used, with no amount, so it is
 * the same with Kế toán on or off. The filters are on the URL like the other reports'.
 */
export function AssetsByLocationPage(): ReactElement {
  const { t } = useTranslation();
  const booksOff = useFeatureOff('accounting');
  const noCategory = useTypeClosed('assetCategory');
  const url = useUrlParams();
  const paging = useReportPaging();
  const location = url.text('location');
  const category = url.text('category');
  const status = url.text('status');
  const { page, pageSize } = paging;
  const back = { page: '' };
  const body = useMemo(
    () => ({
      ...(location ? { location } : {}),
      ...(category ? { assetCategory: category } : {}),
      ...(status ? { assetStatus: status } : {}),
      page,
      limit: pageSize,
    }),
    [location, category, status, page, pageSize],
  );
  const read = useFinancialRead<ByLocationResult>(
    'assets/reports/byLocation',
    body,
  );
  const result = read.data;

  const columns = useMemo<ReportColumn<ByLocationRow>[]>(
    () => [
      {
        key: 'locationName',
        header: t('assetsOwn.reports.byLocation.col.location'),
        title: true,
        fit: 200,
        sort: (row) => row.locationName ?? '',
        cell: (row) => row.locationName ?? '',
      },
      {
        key: 'number',
        header: t('assetsOwn.reports.byLocation.col.number'),
        fit: 130,
        sort: (row) => row.number ?? '',
        cell: (row) => (
          <Link
            to={`/fixed-assets/assets/${encodeURIComponent(row.id)}`}
            className='font-medium underline-offset-4 hover:underline'
          >
            {row.number}
          </Link>
        ),
      },
      {
        key: 'assetName',
        header: t('assetsOwn.reports.byLocation.col.name'),
        fit: 220,
        sort: (row) => row.assetName,
        cell: (row) => row.assetName,
      },
      ...(noCategory
        ? []
        : [
            {
              key: 'assetCategoryName',
              header: t('assetsOwn.reports.byLocation.col.category'),
              fit: 160,
              hideRank: 3,
              sort: (row: ByLocationRow) => row.assetCategoryName ?? '',
              cell: (row: ByLocationRow) => row.assetCategoryName ?? '',
            },
          ]),
      {
        key: 'custodianName',
        header: t('assetsOwn.reports.byLocation.col.custodian'),
        fit: 160,
        hideRank: 2,
        sort: (row) => row.custodianName ?? '',
        cell: (row) => row.custodianName ?? '',
      },
      {
        key: 'serialNumber',
        header: t('assetsOwn.reports.byLocation.col.serial'),
        fit: 140,
        hideRank: 1,
        sort: (row) => row.serialNumber ?? '',
        cell: (row) => row.serialNumber ?? '',
      },
      {
        key: 'assetStatus',
        header: t('assetsOwn.reports.byLocation.col.status'),
        fit: 150,
        sort: (row) => row.assetStatus,
        cell: (row) =>
          booksOff && row.assetStatus === 'submitted'
            ? t('assetsOwn.reports.byLocation.inUse')
            : t(`accounting.asset.options.assetStatus.${row.assetStatus}`),
      },
    ],
    [t, booksOff, noCategory],
  );

  const statusOptions = [
    { value: '', label: t('assetsOwn.reports.byLocation.anyStatus') },
    ...(booksOff ? ASSET_STATUS_OFF : ASSET_STATUS_FILTERS).map((value) => ({
      value,
      label:
        booksOff && value === 'submitted'
          ? t('assetsOwn.reports.byLocation.inUse')
          : t(`accounting.asset.options.assetStatus.${value}`),
    })),
  ];
  const statusLabel = t('assetsOwn.reports.byLocation.col.status');
  const all: ReportFilter[] = [
    {
      key: 'category',
      label: t('assetsOwn.reports.byLocation.col.category'),
      control: (
        <PickField
          label={t('assetsOwn.reports.byLocation.col.category')}
          noun={t('assetsOwn.reports.byLocation.categoryNoun')}
          source={CATEGORY_SOURCE}
          value={category}
          icon={TagsIcon}
          emptyText={t('assetsOwn.reports.byLocation.anyCategory')}
          className='sm:w-full'
          onChange={(id) => url.set({ category: id, ...back })}
        />
      ),
      on: Boolean(category),
      chips: (
        <PickChip
          label={t('assetsOwn.reports.byLocation.col.category')}
          source={CATEGORY_SOURCE}
          id={category}
          onRemove={() => url.set({ category: '', ...back })}
        />
      ),
    },
    {
      key: 'status',
      label: statusLabel,
      control: (
        <SelectField
          named
          label={statusLabel}
          value={status}
          options={statusOptions}
          onChange={(value) => url.set({ status: value, ...back })}
          className='sm:w-full'
        />
      ),
      on: Boolean(status),
      chips: (
        <FilterChip
          label={statusLabel}
          text={
            statusOptions.find((option) => option.value === status)?.label ?? ''
          }
          onRemove={() => url.set({ status: '', ...back })}
        />
      ),
    },
  ];
  const filters = noCategory
    ? all.filter((filter) => filter.key !== 'category')
    : all;

  return (
    <ReportPage
      title={t('assetsOwn.reports.byLocation.title')}
      icon={MapPinIcon}
      exporting={
        <ExportButtons
          report='byLocation'
          title={t('assetsOwn.reports.byLocation.title')}
          filters={{ location, assetCategory: category, assetStatus: status }}
        />
      }
      filterBar={
        <ReportToolbar
          reportKey='assets.reports.byLocation'
          main={
            <PickField
              label={t('assetsOwn.reports.byLocation.col.location')}
              noun={t('assetsOwn.reports.byLocation.locationNoun')}
              source={LOCATION_SOURCE}
              value={location}
              icon={MapPinIcon}
              emptyText={t('assetsOwn.reports.byLocation.anyLocation')}
              className='w-full sm:w-72'
              onChange={(id) => url.set({ location: id, ...back })}
            />
          }
          filters={filters}
          filtered={Boolean(location || category || status)}
          onClear={url.clear}
        />
      }
    >
      <ReportState
        report={read}
        showing={Boolean(result)}
        empty={read.status === 'ready' && (result?.rows.length ?? 0) === 0}
        emptyTitle={t('assetsOwn.reports.byLocation.emptyTitle')}
      >
        {result ? (
          <>
            <p
              data-slot='asset-location-counts'
              className='text-sm text-muted-foreground'
            >
              {result.groups
                .map((group) => `${group.name}: ${group.count}`)
                .join(' / ')}
            </p>
            <ReportTable
              tableId='assets.reports.byLocation'
              columns={columns}
              rows={result.rows}
              rowKey={(row) => row.id}
              paging={{
                page: result.page,
                pageSize,
                count: result.total,
                onChange: paging.setPaging,
              }}
            />
          </>
        ) : null}
      </ReportState>
    </ReportPage>
  );
}
