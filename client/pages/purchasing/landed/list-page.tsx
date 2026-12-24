import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus, Split } from 'lucide-react';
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
import { LandedChip } from './status.js';
import { LANDED_KEY, LANDED_PATH } from './model.js';

/** Chi phí mua hàng (mockups/mua-hang/phan-bo-chi-phi.html): the vouchers that share a cost into the goods already received. */
export function LandedListPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const search = usePageSearch();
  const create = useDocumentCan(LANDED_KEY, 'create').can;
  const recordHref = useCallback(
    (record: DocumentRecord) =>
      `${LANDED_PATH}/${encodeURIComponent(record.id)}`,
    [],
  );
  const amount = useCallback(
    (record: DocumentRecord): string =>
      formatAmount(textOf(record.totalCharges), i18n.language),
    [i18n.language],
  );

  const columns = useCallback(
    (context: DocumentListContext): ColumnDef<DocumentRecord>[] => {
      const label = (key: string): string => t(`purchasingLanded.list.${key}`);
      return [
        {
          id: 'number',
          accessorFn: (record) => record.number,
          header: label('number'),
          enableHiding: false,
          meta: { label: label('number'), fitWidth: 170, minWidth: 150 },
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
          id: 'receiptNumbers',
          accessorFn: (record) => record.receiptNumbers,
          header: label('receipts'),
          meta: {
            label: label('receipts'),
            fitWidth: 260,
            minWidth: 160,
            wrap: true,
          },
          cell: ({ row }) => (
            <span className='break-words whitespace-normal tabular-nums'>
              {textOf(row.original.receiptNumbers)}
            </span>
          ),
        },
        {
          id: 'status',
          accessorFn: (record) => record.status,
          header: label('status'),
          meta: { label: label('status'), fitWidth: 150, minWidth: 130 },
          cell: ({ row }) => (
            <LandedChip status={textOf(row.original.status)} />
          ),
        },
        {
          id: 'postingDate',
          accessorFn: (record) => record.postingDate,
          header: label('date'),
          meta: { label: label('date'), fitWidth: 120, minWidth: 108 },
          cell: ({ row }) => (
            <span className='tabular-nums'>
              {dayText(textOf(row.original.postingDate))}
            </span>
          ),
        },
        {
          id: 'totalCharges',
          accessorFn: (record) => record.totalCharges,
          header: label('amount'),
          meta: {
            label: label('amount'),
            align: 'end' as const,
            fitWidth: 160,
            minWidth: 130,
          },
          cell: ({ row }) => (
            <span className='font-semibold tabular-nums'>
              {amount(row.original)}
            </span>
          ),
        },
      ];
    },
    [t, recordHref, amount],
  );

  const renderCard = useCallback(
    (
      context: DocumentListContext,
    ): ReturnType<DocumentListView['renderCard']> =>
      function drawCard(row, card) {
        const record = row.original;
        return (
          <div
            data-slot='landed-card'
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
              <LandedChip status={textOf(record.status)} />
              <span className='relative z-10 ml-auto'>{card.actions}</span>
            </div>
            <div className='flex items-start justify-between gap-x-3 pr-2'>
              <span className='min-w-0 flex-1 break-words tabular-nums'>
                {textOf(record.receiptNumbers)}
              </span>
              {context.description.fields.some((field) => field.name === 'totalCharges') ? (
                <span className='shrink-0 font-semibold whitespace-nowrap tabular-nums'>
                  {amount(record)}
                </span>
              ) : null}
            </div>
            <div className='pr-2 text-13 text-muted-foreground tabular-nums'>
              {dayText(textOf(record.postingDate))}
            </div>
          </div>
        );
      },
    [recordHref, amount],
  );

  const view: DocumentListView = {
    tableId: `documents.${LANDED_KEY}`,
    header: (
      <PageHeader
        title={t('purchasingLanded.title')}
        icon={Split}
        tone='amber'
        primaryAction={
          create
            ? {
                label: t('purchasingLanded.make'),
                icon: Plus,
                render: (
                  <Link to={{ pathname: `${LANDED_PATH}/new`, search }} />
                ),
              }
            : undefined
        }
      />
    ),
    searchPlaceholder: t('purchasingLanded.list.search'),
    defaultSorting: [{ id: 'postingDate', desc: true }],
    quickTabs: {
      label: t('listToolbar.tabsLabel'),
      tabs: [
        { value: 'all', label: t('purchasingLanded.tabs.all') },
        {
          value: 'draft',
          label: t('purchasingLanded.tabs.draft'),
          conditions: [{ field: 'status', op: 'eq', value: 'draft' }],
        },
        {
          value: 'confirmed',
          label: t('purchasingLanded.tabs.confirmed'),
          conditions: [
            {
              field: 'status',
              op: 'in',
              value: ['approved', 'active', 'completed'],
            },
          ],
        },
      ],
    },
    hideByDefault: 'cancelled',
    savedViews: true,
    common: ['postingDate'],
    columns,
    filterFields: (_description, fields) => [...fields],
    serverConditions: (conditions) => conditions,
    renderCard,
    emptyState: () => (
      <EmptyState
        icon={Split}
        tone='amber'
        title={t('purchasingLanded.empty.title')}
        description={t('purchasingLanded.empty.description')}
      />
    ),
    noResultsState: (context) => (
      <EmptyState
        variant='filtered'
        icon={Split}
        tone='amber'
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
      type={LANDED_KEY}
      columns={[
        'number',
        'status',
        'postingDate',
        'receiptNumbers',
        'totalCharges',
      ]}
      recordHref={recordHref}
      view={view}
    />
  );
}
