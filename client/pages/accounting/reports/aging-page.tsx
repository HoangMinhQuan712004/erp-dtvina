import { useTranslation } from '@nocobase/i18n/client';
import { HourglassIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { Outlet } from 'react-router';

import { AgeTabs } from '#components/accounting-report/age-bar';
import { useReportFormat } from '#components/accounting-report/format';
import {
  ReportPage,
  ReportState,
} from '#components/accounting-report/report-frame';
import { useReportExport } from '#components/accounting-report/report-hooks';

import { AgingFilterBar } from './aging-filters.js';
import { rangeLabels, type AgingKind } from './aging-model.js';
import {
  AgingDetail,
  AgingSummary,
  type AgingViewProps,
} from './aging-view.js';
import { useAgingScreen } from './use-aging-screen.js';
import { useReportPaging } from './use-report-paging.js';

function AgingScreen({ kind }: { readonly kind: AgingKind }): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const screen = useAgingScreen(kind);
  const paging = useReportPaging();
  const { filters, first, read } = screen;
  const key = kind === 'receivable' ? 'agingReceivable' : 'agingPayable';
  const title = t(`accountingReports.${key}.title`);
  const exporter = useReportExport(
    filters.mode === 'summary' ? 'agingSummary' : 'agingDetail',
    screen.exporting,
    title,
    { refresh: read.retry },
  );
  const ranges = first?.ranges ?? filters.ranges;
  const labels = rangeLabels(ranges);
  const wholeRows = screen.sliceTotals.length
    ? screen.sliceTotals.reduce((max, tab) => Math.max(max, tab.rows), 0)
    : screen.all;
  const empty =
    read.status === 'ready' && screen.all === 0 && filters.slice === null;
  const sliceLabel = (slice: 'notDue' | number): string =>
    slice === 'notDue'
      ? t('accountingReports.aging.notDue')
      : t('accountingReports.aging.daysRange', { range: labels[slice] ?? '' });
  // accounts_receivable.py:105: with "In Party Currency" the amounts are in several currencies unless one party is picked, so there
  // is no total (nor an age tab, which is a total).
  const mixed = filters.inPartyCurrency && filters.parties.length !== 1;
  const viewProps: AgingViewProps = {
    kind,
    ranges,
    slice: filters.slice,
    groupByParty: filters.groupByParty,
    totals: mixed ? undefined : screen.totals,
    showRemarks: filters.showRemarks,
    showGlBalance: filters.showGlBalance,
    showFuturePayments: filters.showFuturePayments,
    currencyColumn: filters.inPartyCurrency || filters.partyAccount !== '',
    paging: {
      page: screen.page,
      pageSize: screen.pageSize,
      total: screen.rowCount,
      pageCount: first?.pageCount ?? 1,
      onChange: paging.setPaging,
    },
    groups: screen.groups,
  };
  return (
    <ReportPage
      title={title}
      icon={HourglassIcon}
      exporting={exporter.button}
      filterBar={
        <AgingFilterBar
          filters={filters}
          onChange={screen.update}
          onClear={screen.clear}
          onModeChange={screen.setMode}
          bookError={
            read.failure?.reason === 'ACCOUNTING_REPORT_FINANCE_BOOK_DEFAULT'
              ? t('docs.errors.ACCOUNTING_REPORT_FINANCE_BOOK_DEFAULT')
              : undefined
          }
          {...(filters.via === 'summary'
            ? { onBack: screen.backToSummary }
            : {})}
        />
      }
    >
      <div data-slot='aging-body' className='flex min-w-0 flex-col gap-4'>
        <ReportState
          report={read}
          showing={read.pages.length > 0}
          empty={empty}
          emptyTitle={t('accountingReports.aging.emptyTitle')}
        >
          {first && !mixed ? (
            <AgeTabs
              title={t('accountingReports.aging.barTitle')}
              allLabel={t('accountingReports.aging.allRanges')}
              allText={format.money(first.totals.outstanding)}
              allRows={wholeRows}
              pressed={filters.slice === null ? null : String(filters.slice)}
              onPress={(next) =>
                screen.update({
                  slice:
                    next === null
                      ? null
                      : next === 'notDue'
                        ? 'notDue'
                        : Number(next),
                })
              }
              tabs={screen.sliceTotals.map((slice) => ({
                key: String(slice.slice),
                label: sliceLabel(slice.slice),
                amount: slice.amount,
                text: format.money(slice.amount),
                rows: slice.rows,
              }))}
            />
          ) : null}
          {screen.rowCount === 0 ? (
            <p
              data-slot='aging-none'
              className='py-8 text-center text-sm text-muted-foreground'
            >
              {t('accountingReports.aging.noneInSlice', {
                label: filters.slice === null ? '' : sliceLabel(filters.slice),
              })}
            </p>
          ) : filters.mode === 'detail' ? (
            <AgingDetail rows={screen.items} props={viewProps} />
          ) : (
            <AgingSummary
              rows={screen.summaryRows}
              props={viewProps}
              onOpen={screen.openParty}
            />
          )}
        </ReportState>
      </div>
      {exporter.dialog}
      <Outlet />
    </ReportPage>
  );
}

export function AgingReceivablePage(): ReactElement {
  return <AgingScreen kind='receivable' />;
}

export function AgingPayablePage(): ReactElement {
  return <AgingScreen kind='payable' />;
}
