import { useTranslation } from '@nocobase/i18n/client';
import { invoiceWord } from '#components/accounting-document/invoice-words';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import { useCallback, type ReactElement } from 'react';
import { cn } from 'cn';
import { Link } from 'react-router';

import { InvoiceStatusBadge } from '#components/accounting-document/payment-status';
import {
  DocumentListPage,
  type DocumentListContext,
  type DocumentListView,
  type DocumentRecord,
} from '#components/document-list';
import { EmptyState } from '#components/empty-state';
import { PageHeader } from '#components/page-header';
import { RecordLink } from '#components/record-link';
import { Button } from '#components/ui/button';
import { usePageSearch } from '#hooks/use-page-search';
import { useFeatureOff } from '#lib/features';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { COMPANY_CURRENCY } from '../../../hooks/use-currencies.js';

/** B17: the amounts of a foreign currency invoice carry the code of its currency (" USD"); the company's currency is not named. */
const codeOf = (record: Record<string, unknown>): string => {
  const code = textOf(record.currency);
  return code && code !== COMPANY_CURRENCY ? ` ${code}` : '';
};
import { useCatalogLinks } from '../../catalogs/links.js';
import { catalogModule } from '../../catalogs/modules.js';
import { INVOICE_KINDS, type InvoiceKind } from './kinds.js';
import {
  DueNote,
  PurchaseCard,
  PurchaseStatus,
} from '../../purchasing/invoice/list-marks.js';
import { overdueBy } from '../../purchasing/invoice/overdue.js';
import { useInvoiceTabCounts } from '../../purchasing/invoice/tab-counts.js';
import { BuyingMonthPrint } from '../../purchasing/invoice/buying-month-print.js';

/**
 * The invoices of one kind (docs/design/accounting-ui.md 5, "Danh sách"): number, status with "Quá hạn", date, party, due
 * date, total and what is still owed; the purchase invoice adds the supplier's bill number and "Tạm giữ". Quick tabs read
 * the list by payment (Làm lại 3), the "Đã huỷ" chip shows the cancelled ones, which are hidden until then. The list has no
 * footer of totals (not approved by the project owner).
 */

function useDate(): (value: string) => string {
  const { i18n } = useTranslation();
  const format = new Intl.DateTimeFormat(i18n.language, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  return (value) => {
    const [y, m, d] = value.slice(0, 10).split('-').map(Number);
    return y ? format.format(new Date(y, m - 1, d)) : '';
  };
}

/** The invoices of a kind, listed with the shared document list; a row opens the invoice's drawer over it. */
export function InvoiceListPage({
  kind,
}: {
  readonly kind: InvoiceKind;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const booksOff = useFeatureOff('accounting');
  const purchase = kind.key === 'purchase';
  const buyingListsOff = useFeatureOff('buyingLists');
  const counts = useInvoiceTabCounts(purchase);
  const search = usePageSearch();
  const links = useCatalogLinks(kind.module);
  const date = useDate();
  const listPath = links.listPath(kind.type) ?? kind.path;
  const create = useDocumentCan(kind.type, 'create').can;
  const tone = catalogModule(kind.module).tone;
  const recordHref = useCallback(
    (record: DocumentRecord) => `${listPath}/${encodeURIComponent(record.id)}`,
    [listPath],
  );

  const columns = useCallback(
    (context: DocumentListContext): ColumnDef<DocumentRecord>[] => {
      const partyName = (record: DocumentRecord): string => {
        const id = textOf(record[kind.party]);
        return (
          context.refs?.catalogs?.[kind.partyCatalog]?.[id]?.name ??
          textOf(record[kind.partyName])
        );
      };
      const head = (
        id: string,
        label: string,
        cell: ColumnDef<DocumentRecord>['cell'],
        meta: Record<string, unknown> = {},
      ): ColumnDef<DocumentRecord> => ({
        id,
        accessorFn: (record) => record[id],
        header: label,
        meta: { label, ...meta },
        cell,
      });
      const money = (name: string, label: string, hidden = false) =>
        head(
          name,
          label,
          ({ row }) => {
            const value = textOf(row.original[name]);
            return value === '' ? null : (
              <span
                className={cn(
                  'tabular-nums',
                  Number(value) < 0 && 'text-destructive',
                )}
              >
                {formatAmount(value, i18n.language)}
                {codeOf(row.original)}
              </span>
            );
          },
          {
            align: 'end',
            fitWidth: 130,
            minWidth: 110,
            defaultHidden: hidden || undefined,
          },
        );
      const columns: ColumnDef<DocumentRecord>[] = [
        {
          ...head(
            'number',
            t('documents.columns.number'),
            ({ row }) => (
              <RecordLink
                to={{
                  pathname: recordHref(row.original),
                  search: context.search,
                }}
                className='tabular-nums whitespace-nowrap'
              >
                {textOf(row.original.number)}
              </RecordLink>
            ),
            { fitWidth: 150, minWidth: 140 },
          ),
          enableHiding: false,
        },
        head(
          'status',
          t('documents.columns.status'),
          ({ row }) =>
            kind.key === 'purchase' ? (
              <span className='flex items-center whitespace-nowrap'>
                <PurchaseStatus record={row.original} />
              </span>
            ) : (
              <span className='flex flex-wrap items-center gap-1.5'>
                <InvoiceStatusBadge record={row.original} size='sm' />
                {row.original.onHold === true ? (
                  <span
                    data-slot='hold-mark'
                    className='text-xs font-semibold whitespace-nowrap text-muted-foreground'
                  >
                    {t('accountingInvoice.holdMark')}
                  </span>
                ) : null}
              </span>
            ),
          {
            fitWidth: kind.key === 'purchase' ? 220 : 190,
            // The longest badge of a purchase, "Chờ hoá đơn điều chỉnh", needs this much: a column that may squeeze
            // keeps its floor, where a measured one took the width of the rows seen first.
            minWidth: kind.key === 'purchase' ? 196 : 150,
            wrap: kind.key === 'purchase',
          },
        ),
        head(
          'postingDate',
          t(
            booksOff
              ? 'accountingInvoice.columns.postingDatePlain'
              : 'accountingInvoice.columns.postingDate',
          ),
          ({ row }) => (
            <span className='tabular-nums'>
              {date(textOf(row.original.postingDate))}
            </span>
          ),
          { fitWidth: 120, minWidth: 108, autoHide: 4 },
        ),
        head(
          kind.party,
          t(`${kind.copy}.partyColumn`),
          ({ row }) => (
            // The name wraps whole (rule 22: a name in a table's name column is never cut, even with a tooltip).
            <span className='block max-w-md min-w-0'>
              <span className='block min-w-0 break-words whitespace-normal [overflow-wrap:anywhere]'>
                {partyName(row.original)}
              </span>
            </span>
          ),
          { fitWidth: 220, minWidth: 160, wrap: true },
        ),
        ...(kind.key === 'purchase'
          ? [
              head(
                'billNo',
                t('purchasingScreens.invoice.side.billNo'),
                ({ row }) => (
                  <span className='truncate'>
                    {textOf(row.original.billNo)}
                  </span>
                ),
                { fitWidth: 140, minWidth: 110, autoHide: 3 },
              ),
            ]
          : []),
        head(
          'dueDate',
          purchase
            ? t('purchasingScreens.invoice.side.dueDate')
            : kind.key === 'sales'
              ? t('sales.screens.invoice.head.dueDate')
              : t('accountingInvoice.columns.dueDate'),
          ({ row }) => (
            <span
              className={cn(
                'tabular-nums',
                purchase && overdueBy(row.original) > 0 && 'text-destructive',
              )}
            >
              {date(textOf(row.original.dueDate))}
              {kind.key === 'purchase' ? (
                <DueNote record={row.original} />
              ) : null}
            </span>
          ),
          { fitWidth: 140, minWidth: 116, autoHide: 2 },
        ),
        money(
          'grandTotal',
          purchase
            ? t('purchasingScreens.invoice.side.totalColumn')
            : kind.key === 'sales'
              ? t('sales.screens.invoice.columns.grandTotal')
              : t('accountingInvoice.columns.grandTotal'),
        ),
        money(
          'outstandingAmount',
          kind.key === 'sales'
            ? t('sales.screens.invoice.columns.outstandingAmount')
            : t('accountingInvoice.columns.outstandingAmount'),
        ),
      ];
      if (kind.key !== 'purchase') return columns;
      const byId = new Map(columns.map((column) => [column.id, column]));
      const owed = byId.get('outstandingAmount')!;
      byId.set('outstandingAmount', {
        ...owed,
        cell: ({ row }) => {
          const value = textOf(row.original.outstandingAmount);
          return value === '' || row.original.status === 'draft' ? null : (
            <span className='font-bold tabular-nums'>
              {formatAmount(value, i18n.language)}
              {codeOf(row.original)}
            </span>
          );
        },
      });
      byId.set(
        'billDate',
        head(
          'billDate',
          t('purchasingScreens.invoice.side.billDate'),
          ({ row }) => (
            <span className='tabular-nums'>
              {/* A short form asks one date: without the supplier's own it is the day of the invoice. */}
              {date(
                textOf(row.original.billDate) ||
                  textOf(row.original.postingDate),
              )}
            </span>
          ),
          { fitWidth: 130, minWidth: 116, autoHide: 4 },
        ),
      );
      return [
        'number',
        'billNo',
        kind.party,
        'status',
        'billDate',
        'dueDate',
        'grandTotal',
        'outstandingAmount',
      ].flatMap((id) => byId.get(id) ?? []);
    },
    [t, i18n.language, kind, recordHref, date, purchase, booksOff],
  );

  const renderCard = useCallback(
    (
      context: DocumentListContext,
    ): ReturnType<DocumentListView['renderCard']> =>
      function drawCard(row, card) {
        const record = row.original;
        const id = textOf(record[kind.party]);
        const name =
          context.refs?.catalogs?.[kind.partyCatalog]?.[id]?.name ??
          textOf(record[kind.partyName]);
        const owed = textOf(record.outstandingAmount);
        if (kind.key === 'purchase')
          return (
            <PurchaseCard
              record={record}
              name={name}
              select={card.select}
              actions={card.actions}
              to={{ pathname: recordHref(record), search: context.search }}
              amount={(value) =>
                `${formatAmount(value, i18n.language)}${codeOf(record)}`
              }
            />
          );
        return (
          <div
            data-slot='invoice-card'
            className='relative flex flex-col gap-1.5 rounded-lg border border-border bg-card py-2 pr-1 pl-3 text-sm'
          >
            <div className='flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1'>
              {/* In the title row, so the box centres on the number (it hung above it in the corner slot). */}
              {card.select ? (
                <span className='relative z-10 flex'>{card.select}</span>
              ) : null}
              <RecordLink
                to={{ pathname: recordHref(record), search: context.search }}
                className='whitespace-nowrap tabular-nums after:absolute after:inset-0 after:rounded-lg'
              >
                {textOf(record.number)}
              </RecordLink>
              <span className='ml-auto'>
                <InvoiceStatusBadge record={record} size='sm' />
              </span>
              <span className='relative z-10'>{card.actions}</span>
            </div>
            <span className='flex items-start justify-between gap-x-3 pr-2'>
              <span className='min-w-0 flex-1 break-words'>{name}</span>
              <span
                className={cn(
                  'shrink-0 font-medium whitespace-nowrap tabular-nums',
                  Number(textOf(record.grandTotal)) < 0 && 'text-destructive',
                )}
              >
                {formatAmount(textOf(record.grandTotal), i18n.language)}
                {codeOf(record)}
              </span>
            </span>
            <span className='pr-2 text-muted-foreground tabular-nums'>
              {date(textOf(record.postingDate))}
            </span>
            {owed && Number(owed) !== 0 && record.status === 'approved' ? (
              <span className='pr-2 text-[13px] text-muted-foreground'>
                {t('accountingInvoice.owedOn', {
                  amount: `${formatAmount(owed, i18n.language)}${codeOf(record)}`,
                  date: date(textOf(record.dueDate)),
                })}
              </span>
            ) : null}
          </div>
        );
      },
    [t, i18n.language, kind, recordHref, date],
  );

  const view: DocumentListView = {
    tableId: `accounting.${kind.type}`,
    header: (
      <PageHeader
        title={t(`${kind.copy}.title`)}
        compact
        icon={kind.icon}
        tone={tone}
        actions={purchase ? <BuyingMonthPrint /> : undefined}
        primaryAction={
          create
            ? {
                label: t(`${kind.copy}.new`),
                icon: Plus,
                render: <Link to={{ pathname: `${listPath}/new`, search }} />,
              }
            : undefined
        }
      />
    ),
    searchPlaceholder: t(`${kind.copy}.searchPlaceholder`),
    defaultSorting: [{ id: 'postingDate', desc: true }],
    // Quick tabs: delete this declaration to turn them off (components.md, "client/components/list-toolbar/").
    quickTabs: {
      label: t('listToolbar.tabsLabel'),
      tabs: purchase
        ? [
            { value: 'all', label: t('accountingInvoice.tabs.all') },
            {
              value: 'overdue',
              label: t('accountingInvoice.tabs.overdue'),
              count: counts.overdue,
              countTone: 'danger',
              conditions: [
                { field: 'paymentStatus', op: 'in', value: ['overdue'] },
              ],
            },
            {
              value: 'dueWeek',
              label: t('purchasingScreens.invoice.tabs.dueWeek'),
              count: counts.dueWeek,
              countTone: 'warning',
              conditions: [
                { field: 'dueDate', op: 'period', value: 'thisWeek' },
                {
                  field: 'paymentStatus',
                  op: 'in',
                  value: ['unpaid', 'partlyPaid'],
                },
              ],
            },
            {
              value: 'awaiting',
              label: t('purchasingScreens.invoice.tabs.awaiting'),
              count: counts.awaiting,
              conditions: [
                { field: 'awaitingAdjustment', op: 'eq', value: true },
              ],
            },
            {
              value: 'draft',
              label: t('accountingInvoice.tabs.draft'),
              conditions: [{ field: 'status', op: 'in', value: ['draft'] }],
            },
            // The buying lists (Bảng kê thu mua), only while that item is on.
            ...(buyingListsOff
              ? []
              : [
                  {
                    value: 'buyingList',
                    label: t('purchasingScreens.invoice.buyingList.tab'),
                    conditions: [
                      {
                        field: 'purchaseKind',
                        op: 'eq' as const,
                        value: 'buyingList',
                      },
                    ],
                  },
                ]),
          ]
        : [
            { value: 'all', label: t('accountingInvoice.tabs.all') },
            {
              value: 'draft',
              label: t('accountingInvoice.tabs.draft'),
              conditions: [{ field: 'status', op: 'in', value: ['draft'] }],
            },
            {
              value: 'unpaid',
              label: invoiceWord(t, kind.key === 'sales', 'tabs.unpaid'),
              title: invoiceWord(t, kind.key === 'sales', 'tabs.unpaidTitle'),
              conditions: [
                {
                  field: 'paymentStatus',
                  op: 'in',
                  value: ['unpaid', 'partlyPaid', 'overdue'],
                },
              ],
            },
            {
              value: 'overdue',
              label: t('accountingInvoice.tabs.overdue'),
              conditions: [
                { field: 'paymentStatus', op: 'in', value: ['overdue'] },
              ],
            },
            {
              value: 'paid',
              label: invoiceWord(t, kind.key === 'sales', 'tabs.paid'),
              conditions: [
                { field: 'paymentStatus', op: 'in', value: ['paid'] },
              ],
            },
          ],
    },
    hideByDefault: 'cancelled',
    savedViews: true,
    common: [
      kind.party,
      'postingDate',
      'dueDate',
      'grandTotal',
      'outstandingAmount',
      'ownerId',
    ],
    suggestions: purchase
      ? [
          {
            key: 'unpaid',
            label: t('accountingInvoice.tabs.unpaid'),
            conditions: [
              {
                field: 'paymentStatus',
                op: 'in',
                value: ['unpaid', 'partlyPaid', 'overdue'],
              },
            ],
          },
          {
            key: 'paid',
            label: t('accountingInvoice.tabs.paid'),
            conditions: [{ field: 'paymentStatus', op: 'in', value: ['paid'] }],
          },
          {
            key: 'onHold',
            label: t('accountingInvoice.tabs.onHold'),
            conditions: [{ field: 'onHold', op: 'eq', value: true }],
          },
        ]
      : [
          {
            key: 'month',
            label: t(
              booksOff
                ? 'accountingInvoice.suggest.thisMonthPlain'
                : 'accountingInvoice.suggest.thisMonth',
            ),
            conditions: [
              { field: 'postingDate', op: 'period', value: 'thisMonth' },
            ],
          },
          {
            key: 'owed',
            label: t('accountingInvoice.suggest.owedFrom'),
            conditions: [
              { field: 'outstandingAmount', op: 'gte', value: '10000000' },
            ],
          },
        ],
    columns,
    // A choice filters by the several values the chips and the filter panel name only when it has its choices:
    // without them the "in" condition of a chip is dropped and the list never changes.
    filterFields: (description, built) =>
      built.map((field) => {
        if (field.name !== 'paymentStatus') return field;
        const choices =
          description.fields.find((item) => item.name === 'paymentStatus')
            ?.options ?? [];
        return {
          ...field,
          options: choices.map((choice) => ({
            value: choice.value,
            label:
              choice.value === 'overdue'
                ? t('accountingInvoice.overdue')
                : invoiceWord(
                    t,
                    kind.key === 'sales',
                    `paymentStatus.${choice.value}`,
                  ),
          })),
        };
      }),
    serverConditions: (conditions) => conditions,
    renderCard,
    emptyState: () => (
      <EmptyState
        icon={kind.icon}
        tone={tone}
        title={t(`${kind.copy}.emptyTitle`)}
        description={
          create
            ? t(
                `${kind.copy}.${booksOff && kind.key === 'purchase' ? 'emptyTextNoBooks' : 'emptyText'}`,
              )
            : t('accountingInvoice.noCreate')
        }
        action={
          create ? (
            <Button
              render={<Link to={{ pathname: `${listPath}/new`, search }} />}
              nativeButton={false}
              className='pointer-coarse:min-h-11'
            >
              <Plus aria-hidden />
              {t(`${kind.copy}.new`)}
            </Button>
          ) : undefined
        }
      />
    ),
    noResultsState: (context) => (
      <EmptyState
        variant='filtered'
        icon={kind.icon}
        tone={tone}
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

  const names = [
    'number',
    'status',
    'paymentStatus',
    'postingDate',
    kind.party,
    kind.partyName,
    ...(kind.key === 'purchase'
      ? ['billNo', 'billDate', 'onHold', 'awaitingAdjustment', 'purchaseKind']
      : []),
    'dueDate',
    'grandTotal',
    'outstandingAmount',
    'isReturn',
    'isDebitNote',
    'createdAt',
    'updatedAt',
  ];

  return (
    <DocumentListPage
      key={kind.type}
      type={kind.type}
      columns={names}
      recordHref={recordHref}
      view={view}
    />
  );
}

export function SalesInvoiceListPage(): ReactElement {
  return <InvoiceListPage kind={INVOICE_KINDS.sales} />;
}

export function PurchaseInvoiceListPage(): ReactElement {
  return <InvoiceListPage kind={INVOICE_KINDS.purchase} />;
}
