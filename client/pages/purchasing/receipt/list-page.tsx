import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { PackageCheck, Plus } from 'lucide-react';
import { useCallback, type ReactElement } from 'react';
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
import { usePageSearch } from '#hooks/use-page-search';
import { dayText } from '#lib/day-text';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { RECEIPT_KEY, RECEIPT_PATH } from '../config.js';
import { receiptShown } from '../model.js';
import { ShownChip } from '../shared.js';
import { usePurchaseDefaults } from '../shared-hooks.js';

/** Phiếu nhận hàng (mockups/mua-hang/phieu-nhan.html): what still waits for an invoice or for goods to go back. */
export function ReceiptListPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const search = usePageSearch();
  const create = useDocumentCan(RECEIPT_KEY, 'create').can;
  const base = usePurchaseDefaults().companyCurrency;
  const recordHref = useCallback(
    (record: DocumentRecord) =>
      `${RECEIPT_PATH}/${encodeURIComponent(record.id)}`,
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
  const amount = useCallback(
    (record: DocumentRecord): string => {
      const currency = textOf(record.currency);
      const text = formatAmount(textOf(record.netTotal), i18n.language);
      return currency && currency !== base ? `${text} ${currency}` : text;
    },
    [base, i18n.language],
  );

  const columns = useCallback(
    (context: DocumentListContext): ColumnDef<DocumentRecord>[] => {
      const label = (key: string): string =>
        t(`purchasingScreens.receipt.list.${key}`);
      const priced = context.description?.fields.some(
        (field) => field.name === 'netTotal',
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
          meta: { label: label('status'), fitWidth: 140, minWidth: 120 },
          cell: ({ row }) => <ShownChip shown={receiptShown(row.original)} />,
        },
        {
          id: 'postingDate',
          accessorFn: (record) => record.postingDate,
          header: label('received'),
          meta: { label: label('received'), fitWidth: 120, minWidth: 108 },
          cell: ({ row }) => (
            <span className='tabular-nums'>
              {dayText(textOf(row.original.postingDate))}
            </span>
          ),
        },
        {
          id: 'orderNumbers',
          accessorFn: (record) => record.orderNumbers,
          header: label('order'),
          meta: { label: label('order'), fitWidth: 160, minWidth: 140 },
          cell: ({ row }) => (
            <span className='tabular-nums'>
              {textOf(row.original.orderNumbers)}
            </span>
          ),
        },
        {
          id: 'returnPendingText',
          accessorFn: (record) => record.returnPendingText,
          header: label('returnPending'),
          enableSorting: false,
          meta: {
            label: label('returnPending'),
            fitWidth: 220,
            minWidth: 160,
            wrap: true,
          },
          cell: ({ row }) => (
            <span className='break-words whitespace-normal text-destructive'>
              {textOf(row.original.returnPendingText)}
            </span>
          ),
        },
        ...(priced
          ? [
              {
                id: 'netTotal',
                accessorFn: (record: DocumentRecord) => record.netTotal,
                header: label('amount'),
                meta: {
                  label: label('amount'),
                  align: 'end' as const,
                  fitWidth: 150,
                  minWidth: 130,
                },
                cell: ({ row }: { row: { original: DocumentRecord } }) => (
                  <span className='tabular-nums'>{amount(row.original)}</span>
                ),
              } satisfies ColumnDef<DocumentRecord>,
            ]
          : []),
      ];
    },
    [t, recordHref, supplierName, amount],
  );

  const renderCard = useCallback(
    (
      context: DocumentListContext,
    ): ReturnType<DocumentListView['renderCard']> =>
      function drawCard(row, card) {
        const record = row.original;
        return (
          <div
            data-slot='purchase-receipt-card'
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
                <ShownChip shown={receiptShown(record)} />
              </span>
              <span className='relative z-10'>{card.actions}</span>
            </div>
            <div className='flex items-start justify-between gap-x-3 pr-2'>
              <span className='min-w-0 flex-1 break-words'>
                {supplierName(context, record)}
              </span>
              {record.netTotal !== undefined ? (
                <span className='shrink-0 font-medium whitespace-nowrap tabular-nums'>
                  {amount(record)}
                </span>
              ) : null}
            </div>
            <div className='flex flex-wrap justify-between gap-x-3 pr-2 text-13 text-muted-foreground'>
              <span className='tabular-nums'>
                {dayText(textOf(record.postingDate))}
              </span>
              <span className='tabular-nums'>
                {textOf(record.orderNumbers)}
              </span>
            </div>
            {textOf(record.returnPendingText) ? (
              <span className='pr-2 text-13 break-words text-destructive'>
                {t('purchasingScreens.receipt.list.returnCard', {
                  text: textOf(record.returnPendingText),
                })}
              </span>
            ) : null}
          </div>
        );
      },
    [t, recordHref, supplierName, amount],
  );

  const view: DocumentListView = {
    tableId: `documents.${RECEIPT_KEY}`,
    header: (
      <PageHeader
        title={t('purchasingScreens.receipt.title')}
        icon={PackageCheck}
        tone='teal'
        primaryAction={
          create
            ? {
                label: t('purchasingScreens.receipt.new'),
                icon: Plus,
                render: (
                  <Link to={{ pathname: `${RECEIPT_PATH}/new`, search }} />
                ),
              }
            : undefined
        }
      />
    ),
    searchPlaceholder: t('purchasingScreens.receipt.list.search'),
    defaultSorting: [{ id: 'postingDate', desc: true }],
    quickTabs: {
      label: t('listToolbar.tabsLabel'),
      tabs: [
        { value: 'all', label: t('purchasingScreens.receipt.tabs.all') },
        {
          value: 'waitingBill',
          label: t('purchasingScreens.receipt.tabs.waitingBill'),
          conditions: [
            { field: 'status', op: 'in', value: ['approved', 'active'] },
          ],
        },
        {
          value: 'returning',
          label: t('purchasingScreens.receipt.tabs.returning'),
          conditions: [{ field: 'returnPending', op: 'eq', value: true }],
        },
        {
          value: 'draft',
          label: t('purchasingScreens.receipt.tabs.draft'),
          conditions: [{ field: 'status', op: 'eq', value: 'draft' }],
        },
      ],
    },
    hideByDefault: 'cancelled',
    savedViews: true,
    common: ['supplier', 'postingDate', 'setWarehouse'],
    columns,
    filterFields: (_description, fields) => [...fields],
    serverConditions: (conditions) => conditions,
    renderCard,
    emptyState: () => (
      <EmptyState
        icon={PackageCheck}
        tone='teal'
        title={t('purchasingScreens.receipt.empty.title')}
        description={t('purchasingScreens.receipt.empty.description')}
      />
    ),
    noResultsState: (context) => (
      <EmptyState
        variant='filtered'
        icon={PackageCheck}
        tone='teal'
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
      type={RECEIPT_KEY}
      columns={[
        'number',
        'supplier',
        'supplierName',
        'status',
        'postingDate',
        'orderNumbers',
        'returnPending',
        'returnPendingText',
        'progressInvoiced',
        'netTotal',
        'currency',
      ]}
      recordHref={recordHref}
      view={view}
    />
  );
}
