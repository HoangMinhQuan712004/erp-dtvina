import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import {
  CircleAlert,
  CircleCheck,
  ClipboardList,
  FileText,
  Loader2,
  Plus,
  Reply,
  Truck,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useState, type ReactElement } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import {
  DocumentListPage,
  type DocumentListContext,
  type DocumentListView,
  type DocumentRecord,
} from '#components/document-list';
import { EmptyState } from '#components/empty-state';
import { PageHeader } from '#components/page-header';
import { RecordLink } from '#components/record-link';
import { buildListPath, useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { daysSince } from './days.js';
import { today } from '../../accounting/invoices/draft.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { daysPast, numberOf, shownPercent } from '../../purchasing/model.js';
import { Progress } from '../../purchasing/shared.js';
import { SellingChip } from './chips.js';
import {
  DELIVERY_KEY,
  DELIVERY_PATH,
  ORDER_KEY,
  ORDER_PATH,
  QUOTATION_KEY,
  QUOTATION_PATH,
} from './config.js';
import { useSalesDefaults } from './defaults.js';
import { useIsMobile } from '#hooks/use-mobile';
import { usePageSearchParams } from '#hooks/use-page-search';
import { DeliveryLoad, DeliveryToday } from './delivery-load.js';
import { mailShortDay } from './mail-words.js';
import { deliveryShown, orderShown, quotationShown } from './model.js';

type Kind = 'quotation' | 'order' | 'delivery';

const SPEC = {
  quotation: {
    key: QUOTATION_KEY,
    path: QUOTATION_PATH,
    icon: FileText as LucideIcon,
    sort: { id: 'validTill', desc: false },
  },
  order: {
    key: ORDER_KEY,
    path: ORDER_PATH,
    icon: ClipboardList as LucideIcon,
    sort: { id: 'deliveryDate', desc: false },
  },
  delivery: {
    key: DELIVERY_KEY,
    path: DELIVERY_PATH,
    icon: Truck as LucideIcon,
    sort: { id: 'postingDate', desc: true },
  },
} as const;

const RUNNING = ['approved', 'active'];

/** Days a quotation's last day is past, or an order's delivery day is past while goods are still to be delivered. */
function lateDays(kind: Kind, record: DocumentRecord, day: string): number {
  if (kind === 'delivery' || !RUNNING.includes(textOf(record.status))) return 0;
  if (kind === 'quotation')
    return record.isExpired === true ||
      record.isLost === true ||
      record.isSuperseded === true
      ? 0
      : daysPast(textOf(record.validTill), day);
  return numberOf(record.progressDelivered) < 100 &&
    record.skipDeliveryNote !== true
    ? daysPast(textOf(record.deliveryDate), day)
    : 0;
}

function Percent({
  value,
  label,
  late,
}: {
  readonly value: unknown;
  readonly label: string;
  readonly late?: boolean;
}): ReactElement | null {
  if (value === null || value === undefined) return null;
  const done = numberOf(value);
  return (
    <span className='flex w-full items-center gap-2'>
      {done > 0 ? <Progress value={done} late={late} label={label} /> : null}
      <span
        className={cn('shrink-0 text-12 tabular-nums', done > 0 && 'ml-auto')}
      >
        {`${shownPercent(done)}%`}
      </span>
    </span>
  );
}

/**
 * "Gửi khách" of a quotation (mock tg-4). A draft, one waiting for approval or sent back has nothing to send yet: blank,
 * not "Chưa gửi".
 */
function QuotationMailState({
  record,
}: {
  readonly record: DocumentRecord;
}): ReactElement | null {
  const { t } = useTranslation();
  const word = (key: string, options?: Record<string, unknown>): string =>
    t(`sales.screens.quotation.mail.list.${key}`, options);
  const state = textOf(record.mailState) || 'none';
  const at = textOf(record.mailAt);
  if (state === 'none')
    return ['approved', 'active', 'completed'].includes(
      textOf(record.status),
    ) ? (
      <span className='whitespace-nowrap text-muted-foreground'>
        {word('none')}
      </span>
    ) : null;
  const wrap = 'inline-flex items-center gap-1.5 whitespace-nowrap';
  if (state === 'replied')
    return (
      <span
        className={cn(
          wrap,
          record.mailUnread === true && 'font-semibold text-primary',
        )}
      >
        <Reply aria-hidden className='size-[15px] shrink-0' />
        {word('replied')}
      </span>
    );
  if (state === 'failed')
    return (
      <span className={cn(wrap, 'font-semibold text-destructive')}>
        <CircleAlert aria-hidden className='size-[15px] shrink-0' />
        {word('failed')}
      </span>
    );
  if (state === 'sending')
    return (
      <span className={wrap}>
        <Loader2
          aria-hidden
          className='size-[15px] shrink-0 animate-spin text-muted-foreground'
        />
        {word('sending')}
      </span>
    );
  return (
    <span className={wrap}>
      <CircleCheck
        aria-hidden
        className='size-[15px] shrink-0 text-tone-green-foreground'
      />
      {word('sent', { day: at ? mailShortDay(at) : '' })}
    </span>
  );
}

/** A note's warehouse: the one on its head, else those its lines take from, read once for the page. */
function DeliveryWarehouses({
  record,
  ids,
  name,
}: {
  readonly record: DocumentRecord;
  readonly ids: readonly string[];
  readonly name: (id: string) => string;
}): ReactElement {
  const head = textOf(record.setWarehouse);
  const read = useListData<{ data: Record<string, readonly string[]> }>(
    buildListPath('stock/deliveries/listWarehouses', {
      ids: ids.slice(0, 100).join(','),
    }),
    { active: ids.length > 0, scopes: [`documents/${DELIVERY_KEY}`] },
  );
  const found = head ? [head] : (read.data?.data[record.id] ?? []);
  // A warehouse of a line is not among the names the list read for its own columns.
  const catalog = useCatalogRows('warehouse');
  const names = found.map((id) => name(id) || catalog.name(id)).filter(Boolean);
  return (
    <span title={names.join(', ')} className='break-words whitespace-normal'>
      {names[0]}
      {names.length > 1 ? ` +${names.length - 1}` : null}
    </span>
  );
}

/**
 * The columns of Phiếu giao hàng (mock phieu-giao-list-1440): number, customer, status, day, warehouse, order and, only for whoever
 * holds the "Giá" group, the amount before tax (`netTotal`; the server leaves the field out of the description otherwise).
 */
/** The money stands beside the customer: a column at the far end goes under the pinned one and loses its last digits. */
function moneyByCustomer(
  columns: ColumnDef<DocumentRecord>[],
): ColumnDef<DocumentRecord>[] {
  const money = columns.find(
    (column) => column.id === 'grandTotal' || column.id === 'netTotal',
  );
  if (!money) return columns;
  const rest = columns.filter((column) => column !== money);
  const at = rest.findIndex((column) => column.id === 'customer') + 1;
  return [...rest.slice(0, at), money, ...rest.slice(at)];
}

function deliveryColumns(
  context: DocumentListContext,
  label: (key: string) => string,
  recordHref: (record: DocumentRecord) => string,
  customerName: (
    context: DocumentListContext,
    record: DocumentRecord,
  ) => string,
  shown: (record: DocumentRecord) => ReactElement,
  t: (key: string, options?: Record<string, unknown>) => string,
): ColumnDef<DocumentRecord>[] {
  const priced = context.description?.fields.some(
    (field) => field.name === 'netTotal',
  );
  const language = document.documentElement.lang || 'vi-VN';
  const columns: ColumnDef<DocumentRecord>[] = [
    {
      id: 'number',
      accessorFn: (record) => record.number,
      header: label('number'),
      enableHiding: false,
      meta: { label: label('number'), fitWidth: 160, minWidth: 150 },
      cell: ({ row }) => (
        <RecordLink
          to={{ pathname: recordHref(row.original), search: context.search }}
          className='font-medium tabular-nums'
        >
          {textOf(row.original.number)}
        </RecordLink>
      ),
    },
    {
      id: 'customer',
      accessorFn: (record) => record.customer,
      header: label('customer'),
      // It gives way first: the numbers at the end of the row are never cut (bug #155).
      meta: {
        label: label('customer'),
        fitWidth: 260,
        minWidth: 150,
        wrap: true,
      },
      // The name wraps whole when the other columns leave it less than one line (rule 22).
      cell: ({ row }) => (
        <span className='break-words whitespace-normal'>
          {customerName(context, row.original)}
        </span>
      ),
    },
    {
      id: 'status',
      accessorFn: (record) => record.status,
      header: label('status'),
      meta: { label: label('status'), fitWidth: 190, minWidth: 160 },
      cell: ({ row }) => {
        const days =
          deliveryShown(row.original) === 'toBill'
            ? daysSince(textOf(row.original.postingDate), today())
            : 0;
        return days > 0 ? (
          <div className='grid gap-0.5'>
            {shown(row.original)}
            <span className='text-xs text-(--status-warning)'>
              {t('sales.screens.delivery.unbilled.short', { days })}
            </span>
          </div>
        ) : (
          shown(row.original)
        );
      },
    },
    {
      id: 'postingDate',
      accessorFn: (record) => record.postingDate,
      header: label('due'),
      meta: { label: label('due'), fitWidth: 110, minWidth: 100 },
      cell: ({ row }) => (
        <span className='tabular-nums'>
          {dayText(textOf(row.original.postingDate))}
        </span>
      ),
    },
    {
      id: 'setWarehouse',
      accessorFn: (record) => record.setWarehouse,
      header: label('warehouse'),
      meta: {
        label: label('warehouse'),
        fitWidth: 130,
        minWidth: 110,
        wrap: true,
      },
      cell: ({ row }) => (
        <DeliveryWarehouses
          record={row.original}
          ids={context.pageIds}
          name={(id) =>
            textOf(context.refs?.catalogs?.warehouse?.[id]?.name ?? '')
          }
        />
      ),
    },
    {
      id: 'salesOrderNumber',
      accessorFn: (record) => record.salesOrderNumber,
      header: label('order'),
      meta: { label: label('order'), fitWidth: 140, minWidth: 130 },
      cell: ({ row }) =>
        textOf(row.original.salesOrder) ? (
          <RecordLink
            to={{
              pathname: `${ORDER_PATH}/${encodeURIComponent(textOf(row.original.salesOrder))}`,
            }}
            className='whitespace-nowrap tabular-nums text-primary'
          >
            {textOf(row.original.salesOrderNumber)}
          </RecordLink>
        ) : (
          <span className='whitespace-nowrap text-muted-foreground'>
            {t('sales.screens.delivery.noOrder')}
          </span>
        ),
    },
  ];
  if (priced)
    columns.push({
      id: 'netTotal',
      accessorFn: (record) => record.netTotal,
      header: label('net'),
      meta: { label: label('net'), align: 'end', fitWidth: 160, minWidth: 140 },
      cell: ({ row }) => (
        <span className='tabular-nums'>
          {formatAmount(textOf(row.original.netTotal), language)}
        </span>
      ),
    });
  return moneyByCustomer(columns);
}

/** Báo giá and Đơn bán: one list each, the same layout (mockups/ban-hang/bao-gia.html, don-ban.html). */
function SellingListPage({ kind }: { readonly kind: Kind }): ReactElement {
  const { t, i18n } = useTranslation();
  const spec = SPEC[kind];
  const Icon = spec.icon;
  const search = usePageSearch();
  const create = useDocumentCan(spec.key, 'create').can;
  const noStock = useFeatureOff('stock');
  const [day] = useState(today);
  const base = useSalesDefaults().companyCurrency;
  const word = (key: string): string => t(`sales.screens.${kind}.${key}`);
  const recordHref = useCallback(
    (record: DocumentRecord) => `${spec.path}/${encodeURIComponent(record.id)}`,
    [spec.path],
  );
  const customerName = useCallback(
    (context: DocumentListContext, record: DocumentRecord): string =>
      textOf(
        context.refs?.catalogs?.customer?.[textOf(record.customer)]?.name ??
          record.customerName ??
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
  const shown = (record: DocumentRecord): ReactElement => (
    <SellingChip
      kind={kind}
      shown={
        kind === 'quotation'
          ? quotationShown(record)
          : kind === 'delivery'
            ? deliveryShown(record)
            : orderShown(record)
      }
    />
  );
  const dateKey =
    kind === 'quotation'
      ? 'validTill'
      : kind === 'delivery'
        ? 'postingDate'
        : 'deliveryDate';

  const columns = useCallback(
    (context: DocumentListContext): ColumnDef<DocumentRecord>[] => {
      const label = (key: string): string => word(`list.${key}`);
      const priced = context.description?.fields.some(
        (field) => field.name === 'grandTotal',
      );
      if (kind === 'delivery')
        return deliveryColumns(
          context,
          label,
          recordHref,
          customerName,
          (record) => shown(record),
          t,
        );
      return moneyByCustomer([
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
          id: 'customer',
          accessorFn: (record) => record.customer,
          header: label('customer'),
          meta: { label: label('customer'), fitWidth: 280, minWidth: 260 },
          cell: ({ row }) => (
            <span className='whitespace-nowrap'>
              {customerName(context, row.original)}
            </span>
          ),
        },
        {
          id: 'status',
          accessorFn: (record) => record.status,
          header: label('status'),
          meta: { label: label('status'), fitWidth: 200, minWidth: 190 },
          cell: ({ row }) => shown(row.original),
        },
        ...(kind === 'quotation'
          ? [
              {
                id: 'mailAt',
                accessorFn: (record: DocumentRecord) => record.mailAt,
                header: label('mail'),
                meta: { label: label('mail'), fitWidth: 160, minWidth: 140 },
                cell: ({ row }: { row: { original: DocumentRecord } }) => (
                  <QuotationMailState record={row.original} />
                ),
              } satisfies ColumnDef<DocumentRecord>,
            ]
          : []),
        {
          id: 'transactionDate',
          accessorFn: (record) => record.transactionDate,
          header: label('date'),
          meta: { label: label('date'), fitWidth: 110, minWidth: 100 },
          cell: ({ row }) => (
            <span className='tabular-nums'>
              {dayText(textOf(row.original.transactionDate))}
            </span>
          ),
        },
        {
          id: dateKey,
          accessorFn: (record) => record[dateKey],
          header: label('due'),
          meta: { label: label('due'), fitWidth: 130, minWidth: 110 },
          cell: ({ row }) => {
            const late = lateDays(kind, row.original, day);
            return (
              <span
                className={cn(
                  'flex flex-col leading-tight tabular-nums',
                  late > 0 && 'text-destructive',
                )}
              >
                <span>{dayText(textOf(row.original[dateKey]))}</span>
                {late > 0 ? (
                  <span className='text-12'>
                    {t('sales.screens.late', { count: late })}
                  </span>
                ) : null}
              </span>
            );
          },
        },
        ...(kind === 'quotation'
          ? [
              {
                id: 'progressOrdered',
                accessorFn: (record: DocumentRecord) => record.progressOrdered,
                header: label('ordered'),
                meta: { label: label('ordered'), fitWidth: 120, minWidth: 100 },
                cell: ({ row }: { row: { original: DocumentRecord } }) =>
                  textOf(row.original.status) === 'draft' ? null : (
                    <Percent
                      value={row.original.progressOrdered}
                      label={label('ordered')}
                    />
                  ),
              } satisfies ColumnDef<DocumentRecord>,
            ]
          : [
              ...(noStock
                ? []
                : [
                    {
                      id: 'progressDelivered',
                      accessorFn: (record: DocumentRecord) =>
                        record.progressDelivered,
                      header: label('delivered'),
                      meta: {
                        label: label('delivered'),
                        fitWidth: 120,
                        minWidth: 100,
                      },
                      cell: ({ row }: { row: { original: DocumentRecord } }) =>
                        textOf(row.original.status) === 'draft' ? null : row
                            .original.skipDeliveryNote === true ? (
                          <span className='text-muted-foreground'>
                            {t('shortForms.view.noDelivery')}
                          </span>
                        ) : (
                          <Percent
                            value={row.original.progressDelivered}
                            label={label('delivered')}
                            late={lateDays(kind, row.original, day) > 0}
                          />
                        ),
                    } satisfies ColumnDef<DocumentRecord>,
                  ]),
              {
                id: 'progressInvoiced',
                accessorFn: (record: DocumentRecord) => record.progressInvoiced,
                header: label('invoiced'),
                meta: {
                  label: label('invoiced'),
                  fitWidth: 120,
                  minWidth: 100,
                },
                cell: ({ row }: { row: { original: DocumentRecord } }) =>
                  textOf(row.original.status) === 'draft' ? null : (
                    <Percent
                      value={row.original.progressInvoiced}
                      label={label('invoiced')}
                    />
                  ),
              } satisfies ColumnDef<DocumentRecord>,
            ]),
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
      ]);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, recordHref, customerName, total, day, kind, noStock],
  );

  const renderCard = useCallback(
    (
      context: DocumentListContext,
    ): ReturnType<DocumentListView['renderCard']> =>
      function drawCard(row, card) {
        const record = row.original;
        const late = lateDays(kind, record, day);
        const unbilledDays =
          kind === 'delivery' && deliveryShown(record) === 'toBill'
            ? daysSince(textOf(record.postingDate), today())
            : 0;
        return (
          <div
            data-slot='selling-card'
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
              <span className='ml-auto'>{shown(record)}</span>
              <span className='relative z-10'>{card.actions}</span>
            </div>
            <div className='flex items-start justify-between gap-x-3 pr-2'>
              <span className='min-w-0 flex-1 break-words'>
                {customerName(context, record)}
              </span>
              {kind === 'delivery' ? (
                record.netTotal !== undefined ? (
                  <span className='shrink-0 font-medium whitespace-nowrap tabular-nums'>
                    {formatAmount(textOf(record.netTotal), i18n.language)}
                  </span>
                ) : null
              ) : record.grandTotal !== undefined ? (
                <span className='shrink-0 font-medium whitespace-nowrap tabular-nums'>
                  {total(record)}
                </span>
              ) : null}
            </div>
            <div
              className={cn(
                'flex flex-wrap justify-between gap-x-3 pr-2 text-13 text-muted-foreground',
                late > 0 && 'text-destructive',
              )}
            >
              <span>
                {t(`sales.screens.${kind}.list.dueOn`, {
                  date: dayText(textOf(record[dateKey])),
                })}
                {late > 0
                  ? `, ${t('sales.screens.late', { count: late })}`
                  : ''}
              </span>
              {kind === 'quotation' ? (
                <span className='ml-auto text-foreground'>
                  <QuotationMailState record={record} />
                </span>
              ) : null}
              {unbilledDays > 0 ? (
                <span className='text-(--status-warning)'>
                  {t('sales.screens.delivery.unbilled.short', {
                    days: unbilledDays,
                  })}
                </span>
              ) : null}
            </div>
          </div>
        );
      },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, recordHref, customerName, total, day, kind],
  );

  const running = { field: 'status', op: 'in' as const, value: RUNNING };
  // The numbers written after "Giao hôm nay" and "Chờ lập hoá đơn" (the first page's own total of the same filter, so a data scope holds).
  const useCount = (conditions: readonly unknown[]): number | undefined =>
    useListData<{ data: { total?: number } }>(
      `documents/${DELIVERY_KEY}/records?filter=${encodeURIComponent(JSON.stringify(conditions))}&limit=1`,
      {
        active: kind === 'delivery',
        scopes: [`documents/${DELIVERY_KEY}`],
        remember: true,
      },
    ).data?.data.total;
  const todayCount = useCount([{ field: 'postingDate', op: 'eq', value: day }]);
  const billCount = useCount([
    running,
    { field: 'progressInvoiced', op: 'lt', value: '100' },
    { field: 'isReturn', op: 'eq', value: false },
  ]);
  const tabs =
    kind === 'delivery'
      ? [
          { value: 'all', label: word('tabs.all') },
          {
            value: 'today',
            label: word('tabs.today'),
            count: todayCount,
            conditions: [
              { field: 'postingDate', op: 'eq' as const, value: day },
            ],
          },
          {
            value: 'toBill',
            label: word('tabs.toBill'),
            count: billCount,
            countTone: 'warning' as const,
            conditions: [
              running,
              { field: 'progressInvoiced', op: 'lt' as const, value: '100' },
              { field: 'isReturn', op: 'eq' as const, value: false },
            ],
          },
          {
            value: 'draft',
            label: word('tabs.draft'),
            conditions: [
              { field: 'status', op: 'eq' as const, value: 'draft' },
            ],
          },
        ]
      : kind === 'quotation'
        ? [
            { value: 'all', label: word('tabs.all') },
            {
              value: 'open',
              label: word('tabs.open'),
              conditions: [
                running,
                { field: 'isLost', op: 'eq' as const, value: false },
                { field: 'isExpired', op: 'eq' as const, value: false },
                { field: 'isSuperseded', op: 'eq' as const, value: false },
              ],
            },
            {
              value: 'expiring',
              label: word('tabs.expiring'),
              conditions: [
                running,
                { field: 'isLost', op: 'eq' as const, value: false },
                { field: 'isSuperseded', op: 'eq' as const, value: false },
                { field: 'validTill', op: 'gte' as const, value: day },
                {
                  field: 'validTill',
                  op: 'lte' as const,
                  value: new Date(
                    Date.parse(`${day}T00:00:00Z`) + 3 * 86_400_000,
                  )
                    .toISOString()
                    .slice(0, 10),
                },
              ],
            },
            {
              value: 'lost',
              label: word('tabs.lost'),
            },
            {
              value: 'draft',
              label: word('tabs.draft'),
              conditions: [
                { field: 'status', op: 'eq' as const, value: 'draft' },
              ],
            },
          ]
        : [
            { value: 'all', label: word('tabs.all') },
            ...(noStock
              ? []
              : [
                  {
                    value: 'toDeliver',
                    label: word('tabs.toDeliver'),
                    conditions: [
                      running,
                      {
                        field: 'progressDelivered',
                        op: 'lt' as const,
                        value: '100',
                      },
                      {
                        field: 'skipDeliveryNote',
                        op: 'eq' as const,
                        value: false,
                      },
                    ],
                  },
                ]),
            {
              value: 'toBill',
              label: word('tabs.toBill'),
              conditions: [
                running,
                { field: 'progressInvoiced', op: 'lt' as const, value: '100' },
              ],
            },
            {
              value: 'paused',
              label: word('tabs.paused'),
              conditions: [
                { field: 'status', op: 'eq' as const, value: 'paused' },
              ],
            },
            {
              value: 'draft',
              label: word('tabs.draft'),
              conditions: [
                { field: 'status', op: 'eq' as const, value: 'draft' },
              ],
            },
          ];

  const view: DocumentListView = {
    tableId: `documents.${spec.key}`,
    header: (
      <PageHeader
        title={word('title')}
        icon={Icon}
        tone='blue'
        primaryAction={
          create
            ? {
                label: word('new'),
                icon: Plus,
                render: <Link to={{ pathname: `${spec.path}/new`, search }} />,
              }
            : undefined
        }
      />
    ),
    searchPlaceholder: word('list.search'),
    defaultSorting:
      kind === 'delivery'
        ? // Confirmed notes first (status "approved" sorts before "cancelled" and "draft"), those still waiting for their invoice (0%)
          // before the partly and fully invoiced, the newest day first inside each: the ones of today then lead the ones waiting.
          [
            { id: 'status', desc: false },
            { id: 'progressInvoiced', desc: false },
            spec.sort,
          ]
        : [spec.sort],
    footnote:
      kind === 'delivery'
        ? ({ shown, total }) =>
            t('sales.screens.delivery.list.footnote', {
              shown,
              total: total ?? shown,
            })
        : undefined,
    quickTabs: { label: t('listToolbar.tabsLabel'), tabs },
    hideByDefault: 'cancelled',
    savedViews: true,
    common:
      kind === 'quotation'
        ? ['customer', 'transactionDate', 'validTill']
        : kind === 'delivery'
          ? ['customer', 'postingDate', 'setWarehouse', 'poNo']
          : ['customer', 'transactionDate', 'deliveryDate', 'poNo'],
    columns,
    // The state of the mail is picked from its states; "sending" passes in seconds and is not one of them.
    filterFields: (_description, fields) =>
      fields.map((field) =>
        field.name === 'mailState'
          ? {
              ...field,
              options: ['none', 'sent', 'replied', 'failed'].map((value) => ({
                value,
                label: t(`sales.docs.options.mailState.${value}`),
              })),
            }
          : field,
      ),
    // "Or lost, or past its last day" is the server's (`validity`); a tab's own conditions can only name fields of the filter.
    serverConditions: (conditions) => {
      const tab =
        kind === 'quotation' ? new URLSearchParams(search).get('tab') : null;
      const value =
        tab === 'open' ? 'current' : tab === 'lost' ? 'lapsed' : null;
      return value
        ? [...conditions, { field: 'validity', op: 'eq' as const, value }]
        : conditions;
    },
    renderCard,
    emptyState: () => (
      <EmptyState
        icon={Icon}
        tone='blue'
        title={word('empty.title')}
        description={word('empty.description')}
        action={
          create ? (
            <Link
              to={{ pathname: `${spec.path}/new`, search }}
              className='inline-flex min-h-11 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground'
            >
              <Plus className='size-4' aria-hidden />
              {word('new')}
            </Link>
          ) : undefined
        }
      />
    ),
    noResultsState: (context) => (
      <EmptyState
        variant='filtered'
        icon={Icon}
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
      type={spec.key}
      columns={
        kind === 'delivery'
          ? [
              'number',
              'customer',
              'customerName',
              'status',
              'postingDate',
              'setWarehouse',
              'salesOrder',
              'salesOrderNumber',
              'progressInvoiced',
              'isReturn',
              'netTotal',
            ]
          : [
              'number',
              'customer',
              'customerName',
              'status',
              'transactionDate',
              dateKey,
              ...(kind === 'quotation'
                ? [
                    'progressOrdered',
                    'isLost',
                    'isExpired',
                    'isSuperseded',
                    'mailState',
                    'mailAt',
                    'mailUnread',
                  ]
                : [
                    'progressDelivered',
                    'progressInvoiced',
                    'skipDeliveryNote',
                  ]),
              'grandTotal',
              'currency',
            ]
      }
      recordHref={recordHref}
      view={view}
    />
  );
}

export function QuotationListPage(): ReactElement {
  return <SellingListPage kind='quotation' />;
}

export function OrderListPage(): ReactElement {
  return <SellingListPage kind='order' />;
}

/**
 * Phiếu giao hàng. On a phone the tab "Giao hôm nay" is the van's page (mock phieu-giao-hom-nay-390) and a card's "Mở phiếu" opens "Hàng lên xe"
 * (`?load=<id>`, mock phieu-giao-giao-mo); both stand in the place of the table and need no route of their own, so no page permission. From
 * 768 up the list is the same table everywhere.
 */
export function DeliveryListPage(): ReactElement {
  const phone = useIsMobile();
  const [params, setParams] = usePageSearchParams();
  const loadId = params.get('load');
  if (phone && loadId)
    return (
      <DeliveryLoad
        id={loadId}
        onBack={() =>
          setParams((held) => {
            const next = new URLSearchParams(held);
            next.delete('load');
            return next;
          })
        }
      />
    );
  if (phone && params.get('tab') === 'today')
    return (
      <DeliveryToday
        day={today()}
        onOpen={(id) =>
          setParams((held) => {
            const next = new URLSearchParams(held);
            next.set('load', id);
            return next;
          })
        }
        onAll={() =>
          setParams((held) => {
            const next = new URLSearchParams(held);
            next.delete('tab');
            return next;
          })
        }
      />
    );
  return <SellingListPage kind='delivery' />;
}
