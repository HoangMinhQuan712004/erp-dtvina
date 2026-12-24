import { useApiClient } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { ChevronRight, ShoppingBasket } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import type { DocumentRecord } from '#components/document-list';
import { PageContainer } from '#components/page-container';
import { CutText } from '#components/cut-text';
import { PageHeader } from '#components/page-header';
import { InvoiceStatusBadge } from '#components/accounting-document/payment-status';
import { Skeleton } from '#components/ui/skeleton';
import { useDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';
import { relativeTime } from '#extensions/nocobase-inbox/model';

import { useCatalogLinks } from '../catalogs/links.js';
import { formatAmount, textOf } from '../catalogs/form-model.js';
import { CARD } from '../catalogs/module-home.js';
import { Overview } from '../subsystem-home/overview.js';
import {
  OPENING_DEBTS_PATH,
  ORDER_PATH,
  PAYMENT_PATH,
  RECEIPT_PATH,
} from './config.js';
import { INVOICE_PATH } from './invoice/goods-model.js';
import { orderShown, receiptShown } from './model.js';
import { PayChip } from './pay/status.js';
import { REQUEST_PATH, RUNNING, stageOf } from './request/model.js';
import { RETURNS_PATH } from './return/model.js';
import { RequestChip } from './request/status.js';
import { ShownChip } from './shared.js';

interface Attention {
  readonly key:
    | 'overdueInvoices'
    | 'dueThisWeek'
    | 'lateOrders'
    | 'unbilledReceipts'
    | 'awaitingAdjustment'
    | 'supplierOwes';
  readonly count: number;
  readonly amount: number | null;
  readonly days: number | null;
  readonly date: string | null;
  readonly supplier: string | null;
  readonly number: string | null;
  readonly list: { readonly type: string; readonly filter: readonly object[] };
}

interface HomeData {
  readonly currency: string;
  readonly attention: readonly Attention[];
  /** Null while material requests are off, not the person's to see, or none waits. */
  readonly requests?: {
    readonly count: number;
    readonly earliest: string | null;
  } | null;
  readonly start:
    | readonly {
        readonly key: 'suppliers' | 'items' | 'openingDebts';
        readonly done: boolean;
      }[]
    | null;
}

const LIST_PATHS: Readonly<Record<string, string>> = {
  purchaseOrder: ORDER_PATH,
  purchaseReceipt: RECEIPT_PATH,
  purchaseInvoice: INVOICE_PATH,
  paymentEntry: PAYMENT_PATH,
  materialRequest: REQUEST_PATH,
};

const TONES: Readonly<Record<Attention['key'], string>> = {
  overdueInvoices: 'bg-tone-rose-surface text-tone-rose-foreground',
  dueThisWeek: 'bg-tone-amber-surface text-tone-amber-foreground',
  lateOrders: 'bg-tone-rose-surface text-tone-rose-foreground',
  unbilledReceipts: 'bg-tone-violet-surface text-tone-violet-foreground',
  awaitingAdjustment: 'bg-tone-amber-surface text-tone-amber-foreground',
  supplierOwes: 'bg-tone-amber-surface text-tone-amber-foreground',
};

const ROW =
  'flex min-h-13 min-w-0 items-center gap-3 rounded-lg px-2 py-1.5 text-sm outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50';

const TYPES = [
  'purchaseOrder',
  'purchaseReceipt',
  'purchaseInvoice',
  'paymentEntry',
  'materialRequest',
] as const;
type Type = (typeof TYPES)[number];
const RECENT = 6;

interface Change {
  readonly type: Type;
  readonly record: DocumentRecord;
  readonly supplier: string;
}

/** The documents of buying changed last: each type is asked, a type the person may not read is left out. */
function useRecentDocuments() {
  const api = useApiClient();
  // A switched-off part answers 404: it is not asked.
  const noRequests = useFeatureOff('materialRequests');
  const [attempt, setAttempt] = useState(0);
  const [items, setItems] = useState<readonly Change[]>();
  useDataChange(
    TYPES.map((type) => `documents/${type}`),
    () => setAttempt((count) => count + 1),
  );
  useEffect(() => {
    const controller = new AbortController();
    void Promise.allSettled(
      TYPES.filter((type) => !noRequests || type !== 'materialRequest').map(
        async (type) => {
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
                      { field: 'partyType', op: 'eq', value: 'supplier' },
                    ]),
                  }
                : {}),
            },
            signal: controller.signal,
          });
          return data.items.map((record): Change => ({
            type,
            record,
            supplier:
              data.refs?.catalogs?.supplier?.[textOf(record.supplier)]?.name ??
              textOf(record.supplierName ?? record.partyName),
          }));
        },
      ),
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
  }, [api, attempt, noRequests]);
  return items;
}

function Chip({ change }: { readonly change: Change }): ReactElement {
  if (change.type === 'purchaseOrder')
    return <ShownChip shown={orderShown(change.record)} />;
  if (change.type === 'purchaseReceipt')
    return <ShownChip shown={receiptShown(change.record)} />;
  if (change.type === 'materialRequest')
    return (
      <RequestChip
        stage={stageOf(change.record)}
        purpose={textOf(change.record.purpose)}
      />
    );
  if (change.type === 'paymentEntry')
    return <PayChip status={textOf(change.record.status)} />;
  return <InvoiceStatusBadge record={change.record} size='sm' />;
}

export function PurchasingHome(): ReactElement {
  const { t, i18n } = useTranslation();
  const links = useCatalogLinks('purchasing');
  const canOpening = useCan({
    resource: { type: 'settings', id: 'purchasing.settings' },
    action: 'update',
  }).can;
  const home = useListData<{ data: HomeData }>('purchasing/home', {
    scopes: TYPES.map((type) => `documents/${type}`),
    remember: true,
  });
  const recent = useRecentDocuments();
  const data = home.data?.data;

  const money = (value: number): string =>
    formatAmount(String(Math.round(value)), i18n.language);
  const words = (item: Attention): string => {
    const values = {
      count: item.days ?? 0,
      supplier: item.supplier ?? '',
      number: item.number ?? '',
      date: item.date ? dayText(item.date) : '',
    };
    if (item.key === 'supplierOwes')
      return t('purchasingPay.home.words.supplierOwes', { count: item.count });
    if (item.key === 'dueThisWeek')
      return t(
        item.days === 0
          ? 'purchasingPay.home.dueToday'
          : item.days === 1
            ? 'purchasingPay.home.dueTomorrow'
            : 'purchasingPay.home.dueOn',
        values,
      );
    return t(`purchasingPay.home.words.${item.key}`, values);
  };
  const startPath = {
    suppliers: links.opens('purchasingSuppliers')
      ? links.listPath('supplier')
      : undefined,
    items: links.listPath('item'),
    // The opening debts are a child of the payables, which asks for the reports.
    openingDebts:
      canOpening && links.opens('purchasingPayables')
        ? OPENING_DEBTS_PATH
        : undefined,
  } as const;
  const start = data?.start?.filter(
    (step) => !step.done && startPath[step.key],
  );

  const attention = !data ? (
    home.error ? null : (
      <section
        aria-label={t('catalogList.home.attention')}
        aria-busy='true'
        data-slot='module-home-attention'
        className={cn(CARD, 'gap-2 px-4 pb-3')}
      >
        <Skeleton className='h-9 w-full' />
        <Skeleton className='h-9 w-full' />
      </section>
    )
  ) : start?.length ? (
    <section
      aria-label={t('purchasingPay.home.start')}
      data-slot='module-home-attention'
      className={cn(CARD, 'gap-1')}
    >
      <h2 className='px-2 text-sm font-semibold'>
        {t('purchasingPay.home.start')}
      </h2>
      <ul className='flex flex-col divide-y'>
        {data.start?.map((step, index) => {
          const path = startPath[step.key];
          return step.done || !path ? null : (
            <li key={step.key}>
              <Link to={path} className={ROW} data-start={step.key}>
                <span className='flex size-7 shrink-0 items-center justify-center rounded-lg bg-tone-blue-surface text-sm font-bold text-tone-blue-foreground tabular-nums'>
                  {index + 1}
                </span>
                <span className='min-w-0 flex-1'>
                  <span className='block'>
                    {t(`purchasingPay.home.steps.${step.key}.title`)}
                  </span>
                  <span className='block text-xs text-muted-foreground'>
                    {t(`purchasingPay.home.steps.${step.key}.text`)}
                  </span>
                </span>
                <ChevronRight
                  aria-hidden
                  className='size-4 shrink-0 text-muted-foreground'
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  ) : (
    <section
      aria-label={t('catalogList.home.attention')}
      data-slot='module-home-attention'
      className={cn(CARD, 'gap-1')}
    >
      <h2 className='px-2 text-sm font-semibold'>
        {t('catalogList.home.attention')}
      </h2>
      {data.attention.length === 0 && !data.requests ? (
        <p className='px-2 py-1 text-sm text-muted-foreground'>
          {t('catalogList.home.attentionNone')}
        </p>
      ) : (
        <ul className='flex flex-col divide-y'>
          {data.attention.map((item) => {
            const to =
              item.list.type === 'purchaseReturn'
                ? `${RETURNS_PATH}?tab=owed`
                : `${LIST_PATHS[item.list.type]}?${new URLSearchParams({ filter: JSON.stringify(item.list.filter) }).toString()}`;
            return (
              <li key={item.key}>
                <Link to={to} data-attention={item.key} className={ROW}>
                  <span
                    className={cn(
                      'flex h-7 min-w-7 shrink-0 items-center justify-center rounded-lg px-1.5 text-sm font-bold tabular-nums',
                      TONES[item.key],
                    )}
                  >
                    {item.count}
                  </span>
                  <span className='min-w-0 flex-1'>
                    <span className='block'>
                      {t(`purchasingPay.home.items.${item.key}`)}
                    </span>
                    <span className='block text-xs break-words text-muted-foreground'>
                      {words(item)}
                    </span>
                  </span>
                  {item.amount !== null ? (
                    <span className='shrink-0 font-medium whitespace-nowrap tabular-nums'>
                      {money(item.amount)}
                    </span>
                  ) : null}
                  <ChevronRight
                    aria-hidden
                    className='size-4 shrink-0 text-muted-foreground'
                  />
                </Link>
              </li>
            );
          })}
          {data.requests ? (
            <li>
              <Link
                to={`${REQUEST_PATH}?${new URLSearchParams({
                  filter: JSON.stringify([
                    { field: 'status', op: 'in', value: RUNNING },
                    { field: 'purpose', op: 'eq', value: 'purchase' },
                    { field: 'progressOrdered', op: 'lt', value: '100' },
                  ]),
                }).toString()}`}
                data-attention='openRequests'
                className={ROW}
              >
                <span className='flex h-7 min-w-7 shrink-0 items-center justify-center rounded-lg bg-tone-blue-surface px-1.5 text-sm font-bold text-tone-blue-foreground tabular-nums'>
                  {data.requests.count}
                </span>
                <span className='min-w-0 flex-1'>
                  <span className='block'>
                    {t('purchasingPay.home.items.openRequests')}
                  </span>
                  {data.requests.earliest ? (
                    <span className='block text-xs break-words text-muted-foreground'>
                      {t('purchasingPay.home.words.openRequests', {
                        date: dayText(data.requests.earliest),
                      })}
                    </span>
                  ) : null}
                </span>
                <ChevronRight
                  aria-hidden
                  className='size-4 shrink-0 text-muted-foreground'
                />
              </Link>
            </li>
          ) : null}
        </ul>
      )}
    </section>
  );

  return (
    <PageContainer>
      <PageHeader
        title={t('catalogs.modules.purchasing.title')}
        icon={ShoppingBasket}
        tone='blue'
      />
      <Overview
        module='purchasing'
        attention={attention}
        recent={
          <section
            aria-label={t('catalogs.home.recent')}
            data-slot='catalog-home-recent'
            data-home-recent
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
                {t('purchasingPay.home.noDocuments')}
              </p>
            ) : (
              <ul className='flex flex-col divide-y'>
                {recent.map((change) => {
                  const at = textOf(change.record.updatedAt);
                  return (
                    <li key={`${change.type}-${change.record.id}`}>
                      <Link
                        to={`${LIST_PATHS[change.type]}/${encodeURIComponent(change.record.id)}`}
                        className={ROW}
                      >
                        <span className='flex min-w-0 flex-1 flex-col'>
                          <span className='font-semibold tabular-nums'>
                            {textOf(change.record.number)}
                          </span>
                          <CutText
                            text={
                              change.type === 'materialRequest'
                                ? t(
                                    change.record.autoReorder
                                      ? 'purchasingPay.home.kinds.autoRequest'
                                      : 'purchasingPay.home.kinds.materialRequest',
                                    {
                                      items: textOf(change.record.itemSummary),
                                    },
                                  )
                                : t(`purchasingPay.home.kinds.${change.type}`, {
                                    supplier: change.supplier,
                                  })
                            }
                            lines={1}
                            className='text-xs text-muted-foreground'
                          />
                          <time
                            dateTime={at}
                            title={new Date(at).toLocaleString(i18n.language)}
                            className='text-xs text-muted-foreground'
                          >
                            {relativeTime(at, i18n.language)}
                          </time>
                        </span>
                        <Chip change={change} />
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
