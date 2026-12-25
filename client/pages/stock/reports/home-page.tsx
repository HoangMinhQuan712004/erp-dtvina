import { useTranslation } from '@nocobase/i18n/client';
import {
  ChevronRight,
  FilePen,
  PackageOpen,
  Truck,
  Warehouse,
} from 'lucide-react';
import type { ComponentType, ReactElement } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { TONE_CLASSES, type Tone } from '#components/tone';
import { Skeleton } from '#components/ui/skeleton';
import { Button } from '#components/ui/button';
import { StatusBadge } from '#components/status-badge';
import type { DocumentStatus } from '#components/document-status';
import { relativeTime } from '#extensions/nocobase-inbox/model';

import { Overview } from '../../subsystem-home/overview.js';
import type { CatalogModule } from '../../catalogs/modules.js';
import { CARD } from '../../catalogs/module-home.js';
import {
  COUNT_PATH,
  DRAFT_ENTRIES_PATH,
  ENTRY_PATH,
  entriesWhere,
} from '../voucher-config.js';
import { figure, useStockBreadcrumb, useStockReport } from './model.js';
import { useFeatureOff } from '#lib/features';

/**
 * The Kho overview (docs/design/kho-ui.md, mục 6; mock tong-quan): the flow diagram of `MODULE_PROCESSES.stock`, "Cần chú ý" and "Mới
 * cập nhật" from one aggregated read (`GET /api/stock/reports/home`, which leaves out what the viewer may not see), and a card with the
 * value of the stock. A company with nothing in it yet is shown the first three steps instead.
 */
interface Home {
  readonly framework: string;
  readonly perpetual: boolean;
  readonly isNew: boolean;
  readonly attention: {
    readonly inTransit?: {
      readonly count: number;
      readonly oldestDays: number;
      readonly value: number;
    };
    readonly unclosedMonth?: {
      readonly period: string;
      readonly items: number;
      readonly rows: number;
    };
    readonly drafts?: {
      readonly count: number;
      readonly entries: number;
      readonly counts: number;
    };
    readonly glGap?: {
      readonly count: number;
      readonly amount: number;
      readonly upTo: string;
      readonly accounts: readonly { readonly number: string | null }[];
    };
    readonly noOpening?: boolean;
    readonly noMethod?: boolean;
  };
  readonly recent?: readonly {
    readonly type: 'stockEntry' | 'stockReconciliation';
    readonly id: string;
    readonly number: string | null;
    readonly status: string;
    readonly purpose: string | null;
    readonly typeName: string | null;
    readonly warehouseName: string | null;
    readonly remark: string | null;
    readonly transitStatus: string | null;
    readonly updatedAt: string | null;
  }[];
  readonly value?: {
    readonly total: number;
    readonly items: number;
    readonly warehouses: number;
    readonly lastMonthEnd: string;
    readonly asOf: string;
    readonly lastMonthValue: number | null;
    readonly provisionalItems: number;
    readonly provisionalMonth: string | null;
    readonly groups: readonly {
      readonly name: string | null;
      readonly value: number;
      readonly accounts: readonly string[];
    }[];
  };
}

function statusKey(status: string, transit: string | null): string {
  if (status === 'approved' && transit === 'inTransit') return 'inTransit';
  if (status === 'approved' && transit === 'partlyReceived')
    return 'partlyReceived';
  return status === 'draft' || status === 'cancelled' ? status : 'approved';
}

function statusOf(status: string, transit: string | null): DocumentStatus {
  const key = statusKey(status, transit);
  return key === 'draft' || key === 'cancelled'
    ? key
    : key === 'approved'
      ? 'approved'
      : 'active';
}

const ROW =
  'flex min-h-13 min-w-0 items-center gap-3 rounded-lg px-2 py-1.5 text-sm outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50';

interface Attention {
  readonly key: string;
  readonly to: string;
  readonly tone: Tone;
  readonly count: string;
  readonly text: string;
  readonly note?: string;
  readonly amount?: string;
}

export function StockHome({
  module,
}: {
  readonly module: CatalogModule;
}): ReactElement {
  const { t, i18n } = useTranslation();
  // Kế toán off: no contra account, no account lines, no check against the ledger (tat-phan-he-kiem-ke 2.24, 2.25, 2.27).
  const noAccounting = useFeatureOff('accounting');
  const language = i18n.language;
  useStockBreadcrumb(null);
  const read = useStockReport<Home>('home', {}, { keepPrevious: true });
  const data = read.data;

  const rows: Attention[] = [];
  const a = data?.attention;
  const day = (iso: string): string => {
    const [y, m, d] = iso.slice(0, 10).split('-');
    return d && m && y ? `${d}/${m}` : iso;
  };
  if (a?.inTransit)
    rows.push({
      key: 'inTransit',
      to: entriesWhere([
        {
          field: 'transitStatus',
          op: 'in',
          value: ['inTransit', 'partlyReceived'],
        },
      ]),
      tone: 'amber',
      count: figure(a.inTransit.count, language),
      text: t('stockReports.home.inTransit'),
      ...(a.inTransit.oldestDays > 0
        ? {
            note: t('stockReports.home.inTransitOld', {
              days: a.inTransit.oldestDays,
            }),
          }
        : {}),
      ...(a.inTransit.value > 0
        ? { amount: figure(a.inTransit.value, language) }
        : {}),
    });
  if (a?.unclosedMonth)
    rows.push({
      key: 'unclosed',
      to: '/stock/periods',
      tone: 'rose',
      count: '!',
      text: t('stockReports.home.unclosed', {
        month: Number(a.unclosedMonth.period.slice(5, 7)),
      }),
      note: t('stockReports.home.unclosedNote', {
        items: a.unclosedMonth.items,
        rows: a.unclosedMonth.rows,
      }),
    });
  if (a?.drafts)
    rows.push({
      key: 'drafts',
      to: DRAFT_ENTRIES_PATH,
      tone: 'blue',
      count: figure(a.drafts.count, language),
      text: t('stockReports.home.drafts'),
      note: t('stockReports.home.draftsNote', {
        entries: a.drafts.entries,
        counts: a.drafts.counts,
      }),
    });
  if (a?.glGap && !noAccounting) {
    const accountNumbers = a.glGap.accounts
      .map((account) => account.number)
      .filter(Boolean)
      .join(', ');
    rows.push({
      key: 'glGap',
      to: '/stock/comparison',
      tone: 'rose',
      count: figure(a.glGap.count, language),
      text: t('stockReports.home.glGap'),
      note: t('stockReports.home.glGapNote', {
        accounts: accountNumbers,
        date: day(a.glGap.upTo),
      }),
      amount: figure(a.glGap.amount, language),
    });
  }
  if (a?.noOpening)
    rows.push({
      key: 'noOpening',
      to: ENTRY_PATH,
      tone: 'blue',
      count: '!',
      text: t('stockReports.home.noOpening'),
    });
  if (a?.noMethod)
    rows.push({
      key: 'noMethod',
      to: '/stock/periods',
      tone: 'amber',
      count: '!',
      text: t('stockReports.home.noMethod'),
    });

  // A refused or failed read draws no block: a skeleton would turn for ever.
  const attention = read.error && !data ? null : (
    <section
      aria-label={t('stockReports.home.attention')}
      aria-busy={!data}
      data-slot='module-home-attention'
      className={cn(CARD, 'gap-1')}
    >
      <h2 className='px-2 text-sm font-semibold'>
        {t('stockReports.home.attention')}
      </h2>
      {!data ? (
        <div className='flex flex-col gap-2 px-2'>
          <Skeleton className='h-9 w-full' />
          <Skeleton className='h-9 w-full' />
        </div>
      ) : rows.length === 0 ? (
        <p className='px-2 py-1 text-sm text-muted-foreground'>
          {t('stockReports.home.attentionNone')}
        </p>
      ) : (
        <ul className='flex flex-col'>
          {rows.map((row) => (
            <li key={row.key}>
              <Link to={row.to} data-attention={row.key} className={ROW}>
                <span
                  className={cn(
                    'flex h-9 min-w-10 shrink-0 items-center justify-center rounded-lg px-1.5 text-20 font-bold tabular-nums',
                    TONE_CLASSES[row.tone].soft,
                  )}
                >
                  {row.count}
                </span>
                <span className='min-w-0 flex-1'>
                  {row.text}
                  {row.note ? (
                    <span className='block text-xs text-muted-foreground'>
                      {row.note}
                    </span>
                  ) : null}
                </span>
                {row.amount ? (
                  <span className='shrink-0 text-sm font-medium tabular-nums'>
                    {row.amount}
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

  const recent = data?.recent;
  const recentBlock = recent ? (
    <section
      aria-label={t('stockReports.home.recent')}
      data-slot='catalog-home-recent'
      data-home-recent
      className={cn(CARD, 'gap-1')}
    >
      <h2 className='px-2 text-sm font-semibold'>
        {t('stockReports.home.recent')}
      </h2>
      {recent.length === 0 ? (
        <p className='px-2 py-1 text-sm text-muted-foreground'>
          {t('stockReports.home.recentNone')}
        </p>
      ) : (
        <ul className='flex flex-col'>
          {recent.map((row) => (
            <li key={`${row.type}-${row.id}`}>
              <Link
                to={`${row.type === 'stockEntry' ? ENTRY_PATH : COUNT_PATH}/${encodeURIComponent(row.id)}`}
                className={ROW}
              >
                <IconTile
                  icon={row.type === 'stockEntry' ? Truck : PackageOpen}
                  tone={module.tone}
                  size={24}
                />
                <span className='flex min-w-0 flex-1 flex-col'>
                  <span className='truncate font-medium'>
                    {row.number ?? row.id}
                  </span>
                  <span className='truncate text-xs text-muted-foreground'>
                    {[row.typeName, row.warehouseName ?? row.remark]
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                  {row.updatedAt ? (
                    <time
                      className='truncate text-xs text-muted-foreground'
                      dateTime={row.updatedAt}
                    >
                      {relativeTime(row.updatedAt, language)}
                    </time>
                  ) : null}
                </span>
                <StatusBadge
                  size='sm'
                  status={statusOf(row.status, row.transitStatus)}
                >
                  {t(
                    `stockReports.home.status.${statusKey(row.status, row.transitStatus)}`,
                  )}
                </StatusBadge>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  ) : null;

  const value = data?.value;
  const top = value ? Math.max(...value.groups.map((g) => g.value), 1) : 1;
  const delta =
    value && value.lastMonthValue !== null
      ? value.total - value.lastMonthValue
      : null;
  const valueCard = value ? (
    <section
      aria-label={t('stockReports.home.value')}
      data-slot='stock-home-value'
      className={cn(CARD, 'gap-2 px-4 pb-4')}
    >
      <div className='flex items-baseline justify-between gap-3'>
        <h2 className='text-sm font-semibold'>
          {t('stockReports.home.value')}
        </h2>
        <Link
          to='/stock/reports/summary?period=month'
          className='inline-flex items-center gap-1 text-sm text-primary hover:underline pointer-coarse:min-h-11'
        >
          {t('stockReports.home.openBalance')}
          <ChevronRight aria-hidden className='size-4' />
        </Link>
      </div>
      <div className='flex flex-wrap items-baseline gap-x-3 gap-y-1'>
        <p className='font-heading text-28 leading-9 font-semibold tracking-tight tabular-nums'>
          {figure(value.total, language)} {t('stockReports.common.currency')}
        </p>
        <p className='text-sm text-muted-foreground'>
          {t('stockReports.home.valueItems', {
            items: value.items,
            warehouses: value.warehouses,
            date: value.asOf.slice(0, 10).split('-').reverse().join('/'),
          })}
        </p>
      </div>
      {delta !== null ? (
        <p className='text-sm text-muted-foreground'>
          {t(
            delta >= 0
              ? 'stockReports.home.valueUp'
              : 'stockReports.home.valueDown',
            {
              amount: figure(Math.abs(delta), language),
              month: Number(value.lastMonthEnd.slice(5, 7)),
            },
          )}
          {value.provisionalItems > 0 && value.provisionalMonth
            ? ` ${t('stockReports.home.valueProvisional', {
                count: value.provisionalItems,
                month: Number(value.provisionalMonth.slice(5, 7)),
              })}`
            : ''}
        </p>
      ) : null}
      {value.groups.length > 0 ? (
        <ul className='flex flex-col gap-1.5 pt-1 text-sm'>
          {value.groups.map((group) => (
            <li
              key={`${group.accounts.join()}-${group.name}`}
              className='grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_auto] items-center gap-3 max-sm:grid-cols-[minmax(0,1fr)_auto]'
            >
              <span className='min-w-0 truncate'>
                {group.name}
                {group.accounts.length > 0 && !noAccounting ? (
                  <span className='text-muted-foreground'>
                    {' '}
                    {t('stockReports.home.account', {
                      accounts: group.accounts.join(', '),
                    })}
                  </span>
                ) : null}
              </span>
              <span
                aria-hidden
                className='h-2 overflow-hidden rounded-full bg-muted max-sm:order-3 max-sm:col-span-2'
              >
                <span
                  className={cn(
                    'block h-full rounded-full',
                    TONE_CLASSES[module.tone].strong,
                  )}
                  style={{
                    width: `${Math.max(2, (group.value / top) * 100)}%`,
                  }}
                />
              </span>
              <span className='text-right tabular-nums'>
                {figure(group.value, language)}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  ) : null;

  const header = (
    <PageHeader
      title={t('catalogs.modules.stock.title')}
      description={t('catalogs.modules.stock.description')}
      icon={module.icon}
      tone={module.tone}
    />
  );

  if (data?.isNew)
    return (
      <PageContainer>
        {header}
        <section
          data-slot='stock-home-start'
          className={cn(CARD, 'gap-3 px-4 pb-4')}
        >
          <h2 className='text-base font-semibold'>
            {t('stockReports.home.startTitle')}
          </h2>
          <p className='text-sm text-muted-foreground'>
            {t('stockReports.home.startText')}
          </p>
          <div className='flex flex-wrap gap-2'>
            {(
              [
                ['/stock/warehouses', Warehouse, 'startWarehouse'],
                ['/stock/items', PackageOpen, 'startItem'],
                [ENTRY_PATH, FilePen, 'startEntry'],
              ] as [string, ComponentType<{ className?: string }>, string][]
            ).map(([to, Icon, key]) => (
              <Button key={key} variant='outline' render={<Link to={to} />}>
                <Icon aria-hidden />
                {t(`stockReports.home.${key}`)}
              </Button>
            ))}
          </div>
        </section>
        <Overview module='stock' />
      </PageContainer>
    );

  return (
    <PageContainer>
      {header}
      <Overview
        module='stock'
        attention={attention}
        recent={recentBlock}
        afterFirstCard={valueCard}
      />
    </PageContainer>
  );
}
