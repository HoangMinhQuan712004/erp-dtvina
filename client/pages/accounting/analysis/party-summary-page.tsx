import { useTranslation } from '@nocobase/i18n/client';
import { UsersRoundIcon } from 'lucide-react';
import { useMemo, type ReactElement } from 'react';
import { Link, useResolvedPath } from 'react-router';

import {
  FilterChip,
  type ReportFilter,
} from '#components/accounting-report/filter-bar';
import {
  ChipList,
  ChipPicker,
  Segmented,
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
import { usePeriodPresets } from '#components/data-table';
import { useFeatureOff } from '#lib/features';
import { DateRangeField } from '#components/date-range-panel';
import { useFinancialRead } from '../financial/use-financial.js';
import { useFinanceBookFilters } from '../reports/finance-book-filters.js';
import { PARTY_SOURCE } from '../reports/model.js';
import { pathUnder, useReportsBase } from '../reports/reports-base.js';
import { useReportPaging } from '../reports/use-report-paging.js';

import { thisMonth } from '../audit/audit-model.js';
import { useUrlParams } from './use-url-params.js';

interface Row {
  readonly party: string;
  readonly name: string | null;
  readonly opening: number;
  readonly debit: number;
  readonly credit: number;
  readonly closing: number;
  readonly invoiced: number;
  readonly paid: number;
  readonly returned: number;
  readonly originals?: readonly { currency: string; amount: number }[];
}

interface Result {
  readonly rows: readonly Row[];
  readonly total: Omit<Row, 'party' | 'name' | 'originals'>;
  readonly count: number;
  readonly page: number;
  readonly pageCount: number;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/u;

/**
 * R20, "Tổng hợp công nợ theo đối tượng" (ERPNext `customer_ledger_summary`, `supplier_ledger_summary` and `trial_balance_for_party` in
 * one): for each customer or supplier the opening balance, what was invoiced, paid and returned, the debit and credit and the closing
 * balance. The server pages the parties (500 a page) and gives the total of all of them; a party opens its ledger.
 */
export function PartySummaryPage(): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const noForeign = useFeatureOff('foreignCurrency');
  const url = useUrlParams();
  const base = useReportsBase();
  const sales = base === 'sales';
  const presets = usePeriodPresets({ periodGroups: ['past', 'current'] });
  const month = thisMonth();
  const partyType =
    !sales && url.text('partyType') === 'supplier' ? 'supplier' : 'customer';
  const from = DAY.test(url.text('from')) ? url.text('from') : month.from;
  const to = DAY.test(url.text('to')) ? url.text('to') : month.to;
  const parties = url.list('parties');
  const costCenters = url.list('costCenters');
  const partiesKey = parties.join(',');
  const centersKey = costCenters.join(',');
  const hideZero = url.flag('hideZero');
  const financeBook = url.text('financeBook');
  const paging = useReportPaging();
  const { page, pageSize } = paging;
  const here = useResolvedPath('.').pathname;
  const ledger = here.replace(/\/[^/]+\/?$/u, '/party-ledger');
  const body = useMemo(
    () => ({
      partyType,
      from,
      to,
      page,
      limit: pageSize,
      ...(partiesKey ? { parties: partiesKey.split(',') } : {}),
      ...(centersKey ? { costCenters: centersKey.split(',') } : {}),
      ...(hideZero ? { hideZero: true } : {}),
      ...(financeBook ? { financeBook } : {}),
    }),
    [
      partyType,
      from,
      to,
      page,
      pageSize,
      partiesKey,
      centersKey,
      hideZero,
      financeBook,
    ],
  );
  const read = useFinancialRead<Result>(
    pathUnder(base, 'accounting/reports/partySummary'),
    body,
  );
  const result = read.data;
  const source = pathUnder(base, PARTY_SOURCE[partyType]);
  const partyNoun = t(`analysis.partySummary.party.${partyType}`);

  const columns: ReportColumn<Row>[] = [
    {
      key: 'party',
      header: partyNoun,
      title: true,
      sort: (row) => row.name ?? row.party,
      fit: 260,
      total: t('analysis.total'),
      cell: (row) => (
        <Link
          to={`${ledger}?${new URLSearchParams({ from, to, partyType, parties: row.party })}`}
          data-slot='party-link'
          className='inline-flex pointer-coarse:min-h-11 items-start pointer-coarse:py-2.5 in-data-[slot=table-cell]:pointer-coarse:-my-2.5 underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring'
        >
          {row.name ?? row.party}
        </Link>
      ),
    },
    ...(
      [
        'opening',
        'invoiced',
        'paid',
        'returned',
        'debit',
        'credit',
        'closing',
      ] as const
    )
      // Under Bán hàng the debit and the credit only repeat the invoiced + returned and the paid: the accountants' words, left out
      // there (ERPNext's receivable summary has no such columns either).
      .filter((key) => !(sales && (key === 'debit' || key === 'credit')))
      .map((key): ReportColumn<Row> => ({
        key,
        header: t(`analysis.partySummary.col.${key}`),
        align: 'end',
        // The closing balance stays; the opening, the debit and the credit go last, the invoiced, paid and returned first.
        ...(key === 'closing'
          ? {}
          : {
              hideRank: {
                opening: 1,
                debit: 2,
                credit: 3,
                invoiced: 4,
                paid: 5,
                returned: 6,
              }[key],
            }),
        sort: (row) => row[key],
        total: result ? format.money(result.total[key]) : '',
        cell: (row) =>
          key === 'closing' ? (
            <span className='font-semibold'>{format.money(row[key])}</span>
          ) : (
            format.money(row[key])
          ),
      })),
  ];
  // "Nguyên tệ" beside the closing balance, only where a party of the page owes in another currency.
  if (!noForeign && result?.rows.some((row) => row.originals))
    columns.push({
      key: 'original',
      header: t('analysis.partySummary.col.original'),
      align: 'end',
      sort: (row) => row.originals?.[0]?.amount ?? 0,
      cell: (row) => (
        <span className='flex flex-col items-end'>
          {row.originals?.map((item) => (
            <span
              key={item.currency}
              className='tabular-nums whitespace-nowrap'
            >
              {format.money(item.amount)} {item.currency}
            </span>
          ))}
        </span>
      ),
    });

  const bookFilters = useFinanceBookFilters(
    { financeBook, includeDefaultBookEntries: true },
    (patch) => {
      if ('financeBook' in patch)
        url.set({ financeBook: patch.financeBook ?? '', page: '' });
    },
    undefined,
    false,
  );
  const secondary: ReportFilter[] = [
    {
      key: 'parties',
      label: partyNoun,
      control: (
        <ChipPicker
          label={partyNoun}
          noun={partyNoun.toLocaleLowerCase()}
          source={source}
          ids={parties}
          onChange={(ids) => url.set({ parties: ids, page: '' })}
          icon={UsersRoundIcon}
          fill
          addText={t('analysis.partySummary.addParty', {
            name: partyNoun.toLocaleLowerCase(),
          })}
        />
      ),
      on: parties.length > 0,
      chips: (
        <ChipList
          label={partyNoun}
          named
          source={source}
          ids={parties}
          onChange={(ids) => url.set({ parties: ids, page: '' })}
          className='contents'
        />
      ),
    },
    {
      key: 'costCenters',
      label: t('analysis.dimension.costCenter'),
      control: (
        <ChipPicker
          label={t('analysis.dimension.costCenter')}
          noun={t('analysis.dimension.costCenter').toLocaleLowerCase()}
          source={pathUnder(base, 'accounting/options/costCenter')}
          ids={costCenters}
          onChange={(ids) => url.set({ costCenters: ids, page: '' })}
          icon={UsersRoundIcon}
          fill
          addText={t('analysis.filters.addValue', {
            name: t('analysis.dimension.costCenter'),
          })}
        />
      ),
      on: costCenters.length > 0,
      chips: (
        <ChipList
          label={t('analysis.dimension.costCenter')}
          named
          source={pathUnder(base, 'accounting/options/costCenter')}
          ids={costCenters}
          onChange={(ids) => url.set({ costCenters: ids, page: '' })}
          className='contents'
        />
      ),
    },
    {
      key: 'hideZero',
      kind: 'switch',
      toggle: {
        label: t('analysis.partySummary.hideZeroChip'),
        set: (value) => url.set({ hideZero: value, page: '' }),
        value: hideZero,
      },
      label: t('analysis.partySummary.hideZero'),
      hint: t('analysis.partySummary.hideZeroHint'),
      control: (
        <SwitchFilter
          label={t('analysis.partySummary.hideZero')}
          checked={hideZero}
          onChange={(value) => url.set({ hideZero: value, page: '' })}
        />
      ),
      on: hideZero,
      chips: (
        <FilterChip
          label=''
          text={t('analysis.partySummary.hideZeroChip')}
          onRemove={() => url.set({ hideZero: false, page: '' })}
        />
      ),
    },
    ...bookFilters,
  ];

  // The ⋯ menu ("In", "Xuất"): the filters of the screen without its page; the file holds every party.
  const exporter = useReportExport(
    'partySummary',
    read.status === 'ready'
      ? { ...body, page: undefined, limit: undefined }
      : null,
    t(
      sales
        ? 'analysis.partySummary.titleSales'
        : 'analysis.partySummary.title',
    ),
    { refresh: read.retry },
  );
  return (
    <ReportPage
      title={t(
        sales
          ? 'analysis.partySummary.titleSales'
          : 'analysis.partySummary.title',
      )}
      icon={UsersRoundIcon}
      exporting={exporter.button}
      filterBar={
        <ReportToolbar
          reportKey='accounting.reports.partySummary'
          main={
            <div className='flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center'>
              {sales ? null : (
                <Segmented
                  label={t('analysis.partySummary.partyType')}
                  value={partyType}
                  options={[
                    {
                      value: 'customer',
                      label: t('analysis.partySummary.party.customer'),
                    },
                    {
                      value: 'supplier',
                      label: t('analysis.partySummary.party.supplier'),
                    },
                  ]}
                  onChange={(value) =>
                    url.set({
                      partyType: value === 'customer' ? '' : value,
                      parties: [],
                      page: '',
                    })
                  }
                />
              )}
              <DateRangeField
                className='w-full sm:w-72 max-sm:[&_button>svg:first-child]:hidden'
                label={t('accountingReports.filters.range')}
                from={from}
                to={to}
                presets={presets}
                onChange={(start, end) => {
                  if (start && end) url.set({ from: start, to: end, page: '' });
                }}
              />
            </div>
          }
          filters={
            sales
              ? secondary.filter((item) =>
                  ['parties', 'hideZero', 'original'].includes(item.key),
                )
              : secondary
          }
          filtered={
            partyType !== 'customer' ||
            from !== month.from ||
            to !== month.to ||
            parties.length > 0 ||
            costCenters.length > 0 ||
            hideZero ||
            Boolean(financeBook)
          }
          onClear={url.clear}
        />
      }
    >
      <ReportState
        report={read}
        showing={Boolean(result)}
        empty={read.status === 'ready' && (result?.rows.length ?? 0) === 0}
        emptyTitle={t('analysis.partySummary.emptyTitle')}
      >
        {result ? (
          <div className='flex min-w-0 flex-col gap-3'>
            <ReportTable
              tableId={`accounting.reports.partySummary.${partyType}`}
              columns={columns}
              rows={result.rows}
              rowKey={(row) => row.party}
              hasTotal
              paging={{
                page: result.page,
                pageSize,
                count: result.count,
                onChange: paging.setPaging,
              }}
            />
          </div>
        ) : null}
      </ReportState>
      {exporter.dialog}
    </ReportPage>
  );
}
