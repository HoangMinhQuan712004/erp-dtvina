import { useTranslation } from '@nocobase/i18n/client';
import { ArrowLeftIcon, HourglassIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { Outlet } from 'react-router';

import { AgeBar } from '#components/accounting-report/age-bar';
import { useReportFormat } from '#components/accounting-report/format';
import {
  ReportPage,
  ReportState,
} from '#components/accounting-report/report-frame';
import {
  useElementWidth,
  useReportExport,
} from '#components/accounting-report/report-hooks';
import { Button } from '#components/ui/button';

import { agingLayout } from './aging-layout.js';
import { AgingFilterBar, ModeSwitch } from './aging-filters.js';
import { rangeLabels, slicesOf, type AgingKind } from './aging-model.js';
import {
  AgingDetail,
  AgingSummary,
  SliceChip,
  type AgingViewProps,
} from './aging-view.js';
import { useAgingScreen } from './use-aging-screen.js';

const READINGS = ['ageing', 'outstanding', 'notDue', 'advance'] as const;

function AgingScreen({ kind }: { readonly kind: AgingKind }): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const screen = useAgingScreen(kind);
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const { filters, first, read } = screen;
  const key = kind === 'receivable' ? 'agingReceivable' : 'agingPayable';
  const title = t(`accountingReports.${key}.title`);
  const exporter = useReportExport(
    filters.mode === 'summary' ? 'agingSummary' : 'agingDetail',
    screen.exporting,
    title,
  );
  const ranges = first?.ranges ?? filters.ranges;
  const labels = rangeLabels(ranges);
  const empty = read.status === 'ready' && screen.all === 0;
  const layout = agingLayout(
    width,
    filters.mode,
    ranges.length,
    filters.showGlBalance,
  );
  const sliceLabel = (slice: 'notDue' | number): string =>
    slice === 'notDue'
      ? t('accountingReports.aging.notDue')
      : t('accountingReports.aging.daysRange', { range: labels[slice] ?? '' });
  const viewProps: AgingViewProps = {
    kind,
    ranges,
    width,
    slice: filters.slice,
    totals: screen.totals,
    showRemarks: filters.showRemarks,
    showGlBalance: filters.showGlBalance,
    more: {
      loading: read.loadingMore,
      failure: read.moreFailure,
      load: read.loadMore,
      shown: screen.readRows,
      all: screen.all,
      filling: screen.filling,
    },
  };
  return (
    <ReportPage
      title={title}
      description={t(`accountingReports.${key}.description`)}
      icon={HourglassIcon}
      readings={READINGS.map((term) => ({
        term: t(`accountingReports.aging.reading.${term}`),
        meaning: t(`accountingReports.aging.reading.${term}Meaning`, {
          which: t(
            kind === 'receivable'
              ? 'accountingReports.aging.whichReceivable'
              : 'accountingReports.aging.whichPayable',
          ),
        }),
      }))}
      exporting={exporter.button}
      filterBar={
        <div className='flex min-w-0 flex-col gap-3'>
          <div className='flex flex-wrap items-center gap-3'>
            <ModeSwitch mode={filters.mode} onChange={screen.setMode} />
            {filters.mode === 'detail' && filters.via === 'summary' ? (
              <Button
                type='button'
                variant='ghost'
                data-slot='aging-back'
                className='pointer-coarse:min-h-11'
                onClick={screen.backToSummary}
              >
                <ArrowLeftIcon aria-hidden />
                {t('accountingReports.aging.backToSummary')}
              </Button>
            ) : null}
          </div>
          <AgingFilterBar
            filters={filters}
            onChange={screen.update}
            onClear={screen.clear}
          />
        </div>
      }
    >
      <div ref={ref} data-slot='aging-body' className='flex min-w-0 flex-col gap-4'>
        <ReportState
          report={read}
          empty={empty}
          emptyTitle={t('accountingReports.aging.emptyTitle')}
          summary={t('accountingReports.aging.emptyText', {
            date: format.date(filters.reportDate),
          })}
          onClearFilters={screen.clear}
          onExport={exporter.start}
        >
          {first ? (
            <AgeBar
              title={t('accountingReports.aging.barTitle')}
              total={format.money(first.totals.outstanding)}
              hint={t('accountingReports.aging.barHint')}
              aged={ranges.length + 1}
              pressed={filters.slice === null ? null : String(filters.slice)}
              onPress={(next) =>
                screen.update({
                  slice:
                    next === null ? null : next === 'notDue' ? 'notDue' : Number(next),
                })
              }
              slices={slicesOf(first.totals).map((slice) => ({
                key: String(slice.key),
                index: slice.key,
                amount: slice.amount,
                label: sliceLabel(slice.key),
                text: format.money(slice.amount),
              }))}
            />
          ) : null}
          {filters.slice !== null ? (
            <div className='flex flex-wrap items-center gap-3'>
              <SliceChip
                label={sliceLabel(filters.slice)}
                onClear={() => screen.update({ slice: null })}
              />
              {screen.filling ? null : (
                <span role='status' className='text-sm text-muted-foreground'>
                  {t(
                    filters.mode === 'detail'
                      ? 'accountingReports.aging.sliceCountDetail'
                      : 'accountingReports.aging.sliceCountSummary',
                    { count: screen.rowCount },
                  )}
                </span>
              )}
            </div>
          ) : null}
          {screen.rowCount === 0 && !screen.filling ? (
            <p
              data-slot='aging-none'
              className='py-8 text-center text-sm text-muted-foreground'
            >
              {t('accountingReports.aging.noneInSlice', {
                label: filters.slice === null ? '' : sliceLabel(filters.slice),
              })}
            </p>
          ) : filters.mode === 'detail' ? (
            <AgingDetail items={screen.items} props={viewProps} layout={layout} />
          ) : (
            <AgingSummary
              rows={screen.summaryRows}
              props={viewProps}
              layout={layout}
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
