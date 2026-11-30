import { useTranslation } from '@nocobase/i18n/client';
import { BookOpenTextIcon, UsersRoundIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { Outlet } from 'react-router';
import { cn } from 'cn';

import {
  useReportFormat,
  type ReportFormat,
} from '#components/accounting-report/format';
import {
  ReportPage,
  ReportState,
} from '#components/accounting-report/report-frame';
import { useReportExport } from '#components/accounting-report/report-hooks';

import { LedgerFilterBar } from './ledger-filters.js';
import { LedgerResult, type LedgerKind } from './ledger-view.js';
import type { LedgerView } from './ledger-items.js';
import { netOf } from './model.js';
import { useLedgerScreen } from './use-ledger-screen.js';
import { useReportPaging } from './use-report-paging.js';

/**
 * The figures of the whole period above the lines (the server's `summary`, for every page at once), so the answer to
 * "how much, in the end?" is the first thing on the screen and not the last row after a long scroll.
 */
function Summary({
  view,
  format,
}: {
  readonly view: LedgerView;
  readonly format: ReportFormat;
}): ReactElement | null {
  const { t } = useTranslation();
  const { summary } = view;
  if (!summary) return null;
  // Four figures in one row; a ledger that names no account has no opening or closing balance that means anything,
  // so those two are not drawn (no empty cell), and the two sums stand alone.
  const withBalance = view.openingCounted;
  const figures = [
    ...(withBalance
      ? [
          {
            key: 'opening',
            label: t('accountingReports.rows.opening'),
            text: format.balanceText(netOf(summary.opening)),
          },
        ]
      : []),
    {
      key: 'debit',
      label: t('accountingReports.summary.debit'),
      text: format.money(summary.total.debit),
    },
    {
      key: 'credit',
      label: t('accountingReports.summary.credit'),
      text: format.money(summary.total.credit),
    },
    ...(withBalance
      ? [
          {
            key: 'closing',
            label: t('accountingReports.rows.closing'),
            text: format.balanceText(netOf(summary.closing)),
          },
        ]
      : []),
  ];
  return (
    <dl
      data-slot='ledger-summary'
      className={cn(
        'grid grid-cols-2 gap-x-3 gap-y-2 rounded-lg border bg-card px-3 py-2 sm:gap-x-6',
        withBalance ? 'sm:grid-cols-4' : 'sm:grid-cols-2',
      )}
    >
      {figures.map((figure) => (
        <div key={figure.key} data-figure={figure.key} className='flex min-w-0 flex-col'>
          <dt className='truncate text-xs text-muted-foreground'>{figure.label}</dt>
          <dd className='truncate text-sm font-semibold tabular-nums sm:text-base' title={figure.text}>
            {figure.text}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function LedgerScreen({ kind }: { readonly kind: LedgerKind }): ReactElement {
  const { t } = useTranslation();
  const format = useReportFormat();
  const screen = useLedgerScreen(kind);
  const paging = useReportPaging();
  const { filters } = screen;
  const exporter = useReportExport(kind, screen.exporting, t(`accountingReports.${kind}.title`),
  { refresh: screen.read.retry },
  );
  const empty = screen.read.status === 'ready' && screen.view.rows === 0;
  const range = `${format.date(filters.from)} – ${format.date(filters.to)}`;
  return (
    <ReportPage
      title={t(`accountingReports.${kind}.title`)}
      description={t(`accountingReports.${kind}.description`)}
      icon={kind === 'generalLedger' ? BookOpenTextIcon : UsersRoundIcon}
      readings={[
        { term: t('accountingReports.reading.debit'), meaning: t('accountingReports.reading.debitMeaning') },
        { term: t('accountingReports.reading.credit'), meaning: t('accountingReports.reading.creditMeaning') },
        { term: t('accountingReports.reading.balance'), meaning: t('accountingReports.reading.balanceMeaning') },
        { term: t('accountingReports.reading.opening'), meaning: t('accountingReports.reading.openingMeaning') },
        ...(kind === 'generalLedger'
          ? [{ term: t('accountingReports.reading.against'), meaning: t('accountingReports.reading.againstMeaning') }]
          : [{ term: t('accountingReports.reading.due'), meaning: t('accountingReports.reading.dueMeaning') }]),
      ]}
      exporting={exporter.button}
      filterBar={
        <LedgerFilterBar
          kind={kind}
          filters={filters}
          onChange={screen.update}
          onClear={screen.clear}
          bookError={
            screen.read.failure?.reason ===
            'ACCOUNTING_REPORT_FINANCE_BOOK_DEFAULT'
              ? t('docs.errors.ACCOUNTING_REPORT_FINANCE_BOOK_DEFAULT')
              : undefined
          }
        />
      }
    >
      <div data-slot='ledger-body' className='flex min-w-0 flex-col gap-4'>
        {screen.read.status === 'ready' && !empty ? (
          <Summary view={screen.view} format={format} />
        ) : null}
        <ReportState
          report={screen.read}
          showing={screen.read.pages.length > 0}
          empty={empty}
          emptyTitle={t('accountingReports.empty.title')}
          summary={t('accountingReports.empty.text', { range })}
          onClearFilters={screen.clear}
          onExport={exporter.start}
        >
          <LedgerResult
            view={screen.view}
            kind={kind}
            collapsed={screen.collapsed}
            onToggle={screen.toggle}
            sort={screen.sort}
            onSort={screen.setSort}
            chosen={{ accounts: filters.accounts.length, parties: filters.parties.length }}
            paging={{
              page: screen.page,
              pageSize: screen.pageSize,
              onChange: paging.setPaging,
            }}
          />
        </ReportState>
      </div>
      {exporter.dialog}
      <Outlet />
    </ReportPage>
  );
}

export function GeneralLedgerPage(): ReactElement {
  return <LedgerScreen kind='generalLedger' />;
}

export function PartyLedgerPage(): ReactElement {
  return <LedgerScreen kind='partyLedger' />;
}
