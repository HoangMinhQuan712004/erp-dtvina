import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { Factory, Plus } from 'lucide-react';
import { useCallback, type ReactElement, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';

import {
  DocumentListPage,
  type DocumentListContext,
  type DocumentListView,
  type DocumentRecord,
} from '#components/document-list';
import type { DocumentStatus } from '#components/document-status';
import { EmptyState } from '#components/empty-state';
import { PageHeader } from '#components/page-header';
import { RecordLink } from '#components/record-link';
import { usePageSearch } from '#hooks/use-page-search';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { numberOf } from '../../purchasing/model.js';
import { WorkOrderMakeBox } from '../from-order/make-box.js';
import {
  dayText,
  hasStarted,
  isLate,
  startDay,
  todayKey,
  WORK_ORDER_KEY,
  WORK_ORDER_PATH,
  itemsLabel,
  itemsTitle,
} from './model.js';
import { ProgressBar } from './parts.js';
import { WorkOrderChip } from './status.js';

/** The stock unit's name of an order, from the refs the list brings. */
function uomName(context: DocumentListContext, record: DocumentRecord): string {
  return textOf(context.refs?.catalogs?.uom?.[textOf(record.uomId)]?.name);
}

/** Lệnh sản xuất (mockups/san-xuat/lenh-list.html): the number opens the record's drawer; what is late stands in red. */
export function WorkOrderListPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const search = usePageSearch();
  const create = useDocumentCan(WORK_ORDER_KEY, 'create').can;
  const language = i18n.language;
  const recordHref = useCallback(
    (record: DocumentRecord) =>
      `${WORK_ORDER_PATH}/${encodeURIComponent(record.id)}`,
    [],
  );
  const label = useCallback(
    (key: string): string => t(`manufacturingScreens.workOrder.list.${key}`),
    [t],
  );

  const columns = useCallback(
    (context: DocumentListContext): ColumnDef<DocumentRecord>[] => {
      const day = (value: unknown, late = false): ReactNode => {
        const shown = dayText(value, language);
        return shown ? (
          <span
            className={late ? 'text-destructive tabular-nums' : 'tabular-nums'}
          >
            {shown}
          </span>
        ) : null;
      };
      const column = (
        id: string,
        key: string,
        fitWidth: number,
        minWidth: number,
        cell: (record: DocumentRecord) => ReactNode,
        extra: { readonly wrap?: boolean; readonly right?: boolean } = {},
      ): ColumnDef<DocumentRecord> => ({
        id,
        accessorFn: (record) => record[id],
        header: label(key),
        meta: {
          label: label(key),
          fitWidth,
          minWidth,
          ...(extra.wrap ? { wrap: true } : {}),
          ...(extra.right ? { align: 'end' } : {}),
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
        column(
          'itemName',
          'item',
          320,
          200,
          (record) => (
            <span
              className='break-words whitespace-normal'
              title={itemsTitle(record.itemName)}
            >
              {itemsLabel(record.itemName, t)}
            </span>
          ),
          { wrap: true },
        ),
        column('status', 'status', 150, 130, (record) => (
          <WorkOrderChip
            status={
              textOf(record.shownStatus ?? record.status) as DocumentStatus
            }
          />
        )),
        column(
          'qty',
          'qty',
          110,
          90,
          (record) => (
            <span className='tabular-nums'>
              {formatAmount(textOf(record.qty), language)}
            </span>
          ),
          { right: true },
        ),
        column(
          'producedQty',
          'produced',
          150,
          120,
          (record) =>
            hasStarted(record) ? (
              // A spacer as tall as the bar sits above the figure, so the figure stays on the row's middle line (rule 30).
              <span className='flex w-full flex-col items-end gap-0.5'>
                <span aria-hidden className='h-1.5' />
                <span className='tabular-nums'>
                  {formatAmount(textOf(record.producedQty), language)}
                </span>
                <ProgressBar
                  value={numberOf(record.progressProduced)}
                  label={label('produced')}
                  className='min-w-20'
                />
              </span>
            ) : null,
          { right: true },
        ),
        column('uomId', 'uom', 120, 96, (record) => uomName(context, record)),
        column('expectedEndDate', 'expectedEnd', 130, 110, (record) =>
          day(record.expectedEndDate, isLate(record)),
        ),
        column('plannedStartDate', 'plannedStart', 130, 110, (record) =>
          day(startDay(record)),
        ),
      ];
    },
    [label, language, recordHref, t],
  );

  const renderCard = useCallback(
    (
      context: DocumentListContext,
    ): ReturnType<DocumentListView['renderCard']> =>
      function drawCard(row, card) {
        const record = row.original;
        const late = isLate(record);
        return (
          <div
            data-slot='work-order-card'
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
                <WorkOrderChip
                  status={
                    textOf(
                      record.shownStatus ?? record.status,
                    ) as DocumentStatus
                  }
                />
              </span>
              <span className='relative z-10'>{card.actions}</span>
            </div>
            <div
              className='pr-2 break-words'
              title={itemsTitle(record.itemName)}
            >
              {itemsLabel(record.itemName, t)}
            </div>
            {hasStarted(record) ? (
              <div className='flex flex-col gap-1 pr-2'>
                <div className='flex justify-between gap-3 text-13 text-muted-foreground'>
                  <span className='tabular-nums'>
                    {formatAmount(textOf(record.producedQty), language)} /{' '}
                    {formatAmount(textOf(record.qty), language)}{' '}
                    {uomName(context, record)}
                  </span>
                  {record.expectedEndDate ? (
                    <span className={late ? 'text-destructive' : undefined}>
                      {dayText(record.expectedEndDate, language)}
                    </span>
                  ) : null}
                </div>
                <ProgressBar
                  value={numberOf(record.progressProduced)}
                  label={label('produced')}
                />
              </div>
            ) : (
              <div className='pr-2 text-13 text-muted-foreground tabular-nums'>
                {formatAmount(textOf(record.qty), language)}{' '}
                {uomName(context, record)}
              </div>
            )}
          </div>
        );
      },
    [label, language, recordHref, t],
  );

  const openStatuses = ['approved', 'active', 'paused'];
  const view: DocumentListView = {
    tableId: `documents.${WORK_ORDER_KEY}`,
    header: (
      <PageHeader
        title={t('manufacturingScreens.workOrder.title')}
        icon={Factory}
        tone='orange'
        primaryAction={
          create
            ? {
                label: t('manufacturingScreens.workOrder.new'),
                icon: Plus,
                render: (
                  <Link to={{ pathname: `${WORK_ORDER_PATH}/new`, search }} />
                ),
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
          value: 'active',
          label: t('manufacturingScreens.workOrder.tabs.active'),
          // What the column says "Đang làm": the server counts an approved order with a card under way.
          conditions: [{ field: 'status', op: 'in', value: ['active'] }],
        },
        {
          value: 'late',
          label: t('manufacturingScreens.workOrder.tabs.late'),
          conditions: [
            { field: 'status', op: 'in', value: openStatuses },
            { field: 'expectedEndDate', op: 'lt', value: todayKey() },
          ],
        },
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
    common: ['itemId', 'bomId', 'plannedStartDate', 'expectedEndDate'],
    columns,
    // The order's states are offered in the words and colours of its chip ("Chưa bắt đầu" is an approved order).
    filterFields: (_description, fields) =>
      fields.map((field) =>
        field.name === 'status'
          ? {
              ...field,
              options: field.options?.map((option) => ({
                ...option,
                label: t(
                  `manufacturingScreens.workOrder.status.${option.value}`,
                ),
              })),
              renderOption: (option) => (
                <WorkOrderChip status={option.value as DocumentStatus} />
              ),
            }
          : field,
      ),
    serverConditions: (conditions) => conditions,
    renderCard,
    emptyState: () => (
      <EmptyState
        icon={Factory}
        tone='orange'
        title={t('manufacturingScreens.workOrder.empty.title')}
        description={t('manufacturingScreens.workOrder.empty.description')}
        action={
          create ? (
            <Link
              to={{ pathname: `${WORK_ORDER_PATH}/new`, search }}
              className='inline-flex min-h-11 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground'
            >
              <Plus className='size-4' aria-hidden />
              {t('manufacturingScreens.workOrder.new')}
            </Link>
          ) : undefined
        }
      />
    ),
    noResultsState: (context) => (
      <EmptyState
        variant='filtered'
        icon={Factory}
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

  // "Tạo lệnh" from a sales order's work: the box stands over the list (`create.tsx` sends it here).
  const [params, setParams] = useSearchParams();
  const makeFor = params.get('make');
  return (
    <>
    {makeFor ? (
      <WorkOrderMakeBox
        orderId={makeFor}
        onClose={() => {
          const next = new URLSearchParams(params);
          next.delete('make');
          setParams(next, { replace: true });
        }}
      />
    ) : null}
    <DocumentListPage
      type={WORK_ORDER_KEY}
      columns={[
        'number',
        'itemName',
        'status',
        'qty',
        'producedQty',
        'uomId',
        'expectedEndDate',
        'plannedStartDate',
        'progressProduced',
      ]}
      recordHref={recordHref}
      view={view}
    />
    </>
  );
}
