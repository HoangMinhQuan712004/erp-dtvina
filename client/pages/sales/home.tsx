import { useApiClient } from '@nocobase/app-client';
import { useDocumentCan, useRouteCan } from '../../routing/document-view-access.js';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ChevronRight,
  Truck,
  FileText,
  MessageSquareQuote,
  HandCoins,
  ChartColumn,
  ShoppingCart,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import type { DocumentRecord } from '#components/document-list';
import { InvoiceStatusBadge } from '#components/accounting-document/payment-status';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { Skeleton } from '#components/ui/skeleton';
import { StatusBadge } from '#components/status-badge';
import { useDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';

import { relativeTime } from '#extensions/nocobase-inbox/model';

import { INVOICE_KINDS } from '../accounting/invoices/kind-defs.js';
import { formatAmount, textOf } from '../catalogs/form-model.js';
import { CARD } from '../catalogs/module-home.js';
import { Overview } from '../subsystem-home/overview.js';
import { OPENING_DEBTS_PATH } from './receipts/paths.js';
import { SellingChip } from './selling/chips.js';
import { DELIVERY_PATH, ORDER_PATH, QUOTATION_PATH } from './selling/config.js';
import { today as dayKey } from '../accounting/invoices/draft.js';
import { deliveryShown, orderShown, quotationShown } from './selling/model.js';

interface HomeData {
  readonly toDeliver?: { readonly count: number; readonly late: number };
  readonly toBill?: { readonly count: number; readonly amount: number | null };
  readonly deliveries?: {
    readonly today: number;
    readonly earliestTime: string | null;
    readonly unbilled: number;
    readonly unbilledAmount: number | null;
    readonly cost: number | null;
  };
  readonly quotes?: {
    readonly open: number;
    readonly expiring: number;
    readonly expiringAmount: number | null;
    readonly earliest: string | null;
  };
  readonly receivable?: {
    readonly count: number;
    readonly amount: number | null;
    readonly customers: number;
  };
  readonly revenue?: {
    readonly month: string;
    readonly amount: number;
    readonly previous: number;
  };
  readonly onHold?: { readonly count: number; readonly amount: number | null };
  readonly lateOrder?: {
    readonly number: string | null;
    readonly days: number;
  };
}

interface Line {
  readonly key: string;
  readonly count: number;
  readonly amount: number | null;
  readonly text: string | null;
  readonly to: string;
  readonly tone: string;
}

const ROW =
  'flex min-h-13 min-w-0 items-center gap-3 rounded-lg px-2 py-1.5 text-sm outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50';

const filterPath = (path: string, filter: readonly object[]): string =>
  `${path}?${new URLSearchParams({ filter: JSON.stringify(filter) }).toString()}`;

const TYPES = [
  'quotation',
  'salesOrder',
  'deliveryNote',
  'salesInvoice',
  'paymentEntry',
] as const;
type Type = (typeof TYPES)[number];
const RECENT = 5;
const RECEIPTS_PATH = '/sales/receipts';
const PATHS: Readonly<Record<Type, string>> = {
  quotation: QUOTATION_PATH,
  salesOrder: ORDER_PATH,
  deliveryNote: DELIVERY_PATH,
  salesInvoice: INVOICE_KINDS.sales.path,
  paymentEntry: RECEIPTS_PATH,
};

interface Change {
  readonly type: Type;
  readonly record: DocumentRecord;
  readonly customer: string;
}

/** The sales documents changed last: each type is asked, a type the person may not read or that is switched off is left out. */
function useRecentDocuments(): readonly Change[] | undefined {
  const api = useApiClient();
  // The delivery note is closed with Kho: nothing is asked of it then.
  const stockOff = useFeatureOff('stock');
  const types = useMemo(
    () => (stockOff ? TYPES.filter((type) => type !== 'deliveryNote') : TYPES),
    [stockOff],
  );
  const [attempt, setAttempt] = useState(0);
  const [items, setItems] = useState<readonly Change[]>();
  useDataChange(
    types.map((type) => `documents/${type}`),
    () => setAttempt((count) => count + 1),
  );
  useEffect(() => {
    const controller = new AbortController();
    void Promise.allSettled(
      types.map(async (type) => {
        const { data } = await api.request<{
          data: {
            items: DocumentRecord[];
            refs?: {
              catalogs?: Record<string, Record<string, { name?: string }>>;
            };
          };
        }>({
          path: `documents/${type}/records`,
          query: {
            sort: '-updatedAt',
            limit: String(RECENT),
            ...(type === 'paymentEntry'
              ? {
                  filter: JSON.stringify([
                    { field: 'partyType', op: 'eq', value: 'customer' },
                  ]),
                }
              : {}),
          },
          signal: controller.signal,
        });
        return data.items.map((record): Change => ({
          type,
          record,
          customer:
            data.refs?.catalogs?.customer?.[textOf(record.customer)]?.name ??
            textOf(record.customerName ?? record.partyName),
        }));
      }),
    ).then((answers) => {
      if (controller.signal.aborted) return;
      setItems(
        answers
          .flatMap((answer) =>
            answer.status === 'fulfilled' ? answer.value : [],
          )
          .sort((a, b) =>
            textOf(b.record.updatedAt).localeCompare(
              textOf(a.record.updatedAt),
            ),
          )
          .slice(0, RECENT),
      );
    });
    return () => controller.abort();
  }, [api, attempt, types]);
  return items;
}

function ChangeChip({ change }: { readonly change: Change }): ReactElement {
  const { t } = useTranslation();
  if (change.type === 'quotation')
    return (
      <SellingChip kind='quotation' shown={quotationShown(change.record)} />
    );
  if (change.type === 'salesOrder')
    return <SellingChip kind='order' shown={orderShown(change.record)} />;
  if (change.type === 'deliveryNote')
    return <SellingChip kind='delivery' shown={deliveryShown(change.record)} />;
  if (change.type === 'salesInvoice')
    return <InvoiceStatusBadge record={change.record} size='sm' />;
  const status = textOf(change.record.status);
  const done = ['approved', 'active', 'completed'].includes(status);
  return (
    <StatusBadge
      size='sm'
      status={
        done
          ? 'completed'
          : (status as 'draft' | 'review' | 'returned' | 'cancelled')
      }
    >
      {done
        ? t('sales.home.received')
        : t(`docs.statuses.${status}`, { defaultValue: status })}
    </StatusBadge>
  );
}

/** A figure at the head of the page: what it counts, the number, and one line under it. */
function StatCard({
  icon: Icon,
  label,
  value,
  note,
  tone,
  to,
  name,
}: {
  readonly icon: LucideIcon;
  readonly label: string;
  readonly value: string;
  readonly note?: ReactElement | string | null;
  readonly tone?: string;
  readonly to: string;
  readonly name: string;
}): ReactElement {
  return (
    <Link
      to={to}
      data-slot='sales-stat'
      data-stat={name}
      className={cn(
        CARD,
        'gap-1 outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50',
      )}
    >
      <span className='flex items-center gap-2 text-sm text-muted-foreground'>
        <Icon aria-hidden className='size-4 shrink-0' />
        {label}
      </span>
      <span className='text-28 font-semibold tabular-nums'>{value}</span>
      {note ? (
        <span className={cn('text-xs text-muted-foreground', tone)}>
          {note}
        </span>
      ) : null}
    </Link>
  );
}

/** One step of "Bắt đầu": the page it opens must exist (a step whose page is switched off is not drawn). */
interface Step {
  readonly key: string;
  readonly to: string;
  /** The words of the step, when they are not the key's own. */
  readonly words?: string;
}

/**
 * "Bắt đầu" of an empty home (trang-chu-empty): the first things to set up, numbered, each opening the page that does it. It stands
 * where "Cần chú ý" stands once there is something to watch.
 */
function StartPanel({
  steps,
}: {
  readonly steps: readonly Step[];
}): ReactElement {
  const { t } = useTranslation();
  return (
    <section
      aria-label={t('sales.home.start.title')}
      data-slot='module-home-attention'
      className={cn(CARD, 'gap-1')}
    >
      <h2 className='px-2 text-sm font-semibold'>
        {t('sales.home.start.title')}
      </h2>
      <ol className='flex flex-col divide-y'>
        {steps.map((step, index) => (
          <li key={step.key}>
            <Link to={step.to} data-start={step.key} className={ROW}>
              <span className='flex size-6 shrink-0 items-center justify-center rounded-md bg-tone-blue-surface text-xs font-bold text-tone-blue-foreground tabular-nums'>
                {index + 1}
              </span>
              <span className='min-w-0 flex-1'>
                <span className='block'>
                  {t(`sales.home.start.${step.words ?? step.key}.title`)}
                </span>
                <span className='block text-xs break-words text-muted-foreground'>
                  {t(`sales.home.start.${step.words ?? step.key}.hint`)}
                </span>
              </span>
              <ChevronRight
                aria-hidden
                className='size-4 shrink-0 text-muted-foreground'
              />
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** The home of Bán hàng: what waits on the quotations and the orders (`trang-chu.html`), counted by the server per person. */
export function SalesHome(): ReactElement {
  const mayAddCustomer = useDocumentCan('customer', 'create').can;
  const mayAddPrices = useDocumentCan('priceList', 'create').can;
  const maySettle = useRouteCan({
    resource: { type: 'settings', id: 'sales.settings' },
    action: 'update',
  }).can;
  const mayOpenBooks = useRouteCan({
    resource: { type: 'settings', id: 'accounting.openingInvoices' },
    action: 'create',
  }).can;
  const { t, i18n } = useTranslation();
  const home = useListData<{ data: HomeData }>('sales/home', {
    scopes: ['documents/quotation', 'documents/salesOrder'],
    remember: true,
  });
  const data = home.data?.data;
  const money = (value: number): string =>
    formatAmount(String(Math.round(value)), i18n.language);

  const recent = useRecentDocuments();
  const booksOff = useFeatureOff('accounting');
  const stockOff = useFeatureOff('stock');
  const shortEntry = useFeatureOff('fullEntry');
  const waiting = stockOff ? 0 : (data?.toDeliver?.count ?? 0);
  const unbilled = data?.toBill?.count ?? 0;
  // With Kho off the delivery figures are left out whatever the server sent (the server leaves them out too).
  const deliveries = stockOff ? undefined : data?.deliveries;
  const notesUnbilled = deliveries?.unbilled ?? 0;
  // The four figures stand together as in the mock (trang-chu.html), a zero included, so the row has no hole. An installation with no
  // sales yet shows none of them; a figure the person may not see is not in the answer.
  const started =
    waiting > 0 ||
    unbilled > 0 ||
    notesUnbilled > 0 ||
    !!data?.receivable?.count ||
    !!data?.quotes?.open ||
    !!data?.revenue?.amount ||
    !!data?.revenue?.previous ||
    !!recent?.length;
  const stats: ReactElement[] = [];
  if (started && !stockOff && data?.toDeliver)
    stats.push(
      <StatCard
        key='toDeliver'
        name='toDeliver'
        icon={Truck}
        label={t('sales.home.stats.toDeliver')}
        value={t('sales.home.stats.orders', { count: waiting })}
        note={
          data?.toDeliver?.late
            ? t('sales.home.stats.late', { count: data.toDeliver.late })
            : null
        }
        tone={data?.toDeliver?.late ? 'text-destructive' : undefined}
        to={filterPath(ORDER_PATH, [
          { field: 'status', op: 'in', value: ['approved', 'active'] },
          { field: 'progressDelivered', op: 'lt', value: 100 },
        ])}
      />,
    );
  if (started && data?.toBill)
    stats.push(
      <StatCard
        key='toBill'
        name='toBill'
        icon={FileText}
        label={t('sales.home.stats.toBill')}
        value={
          notesUnbilled > 0
            ? t('sales.home.stats.ordersAndNotes', {
                orders: unbilled,
                notes: notesUnbilled,
              })
            : t('sales.home.stats.orders', { count: unbilled })
        }
        note={
          notesUnbilled > 0 && deliveries?.unbilledAmount != null
            ? t('sales.home.stats.delivered', {
                amount: money(deliveries.unbilledAmount),
              })
            : unbilled > 0 && data?.toBill?.amount != null
              ? t('sales.home.stats.unbilled', {
                  amount: money(data.toBill.amount),
                })
              : null
        }
        tone='text-tone-amber-foreground'
        to={filterPath(ORDER_PATH, [
          { field: 'status', op: 'in', value: ['approved', 'active'] },
          { field: 'progressInvoiced', op: 'lt', value: 100 },
        ])}
      />,
    );
  if (started && data?.receivable && data.receivable.amount !== null)
    stats.push(
      <StatCard
        key='receivable'
        name='receivable'
        icon={HandCoins}
        label={t('sales.home.stats.receivable')}
        value={money(data.receivable.amount)}
        note={
          data.receivable.count
            ? t('sales.home.stats.receivableNote', {
                count: data.receivable.count,
                customers: data.receivable.customers,
              })
            : t('sales.home.stats.receivableNone')
        }
        to={INVOICE_KINDS.sales.path}
      />,
    );
  if (started && data?.revenue)
    stats.push(
      <StatCard
        key='revenue'
        name='revenue'
        icon={ChartColumn}
        label={t('sales.home.stats.revenue', {
          month: Number(data.revenue.month.slice(5)),
        })}
        value={money(data.revenue.amount)}
        note={t('sales.home.stats.previous', {
          month:
            Number(data.revenue.month.slice(5)) === 1
              ? 12
              : Number(data.revenue.month.slice(5)) - 1,
          amount: money(data.revenue.previous),
        })}
        to={INVOICE_KINDS.sales.path}
      />,
    );
  // Without Kho there is no delivery figure: the open quotations take the fourth place (trang-chu-noStock).
  if (started && stockOff && data?.quotes)
    stats.push(
      <StatCard
        key='quotes'
        name='quotes'
        icon={MessageSquareQuote}
        label={t('sales.home.stats.openQuotes')}
        value={t('sales.home.stats.quotes', { count: data.quotes.open })}
        note={
          data.quotes.expiring
            ? t('sales.home.stats.expiring', { count: data.quotes.expiring })
            : null
        }
        tone='text-tone-amber-foreground'
        to={QUOTATION_PATH}
      />,
    );

  const lines: Line[] = [];
  if (!stockOff && data?.toDeliver?.late)
    lines.push({
      key: 'lateOrders',
      count: data.toDeliver.late,
      amount: null,
      text: data.lateOrder
        ? t('sales.home.words.lateOrders', {
            number: data.lateOrder.number ?? '',
            count: data.lateOrder.days,
          })
        : null,
      to: filterPath(ORDER_PATH, [
        { field: 'status', op: 'in', value: ['approved', 'active'] },
        { field: 'progressDelivered', op: 'lt', value: 100 },
      ]),
      tone: 'bg-tone-rose-surface text-tone-rose-foreground',
    });
  if (!stockOff && data?.toDeliver?.count)
    lines.push({
      key: 'toDeliver',
      count: data.toDeliver.count,
      amount: null,
      text: null,
      to: filterPath(ORDER_PATH, [
        { field: 'status', op: 'in', value: ['approved', 'active'] },
        { field: 'progressDelivered', op: 'lt', value: 100 },
      ]),
      tone: 'bg-tone-blue-surface text-tone-blue-foreground',
    });
  if (data?.toBill?.count)
    lines.push({
      key: 'toBill',
      count: data.toBill.count,
      amount: data.toBill.amount,
      text: null,
      to: filterPath(ORDER_PATH, [
        { field: 'status', op: 'in', value: ['approved', 'active'] },
        { field: 'progressInvoiced', op: 'lt', value: 100 },
      ]),
      tone: 'bg-tone-violet-surface text-tone-violet-foreground',
    });
  if (deliveries?.today)
    lines.push({
      key: 'deliveriesToday',
      count: deliveries.today,
      amount: null,
      text: deliveries.earliestTime
        ? t('sales.home.words.deliveriesToday', {
            time: deliveries.earliestTime.slice(0, 5),
          })
        : null,
      to: filterPath(DELIVERY_PATH, [
        { field: 'postingDate', op: 'eq', value: dayKey() },
      ]),
      tone: 'bg-tone-cyan-surface text-tone-cyan-foreground',
    });
  if (deliveries?.unbilled && deliveries.cost != null)
    lines.push({
      key: 'deliveredNotBilled',
      count: deliveries.unbilled,
      amount: null,
      text: t('sales.home.words.deliveredNotBilled', {
        amount: money(deliveries.cost),
      }),
      to: filterPath(DELIVERY_PATH, [
        { field: 'progressInvoiced', op: 'lt', value: '100' },
      ]),
      tone: 'bg-tone-violet-surface text-tone-violet-foreground',
    });
  if (data?.quotes?.expiring)
    lines.push({
      key: 'expiringQuotes',
      count: data.quotes.expiring,
      amount: data.quotes.expiringAmount,
      text: data.quotes.earliest
        ? t('sales.home.words.expiringQuotes', {
            date: dayText(data.quotes.earliest),
          })
        : null,
      to: QUOTATION_PATH,
      tone: 'bg-tone-amber-surface text-tone-amber-foreground',
    });
  if (data?.onHold?.count)
    lines.push({
      key: 'onHold',
      count: data.onHold.count,
      amount: data.onHold.amount,
      text: null,
      to: filterPath(ORDER_PATH, [
        { field: 'status', op: 'eq', value: 'paused' },
      ]),
      tone: 'bg-tone-amber-surface text-tone-amber-foreground',
    });

  const nothingYet =
    recent !== undefined &&
    recent.length === 0 &&
    data !== undefined &&
    lines.length === 0 &&
    stats.length === 0;
  // An invitation only to who may take the step.
  const allSteps: (Step | false)[] = [
    mayAddCustomer && { key: 'customer', to: '/sales/customers/new' },
    // A project of short forms types prices in its one price table; there is no list to add.
    mayAddPrices &&
      (shortEntry
        ? { key: 'priceList', words: 'prices', to: '/sales/price-lists' }
        : { key: 'priceList', to: '/sales/price-lists/new' }),
    maySettle && { key: 'credit', to: '/settings/general/selling' },
    (booksOff ? maySettle : mayOpenBooks) && {
      key: 'opening',
      to: booksOff ? OPENING_DEBTS_PATH : '/accounting/opening-invoices',
    },
  ];
  const steps = allSteps.filter((step): step is Step => step !== false);
  const attention = nothingYet && steps.length ? (
    <StartPanel steps={steps} />
  ) : (
    <section
      aria-label={t('catalogList.home.attention')}
      aria-busy={!data}
      data-slot='module-home-attention'
      className={cn(CARD, 'gap-1')}
    >
      <h2 className='px-2 text-sm font-semibold'>
        {t('catalogList.home.attention')}
      </h2>
      {!data ? (
        home.error ? null : (
          <div className='flex flex-col gap-2 px-2'>
            <Skeleton className='h-9 w-full' />
            <Skeleton className='h-9 w-full' />
          </div>
        )
      ) : lines.length === 0 ? (
        <p className='px-2 py-1 text-sm text-muted-foreground'>
          {t('catalogList.home.attentionNone')}
        </p>
      ) : (
        <ul className='flex flex-col divide-y'>
          {lines.map((line) => (
            <li key={line.key}>
              <Link to={line.to} data-attention={line.key} className={ROW}>
                <span
                  className={cn(
                    'flex h-7 min-w-7 shrink-0 items-center justify-center rounded-lg px-1.5 text-sm font-bold tabular-nums',
                    line.tone,
                  )}
                >
                  {line.count}
                </span>
                <span className='min-w-0 flex-1'>
                  <span className='block'>
                    {t(`sales.home.items.${line.key}`)}
                  </span>
                  {line.text ? (
                    <span className='block text-xs break-words text-muted-foreground'>
                      {line.text}
                    </span>
                  ) : null}
                </span>
                {line.amount !== null ? (
                  <span className='shrink-0 font-medium whitespace-nowrap tabular-nums'>
                    {money(line.amount)}
                  </span>
                ) : null}
                <ChevronRight
                  aria-hidden
                  className='size-4 shrink-0 text-muted-foreground'
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  return (
    <PageContainer>
      <PageHeader
        title={t('catalogs.modules.sales.title')}
        icon={ShoppingCart}
        tone='blue'
      />
      {stats.length ? (
        <div
          data-slot='sales-stats'
          className='grid grid-cols-1 gap-3 @container min-[600px]:grid-cols-2 min-[1100px]:grid-cols-4'
        >
          {stats}
        </div>
      ) : null}
      <Overview
        module='sales'
        attention={attention}
        recent={
          <section
            aria-label={t('catalogs.home.recent')}
            data-slot='catalog-home-recent'
            className={cn(CARD, 'gap-1')}
          >
            <h2 className='px-2 text-sm font-semibold'>
              {t('catalogs.home.recent')}
            </h2>
            {!recent ? (
              <div className='flex flex-col gap-2 px-2' aria-busy='true'>
                <Skeleton className='h-9 w-full' />
                <Skeleton className='h-9 w-full' />
              </div>
            ) : recent.length === 0 ? (
              <p className='px-2 py-1 text-sm text-muted-foreground'>
                {t('sales.home.noDocuments')}
              </p>
            ) : (
              <ul className='flex flex-col divide-y'>
                {recent.map((change) => {
                  const at = textOf(change.record.updatedAt);
                  return (
                    <li key={`${change.type}-${change.record.id}`}>
                      <Link
                        to={`${PATHS[change.type]}/${encodeURIComponent(change.record.id)}`}
                        className={ROW}
                      >
                        <span className='flex min-w-0 flex-1 flex-col'>
                          <span className='font-semibold tabular-nums'>
                            {textOf(change.record.number)}
                          </span>
                          <span className='text-xs break-words text-muted-foreground'>
                            {t(`sales.home.kinds.${change.type}`, {
                              customer: change.customer,
                            })}
                          </span>
                          <time
                            dateTime={at}
                            title={new Date(at).toLocaleString(i18n.language)}
                            className='text-xs text-muted-foreground'
                          >
                            {relativeTime(at, i18n.language)}
                          </time>
                        </span>
                        <ChangeChip change={change} />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        }
      />
    </PageContainer>
  );
}
