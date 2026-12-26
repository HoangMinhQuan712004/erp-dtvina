import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus, ShoppingBasket } from 'lucide-react';
import { useCallback, useMemo, useState, type ReactElement } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { useListData } from '#hooks/use-list-data';
import {
  DocumentListPage,
  type DocumentListContext,
  type DocumentListView,
  type DocumentRecord,
} from '#components/document-list';
import { EmptyState } from '#components/empty-state';
import { PageHeader } from '#components/page-header';
import { RecordLink } from '#components/record-link';
import { usePageSearch } from '#hooks/use-page-search';
import { dayText } from '#lib/day-text';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { today } from '../../accounting/invoices/draft.js';
import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { ORDER_KEY, ORDER_PATH } from '../config.js';
import { daysPast, numberOf, orderShown, shownPercent } from '../model.js';
import { Progress, ShownChip } from '../shared.js';
import { usePurchaseDefaults } from '../shared-hooks.js';

const RUNNING = ['approved', 'active'];

/** Days the goods are late, for an order still waiting for some of them. */
function lateDays(record: DocumentRecord, day: string): number {
  return RUNNING.includes(textOf(record.status)) &&
    numberOf(record.progressReceived) < 100
    ? daysPast(textOf(record.scheduleDate), day)
    : 0;
}

function Needed({
  record,
  day,
}: {
  readonly record: DocumentRecord;
  readonly day: string;
}): ReactElement {
  const { t } = useTranslation();
  const late = lateDays(record, day);
  return (
    <span
      className={cn(
        'flex flex-col leading-tight tabular-nums',
        late > 0 && 'text-destructive',
      )}
    >
      <span>{dayText(textOf(record.scheduleDate))}</span>
      {late > 0 ? (
        <span className='text-12'>
          {t('purchasingScreens.order.late', { count: late })}
        </span>
      ) : null}
    </span>
  );
}

function Received({
  record,
  day,
  none,
}: {
  readonly record: DocumentRecord;
  readonly day: string;
  /** Services only: nothing to receive. */
  readonly none: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  if (none)
    return (
      <span className='text-muted-foreground'>
        {t('shortForms.purchaseView.noReceive')}
      </span>
    );
  const value = numberOf(record.progressReceived);
  if (record.progressReceived === null || textOf(record.status) === 'draft')
    return null;
  if (value >= 100)
    return (
      <span className='font-medium text-tone-green-foreground'>
        {t('purchasingScreens.order.full')}
      </span>
    );
  const late = lateDays(record, day) > 0;
  return (
    <span className='flex w-full items-center gap-2'>
      {value > 0 ? (
        <Progress
          value={value}
          late={late}
          label={t('purchasingScreens.order.list.received')}
        />
      ) : null}
      <span
        className={cn(
          'shrink-0 text-12 tabular-nums',
          value > 0 && 'ml-auto',
          late && 'text-destructive',
        )}
      >
        {value > 0
          ? `${shownPercent(value)}%`
          : t('purchasingScreens.order.none')}
      </span>
    </span>
  );
}

/** Đơn mua hàng: late orders are found by their tab and red day (mockups/mua-hang/don-mua.html). */
export function OrderListPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const search = usePageSearch();
  const create = useDocumentCan(ORDER_KEY, 'create').can;
  const [day] = useState(today);
  const base = usePurchaseDefaults().companyCurrency;
  const found = useListData<{ data: string[] }>(
    'purchasing/orders/serviceOnly',
  );
  const services = useMemo(() => new Set(found.data?.data ?? []), [found.data]);
  const recordHref = useCallback(
    (record: DocumentRecord) =>
      `${ORDER_PATH}/${encodeURIComponent(record.id)}`,
    [],
  );
  const supplierName = useCallback(
    (context: DocumentListContext, record: DocumentRecord): string =>
      textOf(
        context.refs?.catalogs?.supplier?.[textOf(record.supplier)]?.name ??
          record.supplierName ??
          '',
      ),
    [],
  );
  const total = useCallback(
    (record: DocumentRecord): string => {
      const currency = textOf(record.currency);
      const text = formatAmount(textOf(record.grandTotal), i18n.language);
      return currency && currency !== base ? `${text} ${currency}` : text;
    },
    [base, i18n.language],
  );

  const columns = useCallback(
    (context: DocumentListContext): ColumnDef<DocumentRecord>[] => {
      const label = (key: string): string =>
        t(`purchasingScreens.order.list.${key}`);
      const priced = context.description?.fields.some(
        (field) => field.name === 'grandTotal',
      );
      return [
        {
          id: 'number',
          accessorFn: (record) => record.number,
          header: label('number'),
          enableHiding: false,
          meta: { label: label('number'), fitWidth: 160, minWidth: 150 },
          cell: ({ row }) => (
            <RecordLink
              to={{
                pathname: recordHref(row.original),
                search: context.search,
              }}
              className='font-medium tabular-nums'
            >
              {textOf(row.original.number)}
            </RecordLink>
          ),
        },
        {
          id: 'supplier',
          accessorFn: (record) => record.supplier,
          header: label('supplier'),
          meta: {
            label: label('supplier'),
            fitWidth: 240,
            minWidth: 160,
            wrap: true,
          },
          cell: ({ row }) => (
            <span className='break-words whitespace-normal'>
              {supplierName(context, row.original)}
            </span>
          ),
        },
        {
          id: 'status',
          accessorFn: (record) => record.status,
          header: label('status'),
          meta: { label: label('status'), fitWidth: 150, minWidth: 130 },
          cell: ({ row }) => <ShownChip shown={orderShown(row.original)} />,
        },
        {
          id: 'transactionDate',
          accessorFn: (record) => record.transactionDate,
          header: label('ordered'),
          meta: { label: label('ordered'), fitWidth: 110, minWidth: 100 },
          cell: ({ row }) => (
            <span className='tabular-nums'>
              {dayText(textOf(row.original.transactionDate))}
            </span>
          ),
        },
        {
          id: 'scheduleDate',
          accessorFn: (record) => record.scheduleDate,
          header: label('needed'),
          meta: { label: label('needed'), fitWidth: 130, minWidth: 110 },
          cell: ({ row }) => <Needed record={row.original} day={day} />,
        },
        {
          id: 'progressReceived',
          accessorFn: (record) => record.progressReceived,
          header: label('received'),
          meta: { label: label('received'), fitWidth: 110, minWidth: 90 },
          cell: ({ row }) => (
            <Received
              record={row.original}
              day={day}
              none={services.has(String(row.original.id))}
            />
          ),
        },
        {
          id: 'progressInvoiced',
          accessorFn: (record) => record.progressInvoiced,
          header: label('invoiced'),
          meta: { label: label('invoiced'), fitWidth: 130, minWidth: 110 },
          cell: ({ row }) =>
            numberOf(row.original.progressInvoiced) > 0 ? (
              <span className='tabular-nums'>
                {Math.round(numberOf(row.original.progressInvoiced))}%
              </span>
            ) : (
              <span className='text-muted-foreground'>
                {textOf(row.original.status) === 'draft'
                  ? ''
                  : t('purchasingScreens.order.none')}
              </span>
            ),
        },
        ...(priced
          ? [
              {
                id: 'grandTotal',
                accessorFn: (record: DocumentRecord) => record.grandTotal,
                header: label('total'),
                meta: {
                  label: label('total'),
                  align: 'end' as const,
                  fitWidth: 140,
                  minWidth: 120,
                },
                cell: ({ row }: { row: { original: DocumentRecord } }) => (
                  <span className='tabular-nums'>{total(row.original)}</span>
                ),
              } satisfies ColumnDef<DocumentRecord>,
            ]
          : []),
      ];
    },
    [t, recordHref, supplierName, total, day, services],
  );

  const renderCard = useCallback(
    (
      context: DocumentListContext,
    ): ReturnType<DocumentListView['renderCard']> =>
      function drawCard(row, card) {
        const record = row.original;
        const late = lateDays(record, day);
        const received = numberOf(record.progressReceived);
        return (
          <div
            data-slot='purchase-order-card'
            className='relative flex flex-col gap-1.5 rounded-lg border border-border bg-card py-2 pr-1 pl-3 text-sm'
          >
            <div className='flex min-h-11 flex-wrap items-center gap-2'>
              {card.select ? (
                <span className='relative z-10 flex'>{card.select}</span>
              ) : null}
              <RecordLink
                to={{ pathname: recordHref(record), search: context.search }}
                className='font-medium tabular-nums after:absolute after:inset-0 after:rounded-lg'
              >
                {textOf(record.number)}
              </RecordLink>
              <span className='ml-auto'>
                <ShownChip shown={orderShown(record)} />
              </span>
              <span className='relative z-10'>{card.actions}</span>
            </div>
            <div className='flex items-start justify-between gap-x-3 pr-2'>
              <span className='min-w-0 flex-1 break-words'>
                {supplierName(context, record)}
              </span>
              {record.grandTotal !== undefined ? (
                <span className='shrink-0 font-medium whitespace-nowrap tabular-nums'>
                  {total(record)}
                </span>
              ) : null}
            </div>
            <div className='flex flex-wrap justify-between gap-x-3 pr-2 text-13 text-muted-foreground'>
              <span className={cn(late > 0 && 'text-destructive')}>
                {t('purchasingScreens.order.list.neededOn', {
                  date: dayText(textOf(record.scheduleDate)),
                })}
                {late > 0
                  ? `, ${t('purchasingScreens.order.late', { count: late })}`
                  : ''}
              </span>
              {services.has(String(record.id)) ? (
                <span>{t('shortForms.purchaseView.noReceive')}</span>
              ) : received >= 100 ? (
                <span>{t('purchasingScreens.order.list.receivedFull')}</span>
              ) : received > 0 ? (
                <span>
                  {t('purchasingScreens.order.list.receivedPart', {
                    percent: Math.round(received),
                  })}
                </span>
              ) : null}
            </div>
          </div>
        );
      },
    [t, recordHref, supplierName, total, day, services],
  );

  const running = { field: 'status', op: 'in' as const, value: RUNNING };
  const view: DocumentListView = {
    tableId: `documents.${ORDER_KEY}`,
    header: (
      <PageHeader
        title={t('purchasingScreens.order.title')}
        icon={ShoppingBasket}
        tone='blue'
        primaryAction={
          create
            ? {
                label: t('purchasingScreens.order.new'),
                icon: Plus,
                render: <Link to={{ pathname: `${ORDER_PATH}/new`, search }} />,
              }
            : undefined
        }
      />
    ),
    searchPlaceholder: t('purchasingScreens.order.list.search'),
    defaultSorting: [{ id: 'scheduleDate', desc: false }],
    quickTabs: {
      label: t('listToolbar.tabsLabel'),
      tabs: [
        { value: 'all', label: t('purchasingScreens.order.tabs.all') },
        {
          value: 'late',
          label: t('purchasingScreens.order.tabs.late'),
          conditions: [
            running,
            { field: 'scheduleDate', op: 'lt', value: day },
            { field: 'progressReceived', op: 'lt', value: '100' },
          ],
        },
        {
          value: 'waiting',
          label: t('purchasingScreens.order.tabs.waiting'),
          conditions: [
            running,
            { field: 'progressReceived', op: 'lt', value: '100' },
          ],
        },
        {
          value: 'awaitingBill',
          label: t('purchasingScreens.order.tabs.awaitingBill'),
          conditions: [
            running,
            { field: 'progressReceived', op: 'gte', value: '100' },
          ],
        },
        {
          value: 'draft',
          label: t('purchasingScreens.order.tabs.draft'),
          conditions: [{ field: 'status', op: 'eq', value: 'draft' }],
        },
      ],
    },
    hideByDefault: 'cancelled',
    savedViews: true,
    common: ['supplier', 'transactionDate', 'scheduleDate', 'setWarehouse'],
    columns,
    filterFields: (_description, fields) => [...fields],
    serverConditions: (conditions) => conditions,
    renderCard,
    emptyState: () => (
      <EmptyState
        icon={ShoppingBasket}
        tone='blue'
        title={t('purchasingScreens.order.empty.title')}
        description={t('purchasingScreens.order.empty.description')}
        action={
          create ? (
            <Link
              to={{ pathname: `${ORDER_PATH}/new`, search }}
              className='inline-flex min-h-11 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground'
            >
              <Plus className='size-4' aria-hidden />
              {t('purchasingScreens.order.new')}
            </Link>
          ) : undefined
        }
      />
    ),
    noResultsState: (context) => (
      <EmptyState
        variant='filtered'
        icon={ShoppingBasket}
        tone='blue'
        description={
          context.q
            ? t('dataTable.noMatch.search', { q: context.q })
            : t('catalogs.common.noMatchFilters', {
                count: context.conditions.length,
              })
        }
        actionLabel={t('dataTable.clearSearchAndFilters')}
        onClearFilters={context.clear}
      />
    ),
  };

  return (
    <DocumentListPage
      type={ORDER_KEY}
      columns={[
        'number',
        'supplier',
        'supplierName',
        'status',
        'transactionDate',
        'scheduleDate',
        'progressReceived',
        'progressInvoiced',
        'grandTotal',
        'currency',
      ]}
      recordHref={recordHref}
      view={view}
    />
  );
}
