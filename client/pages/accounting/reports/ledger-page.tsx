import { useTranslation } from '@nocobase/i18n/client';
import { BookOpenTextIcon, UsersRoundIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { Outlet } from 'react-router';

import {
  useReportFormat,
  type ReportFormat,
} from '#components/accounting-report/format';
import { SelectField } from '#components/accounting-report/filters';
import {
  ReportPage,
  ReportState,
} from '#components/accounting-report/report-frame';
import { useReportExport } from '#components/accounting-report/report-hooks';

import { LedgerFilterBar } from './ledger-filters.js';
import { LedgerResult, type LedgerKind } from './ledger-view.js';
import type { LedgerView } from './ledger-items.js';
import { netOf, type GroupBy } from './model.js';
import { useLedgerScreen } from './use-ledger-screen.js';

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
  const figures = [
    ...(view.openingCounted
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
    ...(view.openingCounted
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
      className='grid grid-cols-2 gap-x-6 gap-y-3 rounded-lg border bg-card p-3 sm:grid-cols-4'
    >
      {figures.map((figure) => (
        <div key={figure.key} data-figure={figure.key} className='flex min-w-0 flex-col'>
          <dt className='text-xs text-muted-foreground'>{figure.label}</dt>
          <dd className='text-base font-semibold break-words tabular-nums'>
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
  const { filters } = screen;
  const exporter = useReportExport(kind, screen.exporting, t(`accountingReports.${kind}.title`));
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
        />
      }
    >
      <div data-slot='ledger-body' className='flex min-w-0 flex-col gap-4'>
        {screen.read.status === 'ready' && !empty ? (
          <Summary view={screen.view} format={format} />
        ) : null}
        {kind === 'generalLedger' ? (
          <div data-slot='ledger-grouping' className='flex flex-wrap items-center gap-2'>
            <span className='text-sm text-muted-foreground'>
              {t('accountingReports.filters.groupBy')}
            </span>
            <SelectField
              label={t('accountingReports.filters.groupBy')}
              value={filters.groupBy}
              options={[
                { value: 'none', label: t('accountingReports.filters.groupNone') },
                { value: 'account', label: t('accountingReports.filters.groupAccount') },
                { value: 'party', label: t('accountingReports.filters.groupParty') },
                { value: 'voucher', label: t('accountingReports.filters.groupVoucher') },
              ]}
              onChange={(value) => screen.update({ groupBy: value as GroupBy })}
            />
          </div>
        ) : null}
        <ReportState
          report={screen.read}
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
            more={{
              loading: screen.read.loadingMore,
              failure: screen.read.moreFailure,
              load: screen.read.loadMore,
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
