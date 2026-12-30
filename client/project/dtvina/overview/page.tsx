/**
 * Tổng quan kinh doanh: the figures of sales as in the tab "Kinh doanh" of the demo. It has no route of its own on the server:
 * every number is an answer of the core's reports or of its list of orders, under the core's own rights, and a tab the person may
 * not open is not asked for.
 */
import { useTranslation } from '@nocobase/i18n/client';
import {
  Banknote,
  ChartNoAxesCombined,
  ClipboardList,
  HandCoins,
  Package,
  Percent,
  Receipt,
  TrendingUp,
} from 'lucide-react';
import {
  lazy,
  Suspense,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { cn } from 'cn';

import { DatePicker } from '#components/date-picker';
import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import type { Tone } from '#components/tone';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { buildListPath, useListData } from '#hooks/use-list-data';
import { companyToday } from '#lib/company-day';
import { dayText } from '#lib/day-text';

import {
  changeOf,
  formats,
  type Formats,
  type ReportData,
} from '../../../pages/reports/model.js';
import { shortName, useReportLinks } from '../../../pages/reports/words.js';
import { ORDER_PATH } from '../../../pages/sales/selling/config.js';
import { GROUP_COLORS } from './colors.js';
import {
  collectedOf,
  daysBetween,
  debtOf,
  dueOf,
  FIRST_PERIOD,
  largest,
  monthSpan,
  orderFilter,
  ordersOf,
  PERIODS,
  reportPath,
  salesOf,
  shortMoney,
  spanOf,
  type Due,
  type Named,
  type Period,
  type Sales,
  type Span,
} from './model.js';
import { useOrders } from './use-orders.js';

const load = () => import('./charts.js');
let loading: ReturnType<typeof load> | undefined;
/** Both drawings come with one load, so they appear together. */
const charts = () => (loading ??= load());
const MonthsChart = lazy(() =>
  charts().then((module) => ({ default: module.MonthsChart })),
);
const GroupsChart = lazy(() =>
  charts().then((module) => ({ default: module.GroupsChart })),
);

const GROUPS = GROUP_COLORS.length - 1;
const CUSTOMERS = 8;
const DUE = 12;

type Translate = ReturnType<typeof useTranslation>['t'];

/** The rows of a report tab; asks nothing until the person is known to have it. */
function useReport(key: string, active: boolean, span?: Span) {
  return useListData<{ data: ReportData }>(
    buildListPath(`reports/${key}`, span ? { period: 'range', ...span } : {}),
    { active, remember: true },
  );
}

export default function OverviewPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const today = companyToday();
  const asked = params.get('period');
  const period = PERIODS.find((one) => one === asked) ?? FIRST_PERIOD;
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const span = spanOf(period, today, from, to);
  const allowed = useListData<{ data: string[]; cost?: boolean }>('reports', {
    remember: true,
  });
  const tabs = allowed.data?.data;
  const fmt = useMemo(() => formats(i18n.language), [i18n.language]);

  const set = (next: {
    readonly period: Period;
    readonly from?: string;
    readonly to?: string;
  }) =>
    setParams(
      Object.fromEntries(Object.entries(next).filter(([, value]) => value)),
      { replace: true },
    );
  const pick = (one: Period) =>
    set(one === 'range' ? { period: one, ...span } : { period: one });

  return (
    <PageContainer className='space-y-4' data-slot='dtv-overview'>
      <PageHeader
        compact
        title={t('dtvOverview.title')}
        icon={ChartNoAxesCombined}
        tone='orange'
      />
      <div className='flex flex-wrap items-center gap-2'>
        <div
          role='group'
          aria-label={t('dtvOverview.period.label')}
          className='flex max-w-full flex-wrap gap-0.5 rounded-lg bg-muted p-0.5'
        >
          {PERIODS.map((one) => (
            <button
              key={one}
              type='button'
              aria-pressed={period === one}
              className={cn(
                'h-8 rounded-md px-3 text-sm whitespace-nowrap pointer-coarse:min-h-11',
                period === one
                  ? 'bg-card font-medium shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
              onClick={() => pick(one)}
            >
              {t(`dtvOverview.period.${one}`)}
            </button>
          ))}
        </div>
        {period === 'range' ? (
          <>
            <DatePicker
              className='w-48'
              value={from}
              onChange={(value) => set({ period, from: value, to })}
              label={t('dtvOverview.period.from')}
              prefix={t('dtvOverview.period.from')}
            />
            <DatePicker
              className='w-48'
              value={to}
              onChange={(value) => set({ period, from, to: value })}
              label={t('dtvOverview.period.to')}
              prefix={t('dtvOverview.period.to')}
            />
          </>
        ) : null}
        {span ? (
          <span className='text-sm text-muted-foreground'>
            {t('dtvOverview.span', {
              from: dayText(span.from),
              to: dayText(span.to),
            })}
          </span>
        ) : null}
      </div>
      {!span ? (
        <p role='alert' className='text-sm text-destructive'>
          {t('dtvOverview.period.wrong')}
        </p>
      ) : tabs ? (
        <Figures
          span={span}
          today={today}
          tabs={tabs}
          cost={allowed.data?.cost === true}
          fmt={fmt}
        />
      ) : allowed.error ? (
        <Failed onRetry={allowed.reload} />
      ) : (
        <Skeleton className='h-96 w-full rounded-xl' />
      )}
    </PageContainer>
  );
}

function Figures({
  span,
  today,
  tabs,
  cost,
  fmt,
}: {
  readonly span: Span;
  readonly today: string;
  readonly tabs: readonly string[];
  readonly cost: boolean;
  readonly fmt: Formats;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const { language } = i18n;
  const mayProfit = tabs.includes('sales-profit');
  const mayDebt = tabs.includes('sales-debt');
  const mayOrders = tabs.includes('sales-orders');
  const [attempt, setAttempt] = useState(0);
  const profit = useReport('sales-profit', mayProfit, span);
  const debts = useReport('sales-debt', mayDebt);
  // The money that came in during the days shown; the debt above is that of today.
  const paid = useReport('sales-debt', mayDebt, span);
  const open = useReport('sales-orders', mayOrders);
  const read = useOrders(span, mayOrders, attempt);

  const { from, to } = span;
  const facts = profit.data?.data.rows;
  const sales = useMemo(
    () => (facts ? salesOf(facts, { from, to }) : undefined),
    [facts, from, to],
  );
  const orders = read.rows ? ordersOf(read.rows, span) : undefined;
  const debt = debts.data ? debtOf(debts.data.data.rows) : undefined;
  const collected = paid.data && collectedOf(paid.data.data.rows);
  const due = open.data ? dueOf(open.data.data.rows) : undefined;
  const seesMoney = open.data?.data.can.money !== false;
  const money = (value: number) => shortMoney(value, language);
  const failed =
    (profit.error && !sales) ||
    (debts.error && !debt) ||
    (paid.error && collected === undefined) ||
    (open.error && !due) ||
    read.error;

  if (!mayProfit && !mayDebt && !mayOrders)
    return (
      <EmptyState
        icon={ChartNoAxesCombined}
        tone='orange'
        title={t('dtvOverview.closed')}
      />
    );
  return (
    <div className='@container space-y-4'>
      {failed ? (
        <Failed
          onRetry={() => {
            profit.reload();
            debts.reload();
            paid.reload();
            open.reload();
            setAttempt((count) => count + 1);
          }}
        />
      ) : null}
      {!mayProfit ? (
        <p className='text-sm text-muted-foreground'>
          {t('dtvOverview.noMoney')}
        </p>
      ) : null}
      <div className='grid grid-cols-1 gap-3 @[34rem]:grid-cols-2 @[56rem]:grid-cols-4 @[92rem]:grid-cols-7'>
        {mayProfit ? (
          <Kpi
            icon={TrendingUp}
            tone='blue'
            label={t('dtvOverview.cards.sales')}
            to={reportPath('sales-profit', span)}
            value={sales && money(sales.amount)}
            whole={sales && fmt.money(sales.amount)}
            hint={sales && changeText(sales.amount, sales.before, t, fmt)}
          />
        ) : null}
        {mayOrders ? (
          <Kpi
            icon={ClipboardList}
            tone='violet'
            label={t('dtvOverview.cards.orders')}
            to={`${ORDER_PATH}?${new URLSearchParams({ filter: orderFilter(span) }).toString()}`}
            value={orders && fmt.number(orders.count)}
            hint={
              read.more
                ? t('dtvOverview.newestOnly')
                : orders && changeText(orders.count, orders.before, t, fmt)
            }
          />
        ) : null}
        {mayOrders && seesMoney ? (
          <Kpi
            icon={Receipt}
            tone='magenta'
            label={t('dtvOverview.cards.average')}
            value={
              orders &&
              (orders.average === null
                ? t('dtvOverview.none')
                : money(orders.average))
            }
            whole={
              orders?.average
                ? fmt.money(Math.round(orders.average))
                : undefined
            }
            hint={t('dtvOverview.beforeTax')}
          />
        ) : null}
        {mayProfit ? (
          <Kpi
            icon={Package}
            tone='orange'
            label={t('dtvOverview.cards.quantity')}
            to={reportPath('sales-profit', span, { group: 'none' })}
            value={sales && quantity(sales.quantities[0], fmt)}
            hint={sales?.quantities
              .slice(1, 4)
              .map((one) => quantity(one, fmt))
              .join(', ')}
          />
        ) : null}
        {mayProfit && cost ? (
          <Kpi
            icon={Percent}
            tone='green'
            label={t('dtvOverview.cards.margin')}
            to={reportPath('sales-profit', span)}
            value={
              sales &&
              (sales.rate === null
                ? t('dtvOverview.none')
                : fmt.percent(sales.rate))
            }
            whole={
              sales && sales.profit !== null
                ? fmt.money(sales.profit)
                : undefined
            }
            hint={
              sales &&
              (sales.profit === null
                ? t('dtvOverview.noCost')
                : t('dtvOverview.profitIs', { value: money(sales.profit) }))
            }
          />
        ) : null}
        {mayDebt ? (
          <Kpi
            icon={Banknote}
            tone='green'
            label={t('dtvOverview.cards.collected')}
            to={reportPath('sales-debt', span)}
            value={collected === undefined ? undefined : money(collected)}
            whole={collected === undefined ? undefined : fmt.money(collected)}
            hint={t('dtvOverview.withDeposits')}
          />
        ) : null}
        {mayDebt ? (
          <Kpi
            icon={HandCoins}
            tone='rose'
            label={t('dtvOverview.cards.debt')}
            to={reportPath('sales-debt', undefined, { period: 'month' })}
            value={debt && money(debt.owed)}
            whole={debt && fmt.money(debt.owed)}
            hint={
              debt &&
              (debt.late > 0
                ? t('dtvOverview.lateDebt', { value: money(debt.late) })
                : t('dtvOverview.owing', {
                    value: fmt.number(debt.customers),
                  }))
            }
          />
        ) : null}
      </div>
      {mayProfit ? (
        <SalesCharts sales={sales} span={span} cost={cost} fmt={fmt} />
      ) : null}
      <div
        className={cn(
          'grid gap-4',
          mayProfit && mayOrders && '@[56rem]:grid-cols-2',
        )}
      >
        {mayProfit ? (
          <Card
            title={t('dtvOverview.customers.title')}
            more={reportPath('sales-profit', span, { group: 'customer' })}
          >
            {!sales ? (
              <Waiting />
            ) : sales.customers.some(({ amount }) => amount > 0) ? (
              <Customers
                customers={sales.customers
                  .filter(({ amount }) => amount > 0)
                  .slice(0, CUSTOMERS)}
                span={span}
                fmt={fmt}
              />
            ) : (
              <NoSales span={span} />
            )}
          </Card>
        ) : null}
        {mayOrders ? (
          <Card
            title={t('dtvOverview.due.title')}
            more={reportPath('sales-orders')}
          >
            {!due ? (
              <Waiting />
            ) : due.length ? (
              <DueOrders
                due={due.slice(0, DUE)}
                today={today}
                seesMoney={seesMoney}
                fmt={fmt}
              />
            ) : (
              <Nothing>{t('dtvOverview.due.empty')}</Nothing>
            )}
          </Card>
        ) : null}
      </div>
    </div>
  );
}

const quantity = (
  one: Sales['quantities'][number] | undefined,
  fmt: Formats,
): string => (one ? `${fmt.number(one.qty)} ${one.uom}`.trim() : '0');

function changeText(
  now: number,
  before: number | null,
  t: Translate,
  fmt: Formats,
): string {
  const change = changeOf(now, before);
  if (!change) return '';
  if ('word' in change) return t(`dtvOverview.change.${change.word}`);
  return t(`dtvOverview.change.${change.share > 0 ? 'up' : 'down'}`, {
    value: fmt.percent(Math.abs(change.share)),
  });
}

function Kpi({
  icon,
  tone,
  label,
  value,
  whole,
  hint,
  to,
}: {
  readonly icon: typeof TrendingUp;
  readonly tone: Tone;
  readonly label: string;
  /** Nothing while it is on its way. */
  readonly value: string | undefined;
  /** The whole amount, on hover. */
  readonly whole?: string;
  readonly hint?: string;
  /** The list or the report behind the figure. */
  readonly to?: string;
}): ReactElement {
  const body = (
    <>
      <span className='flex items-center gap-2 text-sm text-muted-foreground'>
        <IconTile icon={icon} tone={tone} size={24} />
        <span className='min-w-0'>{label}</span>
      </span>
      {value === undefined ? (
        <Skeleton className='h-8 w-24' />
      ) : (
        <span
          title={whole}
          className='font-heading text-xl leading-8 font-semibold tracking-tight tabular-nums'
        >
          {value}
        </span>
      )}
      <span className='min-h-4 text-xs text-muted-foreground'>{hint}</span>
    </>
  );
  const frame = 'flex min-w-0 flex-col gap-1 rounded-xl border bg-card p-3';
  return to ? (
    <Link
      to={to}
      className={cn(
        frame,
        'outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50',
      )}
    >
      {body}
    </Link>
  ) : (
    <div className={frame}>{body}</div>
  );
}

function Card({
  title,
  more,
  className,
  children,
}: {
  readonly title: string;
  readonly more: string;
  readonly className?: string;
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <section
      aria-label={title}
      className={cn('min-w-0 rounded-xl border bg-card p-4', className)}
    >
      <div className='mb-3 flex items-baseline justify-between gap-3'>
        <h2 className='font-heading font-semibold'>{title}</h2>
        <Link
          to={more}
          className='shrink-0 text-sm text-primary hover:underline'
        >
          {t('dtvOverview.more')}
        </Link>
      </div>
      {children}
    </section>
  );
}

const Waiting = (): ReactElement => <Skeleton className='h-72 w-full' />;

const Nothing = ({ children }: { readonly children: ReactNode }) => (
  <p className='py-10 text-center text-sm text-muted-foreground'>{children}</p>
);

function NoSales({ span }: { readonly span: Span }): ReactElement {
  const { t } = useTranslation();
  return (
    <Nothing>
      {t('dtvOverview.noSales', {
        from: dayText(span.from),
        to: dayText(span.to),
      })}
    </Nothing>
  );
}

function Failed({ onRetry }: { readonly onRetry: () => void }): ReactElement {
  const { t } = useTranslation();
  return (
    <div role='alert' className='flex flex-wrap items-center gap-3 text-sm'>
      <span className='text-destructive'>{t('dtvOverview.failed')}</span>
      <Button variant='outline' size='sm' onClick={onRetry}>
        {t('dtvOverview.retry')}
      </Button>
    </div>
  );
}

function SalesCharts({
  sales,
  span,
  cost,
  fmt,
}: {
  readonly sales: Sales | undefined;
  readonly span: Span;
  readonly cost: boolean;
  readonly fmt: Formats;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const groups = largest(sales?.groups ?? [], GROUPS).map((group) => ({
    ...group,
    name: group.name || t('dtvOverview.groups.other'),
  }));
  const byGroup = reportPath('sales-profit', span, { group: 'group' });
  const title = t(`dtvOverview.months.${cost ? 'title' : 'salesOnly'}`);
  const sold = sales?.months.some(({ amount }) => amount !== 0);
  return (
    <div className='grid gap-4 @[56rem]:grid-cols-3'>
      <Card
        title={title}
        more={reportPath('sales-profit', span, { group: 'month' })}
        className='@[56rem]:col-span-2'
      >
        {!sales ? (
          <Waiting />
        ) : sold ? (
          <Suspense fallback={<Waiting />}>
            <MonthsChart
              months={sales.months}
              words={{
                amount: t('dtvOverview.months.sales'),
                profit: t('dtvOverview.months.profit'),
              }}
              label={title}
              withProfit={cost}
              short={(value) => shortMoney(value, i18n.language)}
              money={fmt.money}
              onPick={(month) =>
                void navigate(
                  reportPath('sales-profit', monthSpan(month, span)),
                )
              }
            />
          </Suspense>
        ) : (
          <NoSales span={span} />
        )}
      </Card>
      <Card title={t('dtvOverview.groups.title')} more={byGroup}>
        {!sales ? (
          <Waiting />
        ) : sold ? (
          <div className='space-y-3'>
            <Suspense fallback={<Skeleton className='mx-auto size-44' />}>
              <GroupsChart
                groups={groups}
                label={t('dtvOverview.groups.title')}
                money={fmt.money}
                onPick={() => void navigate(byGroup)}
              />
            </Suspense>
            <GroupList groups={groups} total={sales.amount} fmt={fmt} />
          </div>
        ) : (
          <NoSales span={span} />
        )}
      </Card>
    </div>
  );
}

function GroupList({
  groups,
  total,
  fmt,
}: {
  readonly groups: readonly Named[];
  readonly total: number;
  readonly fmt: Formats;
}): ReactElement {
  const { i18n } = useTranslation();
  return (
    <ul className='divide-y text-sm'>
      {groups.map(({ id, name, amount }, index) => (
        <li key={id || 'other'} className='flex items-center gap-2 py-1.5'>
          <span
            aria-hidden
            className='size-2 shrink-0 rounded-full'
            style={{ background: GROUP_COLORS[index] }}
          />
          <span className='min-w-0 flex-1 text-muted-foreground'>{name}</span>
          <span className='font-medium tabular-nums' title={fmt.money(amount)}>
            {shortMoney(amount, i18n.language)}
          </span>
          <span className='w-14 text-right text-muted-foreground tabular-nums'>
            {total > 0 ? fmt.percent(amount / total) : ''}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Customers({
  customers,
  span,
  fmt,
}: {
  readonly customers: readonly Named[];
  readonly span: Span;
  readonly fmt: Formats;
}): ReactElement {
  const { i18n } = useTranslation();
  const most = customers[0].amount;
  return (
    <ul className='space-y-1'>
      {customers.map(({ id, name, amount }) => (
        <li key={id}>
          <Link
            to={reportPath('sales-profit', span, { customer: id })}
            title={name}
            className='block rounded-md px-1 py-1.5 text-sm outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50'
          >
            <span className='flex items-baseline justify-between gap-3'>
              <span className='min-w-0 truncate'>{shortName(name)}</span>
              <span
                className='shrink-0 font-medium tabular-nums'
                title={fmt.money(amount)}
              >
                {shortMoney(amount, i18n.language)}
              </span>
            </span>
            <span
              aria-hidden
              className='mt-1 block h-2 rounded-r-sm'
              style={{
                width: `${Math.max((amount / most) * 100, 1)}%`,
                background: GROUP_COLORS[0],
              }}
            />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function DueOrders({
  due,
  today,
  seesMoney,
  fmt,
}: {
  readonly due: readonly Due[];
  readonly today: string;
  readonly seesMoney: boolean;
  readonly fmt: Formats;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const linkTo = useReportLinks();
  const left = (day: string): ReactNode => {
    if (!day) return null;
    const days = daysBetween(today, day);
    if (days < 0)
      return (
        <span className='text-destructive'>
          {t('dtvOverview.due.late', { value: -days })}
        </span>
      );
    return days
      ? t('dtvOverview.due.in', { value: days })
      : t('dtvOverview.due.today');
  };
  const head = 'pb-2 font-medium';
  return (
    <div className='overflow-x-auto'>
      <table className='w-full text-sm'>
        <thead className='text-left text-xs text-muted-foreground'>
          <tr>
            <th className={head}>{t('dtvOverview.due.order')}</th>
            <th className={cn(head, 'pl-3')}>{t('dtvOverview.due.day')}</th>
            {seesMoney ? (
              <th className={cn(head, 'pl-3 text-right')}>
                {t('dtvOverview.due.value')}
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody className='divide-y border-t'>
          {due.map((order) => {
            const to = linkTo({ type: 'salesOrder', id: order.id });
            return (
              <tr key={order.id} className='align-top'>
                <td className='py-2'>
                  {to ? (
                    <Link
                      to={to}
                      className='font-medium text-primary hover:underline'
                    >
                      {order.number}
                    </Link>
                  ) : (
                    <span className='font-medium'>{order.number}</span>
                  )}
                  <span className='block text-xs text-muted-foreground'>
                    {shortName(order.customer)}
                  </span>
                </td>
                <td className='py-2 pl-3 whitespace-nowrap'>
                  {dayText(order.due)}
                  <span className='block text-xs text-muted-foreground'>
                    {left(order.due)}
                  </span>
                </td>
                {seesMoney ? (
                  <td className='py-2 pl-3 text-right whitespace-nowrap tabular-nums'>
                    {order.value === null ? null : (
                      <span title={fmt.money(order.value)}>
                        {shortMoney(order.value, i18n.language)}
                      </span>
                    )}
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
