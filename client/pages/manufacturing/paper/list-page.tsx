import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { PackageCheck, PackageMinus, Plus } from 'lucide-react';
import { useCallback, type ReactElement, type ReactNode } from 'react';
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
import { OrderItem, OrderLabels, OrderLink } from './order-labels.js';
import { PaperChip } from './status.js';
import {
  CONSUMPTION_KEY,
  ENTRY_KEY,
  kindOfRecord,
  PAPER_PATH,
  TRANSFER_KEY,
  type PaperType,
} from './model.js';
import { itemsLabel } from '../work-order/model.js';

/**
 * The list of one kind of paper (mockups/san-xuat/xuat.html, nhap-tp.html): the number opens the paper's drawer. An issue and a
 * receipt can be started here (the form picks the work order); a consumption is made from its order only.
 */
export function PaperListPage({
  type,
}: {
  readonly type: PaperType;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const path = PAPER_PATH[type];
  const isEntry = type === ENTRY_KEY;
  const isIssue = type === TRANSFER_KEY;
  const Icon = isEntry ? PackageCheck : PackageMinus;
  const search = usePageSearch();
  const mayCreate = useDocumentCan(type, 'create').can;
  const createKind = isEntry ? 'entry' : isIssue ? 'transfer' : undefined;
  const recordHref = useCallback(
    (record: DocumentRecord) => `${path}/${encodeURIComponent(record.id)}`,
    [path],
  );
  const label = useCallback(
    (key: string): string => t(`manufacturingScreens.paper.list.${key}`),
    [t],
  );

  const columns = useCallback(
    (context: DocumentListContext): ColumnDef<DocumentRecord>[] => {
      const column = (
        id: string,
        key: string,
        fitWidth: number,
        minWidth: number,
        cell: (record: DocumentRecord) => ReactNode,
        right = false,
      ): ColumnDef<DocumentRecord> => ({
        id,
        accessorFn: (record) => record[id],
        header: label(key),
        meta: {
          label: label(key),
          fitWidth,
          minWidth,
          ...(right ? { align: 'end' } : {}),
        },
        cell: ({ row }) => cell(row.original),
      });
      return [
        {
          ...column('number', 'number', 170, 160, (record) => (
            <RecordLink
              to={{ pathname: recordHref(record), search: context.search }}
              className='font-medium tabular-nums'
            >
              {textOf(record.number)}
            </RecordLink>
          )),
          enableHiding: false,
        },
        column('postingDate', 'date', 130, 110, (record) => (
          <span className='tabular-nums'>
            {dayText(textOf(record.postingDate))}
          </span>
        )),
        ...(isIssue
          ? [
              column('isReturn', 'kind', 150, 120, (record) =>
                t(`manufacturingScreens.paper.kind.${kindOfRecord(record)}`),
              ),
            ]
          : []),
        {
          ...column('workOrderId', 'workOrder', 160, 150, (record) => (
            <OrderLink id={textOf(record.workOrderId)} />
          )),
          enableSorting: false,
        },
        {
          ...column('itemName', 'made', 300, 180, (record) => (
            <span className='break-words whitespace-normal'>
              {itemsLabel(record.itemName, t) || (
                <OrderItem id={textOf(record.workOrderId)} />
              )}
            </span>
          )),
          ...(isEntry ? {} : { enableSorting: false }),
        },
        ...(isEntry
          ? [
              column(
                'fgQty',
                'qty',
                110,
                90,
                (record) => (
                  <span className='tabular-nums'>
                    {formatAmount(textOf(record.fgQty), language)}
                  </span>
                ),
                true,
              ),
            ]
          : []),
        column('status', 'status', 150, 130, (record) => (
          <PaperChip status={textOf(record.status) || 'draft'} />
        )),
      ];
    },
    [isEntry, isIssue, label, language, recordHref, t],
  );

  const renderCard = useCallback(
    (
      context: DocumentListContext,
    ): ReturnType<DocumentListView['renderCard']> =>
      function drawCard(row, card) {
        const record = row.original;
        return (
          <div
            data-slot='paper-card'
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
                <PaperChip status={textOf(record.status) || 'draft'} />
              </span>
              <span className='relative z-10'>{card.actions}</span>
            </div>
            <div className='flex flex-wrap items-center justify-between gap-x-3 pr-2 text-13'>
              <span className='relative z-10'>
                <OrderLink id={textOf(record.workOrderId)} />
              </span>
              <span className='break-words'>
                {itemsLabel(record.itemName, t) || (
                  <OrderItem id={textOf(record.workOrderId)} />
                )}
              </span>
            </div>
            <div className='flex justify-between gap-3 pr-2 text-13 text-muted-foreground'>
              <span className='tabular-nums'>
                {dayText(textOf(record.postingDate))}
              </span>
              <span className='break-words'>
                {isEntry
                  ? formatAmount(textOf(record.fgQty), language)
                  : isIssue
                    ? t(
                        `manufacturingScreens.paper.kind.${kindOfRecord(record)}`,
                      )
                    : ''}
              </span>
            </div>
          </div>
        );
      },
    [isEntry, isIssue, language, recordHref, t],
  );

  const view: DocumentListView = {
    tableId: `documents.${type}`,
    header: (
      <PageHeader
        title={t(`manufacturingScreens.paper.menu.${type}`)}
        icon={Icon}
        tone='orange'
        primaryAction={
          mayCreate && createKind
            ? {
                label: t(`manufacturingScreens.paper.new.${createKind}`),
                icon: Plus,
                render: <Link to={{ pathname: `${path}/new`, search }} />,
              }
            : undefined
        }
      />
    ),
    searchPlaceholder: label('search'),
    quickTabs: {
      label: t('listToolbar.tabsLabel'),
      tabs: [
        { value: 'all', label: t('manufacturingScreens.workOrder.tabs.all') },
        {
          value: 'draft',
          label: t('manufacturingScreens.workOrder.tabs.draft'),
          conditions: [
            {
              field: 'status',
              op: 'in',
              value: ['draft', 'review', 'returned'],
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
        icon={Icon}
        tone='orange'
        title={t(`manufacturingScreens.paper.menu.${type}`)}
        description={label(
          type === CONSUMPTION_KEY ? 'emptyConsumption' : 'empty',
        )}
      />
    ),
    noResultsState: (context) => (
      <EmptyState
        variant='filtered'
        icon={Icon}
        tone='orange'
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
    <OrderLabels>
      <DocumentListPage
        type={type}
        columns={[
          'number',
          'postingDate',
          'workOrderId',
          ...(isIssue ? ['isReturn', 'isAdditionalTransfer'] : []),
          ...(isEntry ? ['itemName', 'fgQty'] : []),
          'status',
        ]}
        recordHref={recordHref}
        view={view}
      />
    </OrderLabels>
  );
}
