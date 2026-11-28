import { ApiClientError, useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  AlarmClockIcon,
  HandCoinsIcon,
  LandmarkIcon,
  ReceiptTextIcon,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useState,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link } from 'react-router';

import { StatStrip, StatTile } from '#components/stat-tile';
import type { Tone } from '#components/tone';
import { Skeleton } from '#components/ui/skeleton';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#components/ui/tooltip';
import { useDataChange } from '#hooks/use-data-changes';
import { buildListPath, useListData } from '#hooks/use-list-data';

import { todayKey, yearStart, type TrialResult } from '../reports/model.js';
import type { AgingSummaryPage } from '../reports/aging-model.js';
import { useRoutePaths } from './use-route-paths.js';

/**
 * The figures at the head of the Kế toán home (docs/design/accounting-ui.md 9): what customers owe, what is owed to suppliers,
 * the money on hand and the sales invoices past their due day. Each comes from the books through the report API (the same
 * answer the report behind it gives), so a tile and its report always agree, and opens that report already filtered.
 * A tile whose report the viewer may not open is not drawn; with none left, nor is the strip.
 */

type Read<T> =
  | { readonly state: 'loading' }
  | { readonly state: 'error'; readonly status: number }
  | { readonly state: 'ready'; readonly data: T };

/** One GET of the report API, read again when the books change. */
function useReportRead<T>(
  path: string,
  query: Readonly<Record<string, string>>,
  enabled: boolean,
): Read<T> {
  const api = useApiClient();
  const key = JSON.stringify(query);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    readonly key: string;
    readonly read: Read<T>;
  }>();
  // Posted entries change the figures: the books' change announcements refresh the tile.
  useDataChange(
    ['documents/salesInvoice', 'documents/purchaseInvoice', 'documents/journalEntry', 'documents/paymentEntry'],
    () => setAttempt((count) => count + 1),
  );
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void api
      .request<{ data: T }>({
        path,
        query: JSON.parse(key) as Record<string, string>,
        signal: controller.signal,
      })
      .then(
        ({ data }) => {
          if (!controller.signal.aborted)
            setResult({ key: `${key}|${attempt}`, read: { state: 'ready', data } });
        },
        (error: unknown) => {
          if (controller.signal.aborted) return;
          setResult({
            key: `${key}|${attempt}`,
            read: {
              state: 'error',
              status: error instanceof ApiClientError ? (error.status ?? 0) : 0,
            },
          });
        },
      );
    return () => controller.abort();
  }, [api, path, key, enabled, attempt]);
  // The figure on screen stays while a fresh one is read (a post elsewhere changed it); there is none before the first read.
  return enabled && result ? result.read : { state: 'loading' };
}

interface TileProps {
  readonly name: string;
  readonly icon: ComponentType<{ readonly className?: string }>;
  readonly tone: Tone;
  readonly label: string;
  readonly value: ReactNode;
  readonly hint?: ReactNode;
  readonly to: string;
}

function Tile({ name, icon, tone, label, value, hint, to }: TileProps): ReactElement {
  return (
    <Link
      to={to}
      data-stat={name}
      className='group/stat-link flex min-w-0 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:flex-1'
    >
      <StatTile
        icon={icon}
        tone={tone}
        label={label}
        value={value}
        {...(hint ? { hint } : {})}
        className='flex-1 group-hover/stat-link:bg-hover'
      />
    </Link>
  );
}

function Failed(): ReactElement {
  const { t } = useTranslation();
  return (
    <Tooltip>
      <TooltipTrigger render={<span />}>
        —<span className='sr-only'>{t('accountingReports.home.failed')}</span>
      </TooltipTrigger>
      <TooltipContent>{t('accountingReports.home.failed')}</TooltipContent>
    </Tooltip>
  );
}

const WAITING = <Skeleton className='my-1 h-6 w-24' />;

/** The accounts of the cash and bank, as the trial balance names them (111 and 112 of the chart). */
const CASH_NUMBERS = ['111', '112'] as const;

export function AccountingStats(): ReactElement | null {
  const { t, i18n } = useTranslation();
  const paths = useRoutePaths([
    'accountingGeneralLedger',
    'accountingAgingReceivable',
    'accountingAgingPayable',
    'salesInvoices',
  ]);
  const ledger = paths.get('accountingGeneralLedger');
  const receivablePath = paths.get('accountingAgingReceivable');
  const payablePath = paths.get('accountingAgingPayable');
  const invoices = paths.get('salesInvoices');
  const today = todayKey();
  const money = useMemo(() => new Intl.NumberFormat(i18n.language), [i18n.language]);

  // Whoever may open one report may read the report API (the same right guards both).
  const reports = Boolean(ledger ?? receivablePath ?? payablePath);
  const aging = (type: 'receivable' | 'payable') => ({
    accountType: type,
    mode: 'summary',
    reportDate: today,
    limit: '1',
  });
  const receivable = useReportRead<AgingSummaryPage>(
    'accounting/reports/aging',
    aging('receivable'),
    reports && Boolean(receivablePath),
  );
  const payable = useReportRead<AgingSummaryPage>(
    'accounting/reports/aging',
    aging('payable'),
    reports && Boolean(payablePath),
  );
  const trial = useReportRead<TrialResult>(
    'accounting/reports/trialBalance',
    { from: yearStart(), to: today },
    reports && Boolean(ledger),
  );
  const overdueScopes = useMemo(() => ['documents/salesInvoice'], []);
  const overdue = useListData<{ data: { total?: number; totalCapped?: boolean } }>(
    invoices
      ? buildListPath('documents/salesInvoice/records', {
          filter: JSON.stringify([
            { field: 'paymentStatus', op: 'in', value: ['overdue'] },
          ]),
          limit: 1,
          count: 'true',
        })
      : '',
    { active: Boolean(invoices && reports), scopes: overdueScopes },
  );

  if (!reports) return null;
  // No book yet (nothing posted): no figures to show, so no strip (docs/design/accounting-ui.md 9).
  const noBooks =
    trial.state === 'ready' && trial.data.rows.length === 0;
  if (noBooks) return null;

  const cashRows =
    trial.state === 'ready'
      ? trial.data.rows.filter((row) => CASH_NUMBERS.includes(row.number as never))
      : [];
  const cash = cashRows.reduce(
    (sum, row) => sum + row.closingDebit - row.closingCredit,
    0,
  );
  const cashLink =
    ledger && cashRows.length
      ? `${ledger}?${new URLSearchParams({
          accounts: cashRows.map((row) => row.account).join(','),
          from: yearStart(),
          to: today,
        })}`
      : ledger;

  const value = (read: Read<AgingSummaryPage>) =>
    read.state === 'ready'
      ? money.format(read.data.totals.outstanding)
      : read.state === 'error'
        ? <Failed />
        : WAITING;
  const parties = (read: Read<AgingSummaryPage>, key: string) =>
    read.state === 'ready' && read.data.total > 0
      ? t(key, { count: read.data.total })
      : undefined;
  const overdueCount = overdue.data?.data;
  const overdueText =
    overdueCount?.total === undefined
      ? overdue.error
        ? <Failed />
        : WAITING
      : `${money.format(overdueCount.total)}${overdueCount.totalCapped ? '+' : ''}`;

  const tiles = [
    receivablePath ? (
      <Tile
        key='receivable'
        name='receivable'
        icon={HandCoinsIcon}
        tone='green'
        label={t('accountingReports.home.stats.receivable')}
        value={value(receivable)}
        hint={parties(receivable, 'accountingReports.home.stats.customers')}
        to={`${receivablePath}?mode=summary`}
      />
    ) : null,
    payablePath ? (
      <Tile
        key='payable'
        name='payable'
        icon={ReceiptTextIcon}
        tone='blue'
        label={t('accountingReports.home.stats.payable')}
        value={value(payable)}
        hint={parties(payable, 'accountingReports.home.stats.suppliers')}
        to={`${payablePath}?mode=summary`}
      />
    ) : null,
    ledger && (trial.state !== 'ready' || cashRows.length) ? (
      <Tile
        key='cash'
        name='cash'
        icon={LandmarkIcon}
        tone='teal'
        label={t('accountingReports.home.stats.cash')}
        value={
          trial.state === 'ready' ? money.format(cash) : trial.state === 'error' ? <Failed /> : WAITING
        }
        to={cashLink ?? ledger}
      />
    ) : null,
    invoices ? (
      <Tile
        key='overdue'
        name='overdue'
        icon={AlarmClockIcon}
        tone='rose'
        label={t('accountingReports.home.stats.overdue')}
        value={overdueText}
        to={`${invoices}?${new URLSearchParams({
          filter: JSON.stringify([
            { field: 'paymentStatus', op: 'in', value: ['overdue'] },
          ]),
        })}`}
      />
    ) : null,
  ].filter(Boolean);
  if (!tiles.length) return null;
  return (
    <StatStrip label={t('accountingReports.home.stats.label')}>{tiles}</StatStrip>
  );
}

/**
 * "Phải trả đến hạn" for the Mua hàng home (docs/design/accounting-ui.md 9): what is owed to suppliers and already due.
 * Not drawn without the right to open the payable ageing, nor while the books are empty.
 */
export function PayableDueTile(): ReactElement | null {
  const { t, i18n } = useTranslation();
  const paths = useRoutePaths(['accountingAgingPayable']);
  const payablePath = paths.get('accountingAgingPayable');
  const read = useReportRead<AgingSummaryPage>(
    'accounting/reports/aging',
    {
      accountType: 'payable',
      mode: 'summary',
      reportDate: todayKey(),
      limit: '1',
    },
    Boolean(payablePath),
  );
  if (!payablePath) return null;
  const money = new Intl.NumberFormat(i18n.language);
  if (read.state === 'ready' && read.data.totals.outstanding === 0 && read.data.total === 0)
    return null;
  return (
    <Tile
      name='payableDue'
      icon={AlarmClockIcon}
      tone='blue'
      label={t('accountingReports.home.stats.payableDue')}
      value={
        read.state === 'ready'
          ? money.format(read.data.totals.outstanding - read.data.totals.notDue)
          : read.state === 'error'
            ? <Failed />
            : WAITING
      }
      to={`${payablePath}?mode=summary`}
    />
  );
}
