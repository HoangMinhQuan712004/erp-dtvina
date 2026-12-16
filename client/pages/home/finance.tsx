import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  CircleCheckIcon,
  CircleAlertIcon,
  ChevronRightIcon,
  HandCoinsIcon,
  ReceiptTextIcon,
} from 'lucide-react';
import { useMemo, type ReactElement } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';
import { resolveDocumentLinks } from '#lib/document-links';

import { useRouteAccess, useRouteTree } from '../../routing/route-context.js';
import { routeKey } from '../../routing/route-navigation.js';
import { BlockError, Line, Tile } from './block.js';
import { useFailedAt } from './hooks.js';
import { useMoney } from './format.js';
import {
  afterPaying,
  moneyOnHand,
  balancePoints,
  sinceMonthStart,
  type BalanceDay,
  type BalanceDrop,
  type Debt,
  type Finance,
} from './model.js';
import { useFeatureOff } from '#lib/features';

export type { Finance } from './model.js';

/**
 * "Tình hình tài chính": the money on hand (cash and bank) with what it covers, the cash and bank balance of the last 30 days as
 * a small line, and what is overdue to collect and to pay, each figure opening the report it is read from. Only a viewer of
 * the accounting reports asks for it; while the books hold no entry the answer is null and the strip keeps its place as a short empty state with the way to the
 * opening balances (the block never disappears, so the page below does not move).
 */
const REPORTS_VIEW = {
  resource: { type: 'settings', id: 'accounting.reports' },
  action: 'view',
} as const;

const SCOPES = [
  'documents/salesInvoice',
  'documents/purchaseInvoice',
  'documents/paymentEntry',
  'documents/journalEntry',
];

/** The reports the figures open, resolved by route name so page permission still decides. */
const REPORTS = [
  { type: 'receivable', title: '', list: 'accountingAgingReceivable' },
  { type: 'payable', title: '', list: 'accountingAgingPayable' },
  { type: 'reports', title: '', list: 'accountingTrialBalance' },
  { type: 'openingInvoices', title: '', list: 'accountingOpeningInvoices' },
];

/**
 * The box and the grid of the strip, shared by the strip and by what stands in its place while it loads. The placeholder
 * is built of the same boxes with the same line heights (`Line` is exactly one line of the text it stands for), so the
 * figures arriving change no height at any width: the size comes from the layout, not from a guessed `min-h`.
 */
const FRAME = 'min-w-0 rounded-xl border bg-card p-5';
const GRID =
  'grid items-center gap-x-8 gap-y-5 min-[1024px]:grid-cols-[auto_minmax(14rem,1fr)_auto_auto_auto]';

/** The height of the chart and its day marks under it (`h-14` + `mt-1` + `h-4`), kept when there is no chart to draw. */
const TREND_HEIGHT = 'h-[4.75rem]';

export function HomeFinance(): ReactElement | null {
  const reports = useCan(REPORTS_VIEW);
  const noAccounting = useFeatureOff('accounting');
  if (noAccounting) return null;
  // While the permission is still being answered the strip keeps its place as the placeholder: leaving it out and then
  // drawing it pushed the whole page below it down (CLS).
  return reports.can || reports.isPending ? (
    <FinanceBlock pending={reports.isPending && !reports.can} />
  ) : null;
}

function FinanceBlock({
  pending,
}: {
  readonly pending: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  const routes = useRouteTree();
  const { denied } = useRouteAccess();
  const links = useMemo(
    () => resolveDocumentLinks(routes, denied, routeKey, REPORTS),
    [routes, denied],
  );
  const read = useListData<{ data: Finance | null }>('accounting/homeFinance', {
    scopes: SCOPES,
    remember: true,
    active: !pending,
  });
  const failedAt = useFailedAt(Boolean(read.error) && !read.data);
  const data = read.data?.data;
  const title = t('homeDashboard.finance.title');
  if (pending)
    return (
      <FinanceSkeleton
        title={title}
        linked={{
          receivable: Boolean(links.listPath('receivable')),
          payable: Boolean(links.listPath('payable')),
          reports: Boolean(links.listPath('reports')),
        }}
      />
    );
  // The books hold no entry: the strip keeps its place with a short empty state of the same size, so the page below does not jump.
  if (read.data && !data)
    return (
      <FinanceEmpty
        title={title}
        openingPath={links.listPath('openingInvoices')}
      />
    );
  if (!data)
    return read.error ? (
      <BlockError
        title={t('homeDashboard.finance.failed')}
        at={failedAt}
        onRetry={() => void read.reload()}
      />
    ) : (
      <FinanceSkeleton
        title={title}
        linked={{
          receivable: Boolean(links.listPath('receivable')),
          payable: Boolean(links.listPath('payable')),
          reports: Boolean(links.listPath('reports')),
        }}
      />
    );
  return <FinanceStrip data={data} links={links} title={title} />;
}

/** What stands where the strip would be while the books have no entry: as tall as the strip, one line of why and the way in. */
function FinanceEmpty({
  title,
  openingPath,
}: {
  readonly title: string;
  readonly openingPath: string | undefined;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <section
      data-slot='home-finance'
      data-empty
      aria-label={title}
      className={cn(FRAME, 'flex min-h-36 items-center')}
    >
      <div className='flex min-w-0 flex-1 flex-wrap items-center gap-x-6 gap-y-3'>
        <Tile icon={CircleAlertIcon} size='lg' />
        <div className='min-w-0 flex-1'>
          <p className='font-heading text-sm font-semibold'>
            {t('homeDashboard.finance.empty.title')}
          </p>
          <p className='text-sm text-muted-foreground'>
            {t('homeDashboard.finance.empty.body')}
          </p>
        </div>
        {openingPath ? (
          <Link
            to={openingPath}
            className='inline-flex min-h-8 pointer-coarse:min-h-11 items-center gap-1 rounded-md px-1 text-sm font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50'
          >
            {t('homeDashboard.finance.empty.action')}
            <ChevronRightIcon aria-hidden className='size-4' />
          </Link>
        ) : null}
      </div>
    </section>
  );
}

export function FinanceSkeleton({
  title,
  linked,
}: {
  readonly title: string;
  readonly linked: Readonly<
    Record<'receivable' | 'payable' | 'reports', boolean>
  >;
}): ReactElement {
  return (
    <section
      data-slot='home-finance'
      data-skeleton
      aria-busy
      aria-label={title}
      className={FRAME}
    >
      <div className={GRID}>
        <div className='min-w-0'>
          <p className='text-sm'>
            <Line className='w-24' />
          </p>
          <p className='font-heading text-28 font-semibold'>
            <Line className='w-40' />
          </p>
          <p className='flex items-center gap-1.5 text-sm'>
            <span className='flex-1'>
              <Line className='w-40' />
            </span>
          </p>
        </div>
        <div className='min-w-0'>
          <Skeleton className='h-14' />
          <div className='mt-1 h-4' />
        </div>
        {(['receivable', 'payable'] as const).map((name) => (
          <div key={name} className='min-w-0'>
            <div
              className={cn(linked[name] && 'pointer-coarse:min-h-11', 'block')}
            >
              <span className='flex items-center gap-2'>
                <Skeleton className='size-6 shrink-0' />
                <Skeleton className='h-4 w-28' />
              </span>
            </div>
            <p className='font-heading text-xl font-semibold'>
              <Line className='w-20' />
            </p>
            <p className='max-w-48 text-xs'>
              <Line className='w-full' />
            </p>
          </div>
        ))}
        {linked.reports ? (
          <Skeleton className='h-11 w-24 self-center min-[1024px]:justify-self-end' />
        ) : null}
      </div>
    </section>
  );
}

function FinanceStrip({
  data,
  links,
  title,
}: {
  readonly data: Finance;
  readonly links: ReturnType<typeof resolveDocumentLinks>;
  readonly title: string;
}): ReactElement {
  const { t } = useTranslation();
  const money = useMoney(data.currency);
  const { figure, unit } = money;
  const onHand = moneyOnHand(data);
  const left = afterPaying(data);
  // "14/11": the sketch's axis writes day and month with a slash in every language (`Intl` wrote "14-11" for some).
  const day = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  // What the sketch does not draw, kept for the pointer: how much is cash and how much is in the bank with the change since
  // the month began, and the figures behind "đủ trả hết".
  const cashAndBank = (['cash', 'bank'] as const)
    .map((name) => {
      const balance = data[name];
      const change = sinceMonthStart(balance);
      return `${t(`homeDashboard.finance.${name}`)} ${money.withUnit(balance.amount)}, ${t(
        change >= 0 ? 'homeDashboard.finance.up' : 'homeDashboard.finance.down',
        { amount: money.withUnit(Math.abs(change)) },
      )}`;
    })
    .join('\n');
  const coverDetail =
    left >= 0
      ? t('homeDashboard.finance.covers', {
          payable: money.withUnit(data.payable.outstanding),
          left: money.withUnit(left),
        })
      : t('homeDashboard.finance.short', {
          payable: money.withUnit(data.payable.outstanding),
          lack: money.withUnit(-left),
        });
  return (
    <section data-slot='home-finance' aria-label={title} className={FRAME}>
      <h2 className='sr-only'>{title}</h2>
      <div className={GRID}>
        <div className='min-w-0'>
          <p className='text-sm text-muted-foreground'>
            {t('homeDashboard.finance.onHand')}
          </p>
          <p
            data-figure='onHand'
            title={cashAndBank}
            className='font-heading text-28 font-semibold text-primary tabular-nums'
          >
            {figure(onHand)}
            <span className='ml-1.5 text-16 font-normal text-muted-foreground'>
              {unit}
            </span>
          </p>
          <p
            data-figure='cover'
            title={coverDetail}
            className='flex items-center gap-1.5 text-sm whitespace-nowrap'
          >
            {left >= 0 ? (
              <CircleCheckIcon
                aria-hidden
                className='size-4 shrink-0 text-(--status-success)'
              />
            ) : (
              <CircleAlertIcon
                aria-hidden
                className='size-4 shrink-0 text-(--status-cancelled-foreground)'
              />
            )}
            {left >= 0
              ? t('homeDashboard.finance.coversShort')
              : t('homeDashboard.finance.shortShort')}
          </p>
        </div>
        {data.daily && data.daily.length > 1 ? (
          <Trend
            daily={data.daily}
            drop={data.dropDay}
            unit={unit}
            figure={figure}
            day={day}
          />
        ) : (
          <div aria-hidden className={TREND_HEIGHT} />
        )}
        <Overdue
          name='receivable'
          debt={data.receivable}
          to={links.listPath('receivable')}
          figure={figure}
          icon={HandCoinsIcon}
        />
        <Overdue
          name='payable'
          debt={data.payable}
          to={links.listPath('payable')}
          figure={figure}
          icon={ReceiptTextIcon}
        />
        {links.listPath('reports') ? (
          <Link
            to={links.listPath('reports')!}
            className='inline-flex min-h-8 pointer-coarse:min-h-11 items-center gap-0.5 self-center text-sm font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 min-[1024px]:justify-self-end'
          >
            {t('homeDashboard.finance.reports')}
            <ChevronRightIcon aria-hidden className='size-4' />
          </Link>
        ) : null}
      </div>
    </section>
  );
}

function Overdue({
  name,
  debt,
  to,
  figure,
  icon,
}: {
  readonly name: 'receivable' | 'payable';
  readonly debt: Debt;
  readonly to: string | undefined;
  readonly figure: (value: number) => string;
  readonly icon: typeof HandCoinsIcon;
}): ReactElement {
  const { t } = useTranslation();
  const top = debt.topOverdue
    ? t('homeDashboard.finance.top', {
        name: debt.topOverdue.name,
        amount: figure(debt.topOverdue.amount),
      })
    : '';
  const label = (
    <span className='flex items-center gap-2 text-sm'>
      <Tile
        icon={icon}
        size='sm'
        className={
          debt.overdue > 0
            ? 'bg-[color-mix(in_srgb,var(--status-cancelled)_12%,var(--card))] text-(--status-cancelled-foreground)'
            : undefined
        }
      />
      {t(`homeDashboard.finance.${name}Overdue`)}
      {to ? (
        <ChevronRightIcon
          aria-hidden
          className='size-3.5 text-muted-foreground'
        />
      ) : null}
    </span>
  );
  return (
    <div data-figure={`${name}Overdue`} className='min-w-0'>
      {to ? (
        <Link
          to={to}
          className='block rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11'
        >
          {label}
        </Link>
      ) : (
        label
      )}
      <p
        className={cn(
          'font-heading text-xl font-semibold tabular-nums',
          debt.overdue > 0 && 'text-(--status-cancelled-foreground)',
        )}
      >
        {figure(debt.overdue)}
      </p>
      {top ? (
        <p
          title={top}
          className='max-w-48 truncate text-xs text-muted-foreground'
        >
          {top}
        </p>
      ) : (
        <p aria-hidden className='h-4' />
      )}
    </div>
  );
}

/**
 * The cash and bank balance of the last 30 days, small: a brand-coloured line over a soft fill, a dot on today and a mark on
 * the day it fell most, written under the line with the voucher's remarks ("Trả lương 30/11"). The year's revenue and expense
 * by month that stood here are not drawn: the strip has room for one chart. Every day is in the page for a screen reader and in
 * a title for the pointer, so nothing is only a picture.
 */
function Trend({
  daily,
  drop,
  unit,
  figure,
  day,
}: {
  readonly daily: readonly BalanceDay[];
  readonly drop: BalanceDrop | null | undefined;
  readonly unit: string;
  readonly figure: (value: number) => string;
  readonly day: (iso: string) => string;
}): ReactElement {
  const { t } = useTranslation();
  const points = balancePoints(daily);
  const line = points
    .map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
    .join(' ');
  const last = points[points.length - 1];
  const dropAt = drop ? daily.findIndex((d) => d.date === drop.date) : -1;
  const dropPoint = dropAt >= 0 ? points[dropAt] : undefined;
  const dropText = drop
    ? drop.note
      ? `${drop.note} ${day(drop.date)}`
      : day(drop.date)
    : '';
  const first = daily[0];
  return (
    <div data-figure='trend' className='min-w-0'>
      <div className='relative h-14'>
        <svg
          role='img'
          aria-label={t('homeDashboard.finance.chartLabel')}
          viewBox='0 0 100 100'
          preserveAspectRatio='none'
          className='block size-full overflow-visible'
        >
          <path d={`${line} L100 100 L0 100 Z`} className='fill-primary/10' />
          <path
            d={line}
            fill='none'
            strokeWidth={2}
            vectorEffect='non-scaling-stroke'
            className='stroke-primary'
          />
          {points.map((p, i) => (
            <rect
              key={daily[i].date}
              x={p.x - 50 / points.length}
              width={100 / points.length}
              height={100}
              fill='transparent'
            >
              <title>
                {t('homeDashboard.finance.dayLabel', {
                  day: day(daily[i].date),
                  balance: `${figure(daily[i].balance)} ${unit}`,
                })}
              </title>
            </rect>
          ))}
        </svg>
        {dropPoint ? (
          <span
            data-mark='drop'
            aria-hidden
            style={{ left: `${dropPoint.x}%`, top: `${dropPoint.y}%` }}
            className='absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-muted-foreground'
          />
        ) : null}
        <span
          data-mark='today'
          aria-hidden
          style={{ left: `${last.x}%`, top: `${last.y}%` }}
          className='absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-primary'
        />
      </div>
      <div className='relative mt-1 h-4 text-xs text-muted-foreground'>
        {!dropPoint || dropPoint.x >= 25 ? (
          <span className='absolute left-0'>{day(first.date)}</span>
        ) : null}
        {dropPoint ? (
          <span
            data-label='drop'
            title={dropText}
            style={{
              left: `${dropPoint.x}%`,
              transform: `translateX(-${dropPoint.x}%)`,
            }}
            className='absolute max-w-full truncate whitespace-nowrap'
          >
            {dropText}
          </span>
        ) : null}
        {!dropPoint || dropPoint.x <= 75 ? (
          <span className='absolute right-0'>
            {t('homeDashboard.finance.today')}
          </span>
        ) : null}
      </div>
      <ul className='sr-only text-13'>
        {daily.map((d) => (
          <li key={d.date}>
            {t('homeDashboard.finance.dayLabel', {
              day: day(d.date),
              balance: `${figure(d.balance)} ${unit}`,
            })}
          </li>
        ))}
        {drop ? (
          <li>
            {t('homeDashboard.finance.drop', {
              amount: `${figure(Math.abs(drop.amount))} ${unit}`,
              day: dropText,
            })}
          </li>
        ) : null}
      </ul>
    </div>
  );
}
