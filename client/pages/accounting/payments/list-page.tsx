import { useTranslation } from '@nocobase/i18n/client';
import { useMoneySide } from '../../../hooks/use-money-side.js';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import { useCallback, type ReactElement } from 'react';
import { cn } from 'cn';
import type { ComponentProps } from 'react';
import { Link } from 'react-router';

import {
  DocumentListPage,
  type DocumentListContext,
  type DocumentListView,
  type DocumentRecord,
} from '#components/document-list';
import { EmptyState } from '#components/empty-state';
import { PageHeader } from '#components/page-header';
import { RecordLink } from '#components/record-link';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { usePageSearch } from '#hooks/use-page-search';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { SALES_RECEIPTS, usePaymentsBase } from './base.js';
import { PAYMENT_ICON, PAYMENT_TYPE } from './kinds.js';

type QuickTab = NonNullable<DocumentListView['quickTabs']>['tabs'][number];
type BadgeStatus = ComponentProps<typeof StatusBadge>['status'];

/**
 * The payment entries (docs/design/accounting-ui.md 6): number, status, kind (Thu, Chi, Chuyển nội bộ), date, party, amount, what
 * is not yet allocated and the bank's reference. Quick tabs read the list by kind and by what is left to allocate; the "Đã huỷ" chip shows the cancelled ones.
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

/** The payment entries, listed with the shared document list; a row opens the entry's drawer over it. */
export function PaymentListPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const search = usePageSearch();
  const listPath = usePaymentsBase();
  // Under Bán hàng (Kế toán off) the page is the money from customers: its own words, no pay or transfer tabs.
  const receipts = listPath === SALES_RECEIPTS;
  const date = useDate();
  const createRight = useDocumentCan(PAYMENT_TYPE, 'create').can;
  const collects = useMoneySide('collect');
  const pays = useMoneySide('pay');
  const create = createRight && (collects || pays);
  const recordHref = useCallback(
    (record: DocumentRecord) => `${listPath}/${encodeURIComponent(record.id)}`,
    [listPath],
  );

  const columns = useCallback(
    (context: DocumentListContext): ColumnDef<DocumentRecord>[] => {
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
      return [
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
          ({ row }) => {
            const status = textOf(row.original.status);
            return status ? (
              <StatusBadge status={status as BadgeStatus} size='sm'>
                {t(`docs.statuses.${status}`, { defaultValue: status })}
              </StatusBadge>
            ) : null;
          },
          { fitWidth: 130, minWidth: 110 },
        ),
        head(
          'paymentType',
          t('accountingPayment.columns.kind'),
          ({ row }) => (
            <span className='whitespace-nowrap'>
              {t(
                `accountingPayment.kinds.${textOf(row.original.paymentType)}`,
                {
                  defaultValue: '',
                },
              )}
            </span>
          ),
          { fitWidth: 140, minWidth: 110 },
        ),
        head(
          'postingDate',
          t('accountingPayment.columns.postingDate'),
          ({ row }) => (
            <span className='tabular-nums'>
              {date(textOf(row.original.postingDate))}
            </span>
          ),
          { fitWidth: 120, minWidth: 108, autoHide: 4 },
        ),
        head(
          'partyName',
          t(
            receipts
              ? 'sales.payment.party'
              : 'accountingPayment.columns.party',
          ),
          ({ row }) => (
            // The name wraps whole (rule 22: a name in a table's name column is never cut, even with a tooltip).
            <span className='block max-w-72 min-w-0 break-words whitespace-normal [overflow-wrap:anywhere]'>
              {textOf(row.original.partyName)}
            </span>
          ),
          { fitWidth: 220, minWidth: 160, wrap: true },
        ),
        money('paidAmount', t('accountingPayment.columns.amount')),
        money('unallocatedAmount', t('accountingPayment.columns.unallocated')),
        head(
          'chequeNo',
          t('accountingPayment.columns.chequeNo'),
          ({ row }) => (
            <span className='truncate'>{textOf(row.original.chequeNo)}</span>
          ),
          { fitWidth: 150, minWidth: 110, autoHide: 3 },
        ),
      ];
    },
    [t, i18n.language, recordHref, date, receipts],
  );

  const renderCard = useCallback(
    (
      context: DocumentListContext,
    ): ReturnType<DocumentListView['renderCard']> =>
      function drawCard(row, card) {
        const record = row.original;
        const status = textOf(record.status);
        const kind = textOf(record.paymentType);
        const free = textOf(record.unallocatedAmount);
        return (
          <div
            data-slot='payment-card'
            className='relative flex flex-col gap-1.5 rounded-lg border border-border bg-card py-2 pr-1 pl-3 text-sm'
          >
            <div className='flex min-h-11 items-center gap-2'>
              {/* In the title row, so the box centres on the number (it hung above it in the corner slot). */}
              {card.select ? (
                <span className='relative z-10 flex'>{card.select}</span>
              ) : null}
              <RecordLink
                to={{ pathname: recordHref(record), search: context.search }}
                className='tabular-nums after:absolute after:inset-0 after:rounded-lg'
              >
                {textOf(record.number)}
              </RecordLink>
              {status ? (
                <StatusBadge status={status as BadgeStatus} size='sm'>
                  {t(`docs.statuses.${status}`, { defaultValue: status })}
                </StatusBadge>
              ) : null}
              <span className='relative z-10 ml-auto'>{card.actions}</span>
            </div>
            <span className='flex items-start justify-between gap-x-3 pr-2'>
              <span className='min-w-0 flex-1 break-words'>
                {textOf(record.partyName) || t(`accountingPayment.kinds.${kind}`)}
              </span>
              <span className='shrink-0 font-medium whitespace-nowrap tabular-nums'>
                {formatAmount(textOf(record.paidAmount), i18n.language)}
              </span>
            </span>
            <span className='flex flex-wrap items-baseline gap-x-3 gap-y-0.5 pr-2 text-muted-foreground'>
              <span>
                {t(`accountingPayment.kinds.${kind}`, { defaultValue: '' })}
              </span>
              <span className='tabular-nums'>
                {date(textOf(record.postingDate))}
              </span>
            </span>
            {free && Number(free) !== 0 && status === 'approved' ? (
              <span className='pr-2 text-[13px] text-muted-foreground'>
                {t('accountingPayment.unallocatedOn', {
                  amount: formatAmount(free, i18n.language),
                })}
              </span>
            ) : null}
          </div>
        );
      },
    [t, i18n.language, recordHref, date],
  );

  const quickTabs: QuickTab[] = [
    { value: 'all', label: t('accountingPayment.tabs.all') },
    ...(receipts
      ? []
      : [
          {
            value: 'receive',
            label: t('accountingPayment.kinds.receive'),
            conditions: [
              { field: 'paymentType', op: 'in' as const, value: ['receive'] },
            ],
          },
          {
            value: 'pay',
            label: t('accountingPayment.kinds.pay'),
            conditions: [
              { field: 'paymentType', op: 'in' as const, value: ['pay'] },
            ],
          },
          {
            value: 'internalTransfer',
            label: t('accountingPayment.kinds.internalTransfer'),
            conditions: [
              {
                field: 'paymentType',
                op: 'in' as const,
                value: ['internalTransfer'],
              },
            ],
          },
        ]),
    {
      value: 'unallocated',
      label: t('accountingPayment.tabs.unallocated'),
      title: t('accountingPayment.tabs.unallocatedTitle'),
      conditions: [
        { field: 'status', op: 'in' as const, value: ['approved'] },
        { field: 'unallocatedAmount', op: 'gt' as const, value: '0' },
      ],
    },
  ];

  const addTo = { pathname: `${listPath}/new`, search };
  const view: DocumentListView = {
    tableId: `accounting.${PAYMENT_TYPE}`,
    header: (
      <PageHeader
        title={t(
          receipts ? 'sales.payment.listTitle' : 'accountingPayment.title',
        )}
        compact
        icon={PAYMENT_ICON}
        tone='green'
        primaryAction={
          create
            ? {
                label: t(
                  receipts ? 'sales.payment.new' : 'accountingPayment.new',
                ),
                icon: Plus,
                render: <Link to={addTo} />,
              }
            : undefined
        }
      />
    ),
    searchPlaceholder: t(
      receipts
        ? 'sales.payment.searchPlaceholder'
        : 'accountingPayment.searchPlaceholder',
    ),
    defaultSorting: [{ id: 'postingDate', desc: true }],
    // Quick tabs: delete this declaration to turn them off (components.md, "client/components/list-toolbar/").
    quickTabs: {
      label: t('listToolbar.tabsLabel'),
      tabs: quickTabs,
    },
    hideByDefault: 'cancelled',
    savedViews: true,
    common: [
      'party',
      'postingDate',
      'paidAmount',
      'unallocatedAmount',
      'ownerId',
    ],
    suggestions: [
      {
        key: 'month',
        label: t('accountingPayment.suggest.thisMonth'),
        conditions: [
          { field: 'postingDate', op: 'period', value: 'thisMonth' },
        ],
      },
    ],
    columns,
    // A choice filters by the several values the chips name only when it has its choices: without them the "in" condition of
    // a chip is dropped and the list never changes (the same as the invoices' payment status).
    filterFields: (description, built) =>
      built.map((field) => {
        if (!['paymentType', 'status', 'partyType'].includes(field.name))
          return field;
        const choices =
          description.fields.find((item) => item.name === field.name)
            ?.options ?? [];
        return {
          ...field,
          options: choices.map((choice) => ({
            value: choice.value,
            label:
              field.name === 'paymentType'
                ? t(`accountingPayment.kinds.${choice.value}`, {
                    defaultValue: choice.value,
                  })
                : field.name === 'partyType'
                  ? t(`accountingReconciliation.partyTypes.${choice.value}`, {
                      defaultValue: choice.value,
                    })
                  : t(`docs.statuses.${choice.value}`, {
                      defaultValue: choice.value,
                    }),
          })),
        };
      }),
    // Bán hàng lists the money of customers only (what a supplier is paid is Mua hàng's page).
    serverConditions: (conditions) =>
      receipts
        ? [
            ...conditions,
            { field: 'paymentType', op: 'in', value: ['receive'] },
            { field: 'partyType', op: 'in', value: ['customer'] },
          ]
        : conditions,
    renderCard,
    emptyState: () => (
      <EmptyState
        icon={PAYMENT_ICON}
        tone='green'
        title={t(
          receipts
            ? 'sales.payment.emptyTitle'
            : 'accountingPayment.emptyTitle',
        )}
        description={
          create
            ? t(
                receipts
                  ? 'sales.payment.emptyText'
                  : 'accountingPayment.emptyText',
              )
            : t(
                receipts
                  ? 'sales.payment.noCreate'
                  : 'accountingPayment.noCreate',
              )
        }
        action={
          create ? (
            <Button
              render={<Link to={addTo} />}
              nativeButton={false}
              className='pointer-coarse:min-h-11'
            >
              <Plus aria-hidden />
              {t(receipts ? 'sales.payment.new' : 'accountingPayment.new')}
            </Button>
          ) : undefined
        }
      />
    ),
    noResultsState: (context) => (
      <EmptyState
        variant='filtered'
        icon={PAYMENT_ICON}
        tone='green'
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
    'paymentType',
    'postingDate',
    'party',
    'partyName',
    'paidAmount',
    'unallocatedAmount',
    'chequeNo',
    'createdAt',
    'updatedAt',
  ];

  return (
    <DocumentListPage
      type={PAYMENT_TYPE}
      columns={names}
      recordHref={recordHref}
      view={view}
    />
  );
}
