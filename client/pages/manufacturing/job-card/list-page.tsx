import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { ClipboardList } from 'lucide-react';
import { useCallback, type ReactElement, type ReactNode } from 'react';

import {
  DocumentListPage,
  type DocumentListContext,
  type DocumentListView,
  type DocumentRecord,
} from '#components/document-list';
import { EmptyState } from '#components/empty-state';
import { PageHeader } from '#components/page-header';
import { RecordLink } from '#components/record-link';

import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { JOB_CARD_KEY, JOB_CARD_PATH } from './model.js';
import { WorkChip } from './status.js';

const named = (
  context: DocumentListContext,
  catalog: string,
  id: unknown,
): string => textOf(context.refs?.catalogs?.[catalog]?.[textOf(id)]?.name);

/**
 * Phiếu công đoạn (mockups/san-xuat/cong-doan.html): the number opens the card's drawer; the card of a phone says the operation, the
 * order and the item, what is to make and what is made. Cards are made by the server when an order with operations is approved, so the
 * list has no add button.
 */
export function JobCardListPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const recordHref = useCallback(
    (record: DocumentRecord) =>
      `${JOB_CARD_PATH}/${encodeURIComponent(record.id)}`,
    [],
  );
  const label = useCallback(
    (key: string): string => t(`manufacturingScreens.jobCard.list.${key}`),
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
        column('operationId', 'operation', 200, 140, (record) =>
          named(context, 'operation', record.operationId),
        ),
        column('workstationId', 'workstation', 220, 140, (record) =>
          named(context, 'workstation', record.workstationId),
        ),
        column('itemName', 'item', 280, 180, (record) => (
          <span className='break-words whitespace-normal'>
            {textOf(record.itemName)}
          </span>
        )),
        column(
          'forQuantity',
          'forQuantity',
          110,
          90,
          (record) => (
            <span className='tabular-nums'>
              {formatAmount(textOf(record.forQuantity), language)}
            </span>
          ),
          true,
        ),
        column(
          'totalCompletedQty',
          'done',
          110,
          90,
          (record) => (
            <span className='tabular-nums'>
              {formatAmount(textOf(record.totalCompletedQty), language)}
            </span>
          ),
          true,
        ),
        column('workStatus', 'status', 150, 130, (record) => (
          <WorkChip status={textOf(record.workStatus)} />
        )),
      ];
    },
    [label, language, recordHref],
  );

  const renderCard = useCallback(
    (
      context: DocumentListContext,
    ): ReturnType<DocumentListView['renderCard']> =>
      function drawCard(row, card) {
        const record = row.original;
        const unit = named(context, 'uom', record.uomId);
        return (
          <div
            data-slot='job-card-card'
            className='relative flex flex-col gap-1.5 rounded-lg border border-border bg-card py-2 pr-1 pl-3 text-sm'
          >
            <div className='flex min-h-11 flex-wrap items-center gap-2'>
              {card.select ? (
                <span className='relative z-10 flex'>{card.select}</span>
              ) : null}
              <RecordLink
                to={{ pathname: recordHref(record), search: context.search }}
                className='font-semibold after:absolute after:inset-0 after:rounded-lg'
              >
                {named(context, 'operation', record.operationId) ||
                  textOf(record.number)}
              </RecordLink>
              <span className='ml-auto'>
                <WorkChip status={textOf(record.workStatus)} />
              </span>
              <span className='relative z-10'>{card.actions}</span>
            </div>
            <div className='pr-2 break-words text-muted-foreground'>
              {textOf(record.number)} {textOf(record.itemName)}
            </div>
            <div className='flex flex-wrap gap-x-5 gap-y-1 pr-2 tabular-nums'>
              <span>
                {label('need')}{' '}
                <strong className='text-base'>
                  {formatAmount(textOf(record.forQuantity), language)}
                </strong>{' '}
                <span className='text-muted-foreground'>{unit}</span>
              </span>
              <span>
                {label('done')}{' '}
                <strong className='text-base'>
                  {formatAmount(textOf(record.totalCompletedQty), language)}
                </strong>
              </span>
            </div>
          </div>
        );
      },
    [label, language, recordHref],
  );

  const view: DocumentListView = {
    tableId: `documents.${JOB_CARD_KEY}`,
    header: (
      <PageHeader
        title={t('manufacturingScreens.jobCard.title')}
        icon={ClipboardList}
        tone='orange'
      />
    ),
    searchPlaceholder: label('search'),
    // Work still to do stands above the finished cards: by name, descending, `completed` comes after every open state.
    defaultSorting: [{ id: 'workStatus', desc: true }],
    quickTabs: {
      label: t('listToolbar.tabsLabel'),
      tabs: [
        // The cards this person made, owns, has run or was assigned, first as in the mock. `mine` is one server condition
        // because a quick tab has no OR (ERPNext's "Assigned To me" and "Created by me" together).
        {
          value: 'mine',
          label: label('tabMine'),
          conditions: [{ field: 'mine', op: 'eq', value: '@me' }],
        },
        { value: 'all', label: t('manufacturingScreens.workOrder.tabs.all') },
        {
          value: 'running',
          label: label('tabRunning'),
          // A paused card was started: it is being worked, not waiting.
          conditions: [
            { field: 'workStatus', op: 'in', value: ['inProgress', 'onHold'] },
          ],
        },
        {
          value: 'open',
          label: label('tabOpen'),
          conditions: [{ field: 'workStatus', op: 'in', value: ['open'] }],
        },
        {
          value: 'done',
          label: label('tabDone'),
          conditions: [{ field: 'workStatus', op: 'in', value: ['completed'] }],
        },
      ],
    },
    hideByDefault: 'cancelled',
    savedViews: true,
    common: ['operationId', 'workstationId', 'workStatus'],
    columns,
    // The state of the work is picked from the same words and chips the list shows, never typed.
    filterFields: (_description, fields) =>
      fields.map((field) =>
        field.name === 'workStatus'
          ? {
              ...field,
              operators: ['in', 'notIn'],
              options: ['open', 'inProgress', 'onHold', 'completed'].map(
                (value) => ({
                  value,
                  label: t(`manufacturing.jobCard.options.workStatus.${value}`),
                }),
              ),
              renderOption: (option) => <WorkChip status={option.value} />,
            }
          : field,
      ),
    serverConditions: (conditions) => conditions,
    renderCard,
    emptyState: () => (
      <EmptyState
        icon={ClipboardList}
        tone='orange'
        title={t('manufacturingScreens.jobCard.title')}
        description={label('empty')}
      />
    ),
    noResultsState: (context) => (
      <EmptyState
        variant='filtered'
        icon={ClipboardList}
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
    <DocumentListPage
      type={JOB_CARD_KEY}
      columns={[
        'number',
        'operationId',
        'workstationId',
        'itemName',
        'forQuantity',
        'totalCompletedQty',
        'workStatus',
      ]}
      recordHref={recordHref}
      view={view}
    />
  );
}
