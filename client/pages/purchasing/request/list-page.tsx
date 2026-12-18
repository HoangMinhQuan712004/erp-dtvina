import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { ClipboardList, Plus, RefreshCw } from 'lucide-react';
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
import { useFeatureOff } from '#lib/features';
import { useListData } from '#hooks/use-list-data';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { textOf } from '../../catalogs/form-model.js';
import { numberOf, shownPercent } from '../model.js';
import { Progress } from '../shared.js';
import { REQUEST_KEY, REQUEST_PATH, RUNNING, stageOf } from './model.js';
import { RequestChip } from './status.js';

/** "Chưa đặt", a bar with its percent, or "Đủ"; a draft has nothing to say. */
function Ordered({ record }: { readonly record: DocumentRecord }): ReactNode {
  const { t } = useTranslation();
  const status = textOf(record.status);
  if (status === 'draft' || status === 'returned' || status === 'cancelled')
    return null;
  const value = numberOf(record.progressOrdered);
  if (value >= 100)
    return (
      <span className='font-medium text-tone-green-foreground'>
        {t('purchasingScreens.request.full')}
      </span>
    );
  if (value <= 0)
    return (
      <span className='text-muted-foreground'>
        {t(`purchasingScreens.request.none.${textOf(record.purpose)}`)}
      </span>
    );
  return (
    <span className='flex w-full items-center gap-2'>
      <Progress
        value={value}
        label={t('purchasingScreens.request.list.ordered')}
      />
      <span className='ml-auto shrink-0 text-12 tabular-nums'>
        {shownPercent(value)}%
      </span>
    </span>
  );
}

/** Yêu cầu vật tư (mockups/mua-hang/yeu-cau.html): what still has to be ordered stands first. */
export function RequestListPage(): ReactElement {
  const { t } = useTranslation();
  const search = usePageSearch();
  const noStock = useFeatureOff('stock');
  const create = useDocumentCan(REQUEST_KEY, 'create').can;
  const recordHref = useCallback(
    (record: DocumentRecord) =>
      `${REQUEST_PATH}/${encodeURIComponent(record.id)}`,
    [],
  );
  const requester = useCallback(
    (context: DocumentListContext, record: DocumentRecord): ReactNode =>
      record.autoReorder ? (
        <span className='inline-flex items-center gap-1.5'>
          <RefreshCw aria-hidden className='size-3.5 text-muted-foreground' />
          {t('purchasingScreens.request.auto')}
        </span>
      ) : (
        (context.refs?.users?.[textOf(record.createdById)] ?? '')
      ),
    [t],
  );

  const columns = useCallback(
    (context: DocumentListContext): ColumnDef<DocumentRecord>[] => {
      const label = (key: string): string =>
        t(`purchasingScreens.request.list.${key}`);
      const column = (
        id: string,
        key: string,
        fitWidth: number,
        minWidth: number,
        cell: (record: DocumentRecord) => ReactNode,
        wrap = false,
      ): ColumnDef<DocumentRecord> => ({
        id,
        accessorFn: (record) => record[id],
        header: label(key),
        meta: {
          label: label(key),
          fitWidth,
          minWidth,
          ...(wrap ? { wrap } : {}),
        },
        cell: ({ row }) => cell(row.original),
      });
      return [
        {
          ...column('number', 'number', 160, 150, (record) => (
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
          'itemSummary',
          'items',
          300,
          190,
          (record) => (
            <span className='break-words whitespace-normal'>
              {textOf(record.itemSummary)}
            </span>
          ),
          true,
        ),
        ...(noStock
          ? []
          : [
              column('purpose', 'purpose', 110, 100, (record) =>
                t(`purchasingDocs.options.purpose.${textOf(record.purpose)}`),
              ),
            ]),
        column('createdById', 'requester', 170, 130, (record) =>
          requester(context, record),
        ),
        column('scheduleDate', 'needed', 120, 100, (record) => (
          <span className='tabular-nums'>
            {dayText(textOf(record.scheduleDate))}
          </span>
        )),
        column('status', 'status', 170, 140, (record) => (
          <RequestChip
            stage={stageOf(record)}
            purpose={textOf(record.purpose)}
          />
        )),
        column('progressOrdered', 'ordered', 130, 110, (record) => (
          <Ordered record={record} />
        )),
      ];
    },
    [t, noStock, recordHref, requester],
  );

  const renderCard = useCallback(
    (
      context: DocumentListContext,
    ): ReturnType<DocumentListView['renderCard']> =>
      function drawCard(row, card) {
        const record = row.original;
        return (
          <div
            data-slot='purchase-request-card'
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
                <RequestChip
                  stage={stageOf(record)}
                  purpose={textOf(record.purpose)}
                />
              </span>
              <span className='relative z-10'>{card.actions}</span>
            </div>
            <div className='pr-2 break-words'>{textOf(record.itemSummary)}</div>
            <div className='flex flex-wrap justify-between gap-x-3 pr-2 text-13 text-muted-foreground'>
              <span>{requester(context, record)}</span>
              <span>
                {t('purchasingScreens.request.list.neededOn', {
                  date: dayText(textOf(record.scheduleDate)),
                })}
              </span>
            </div>
          </div>
        );
      },
    [t, recordHref, requester],
  );

  // How many wait to be ordered, written after the tab's label.
  const waiting = useListData<{ data: { counts: { toOrder: number } } }>(
    'purchasing/requests?pageSize=1',
    { scopes: [`documents/${REQUEST_KEY}`], remember: true },
  ).data?.data.counts.toOrder;
  const running = { field: 'status', op: 'in' as const, value: RUNNING };
  const view: DocumentListView = {
    tableId: `documents.${REQUEST_KEY}`,
    header: (
      <PageHeader
        title={t('purchasingScreens.request.title')}
        icon={ClipboardList}
        tone='orange'
        primaryAction={
          create
            ? {
                label: t('purchasingScreens.request.new'),
                icon: Plus,
                render: (
                  <Link to={{ pathname: `${REQUEST_PATH}/new`, search }} />
                ),
              }
            : undefined
        }
      />
    ),
    searchPlaceholder: t('purchasingScreens.request.list.search'),
    quickTabs: {
      label: t('listToolbar.tabsLabel'),
      tabs: [
        { value: 'all', label: t('purchasingScreens.request.tabs.all') },
        {
          value: 'toOrder',
          label: t('purchasingScreens.request.tabs.toOrder'),
          count: waiting,
          countTone: 'warning',
          conditions: [
            running,
            { field: 'purpose', op: 'eq', value: 'purchase' },
            { field: 'progressOrdered', op: 'lt', value: '100' },
          ],
        },
        {
          value: 'waiting',
          label: t('purchasingScreens.request.tabs.waiting'),
          conditions: [
            running,
            { field: 'progressOrdered', op: 'gt', value: '0' },
            { field: 'progressReceived', op: 'lt', value: '100' },
          ],
        },
        {
          value: 'draft',
          label: t('purchasingScreens.request.tabs.draft'),
          conditions: [{ field: 'status', op: 'eq', value: 'draft' }],
        },
      ],
    },
    hideByDefault: 'cancelled',
    savedViews: true,
    common: ['purpose', 'scheduleDate', 'transactionDate'].filter(
      (name) => !noStock || name !== 'purpose',
    ),
    columns,
    // One "Hoàn thành" for three purposes: the filter names what each of them finishes with.
    filterFields: (_description, fields) =>
      fields.map((field) =>
        field.name === 'status' && field.options
          ? {
              ...field,
              options: field.options.map((option) =>
                option.value === 'completed'
                  ? {
                      ...option,
                      label: t('purchasingScreens.request.list.completed'),
                    }
                  : option,
              ),
            }
          : field,
      ),
    serverConditions: (conditions) => conditions,
    renderCard,
    emptyState: () => (
      <EmptyState
        icon={ClipboardList}
        tone='orange'
        title={t('purchasingScreens.request.empty.title')}
        description={t('purchasingScreens.request.empty.description')}
        action={
          create ? (
            <Link
              to={{ pathname: `${REQUEST_PATH}/new`, search }}
              className='inline-flex min-h-11 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground'
            >
              <Plus className='size-4' aria-hidden />
              {t('purchasingScreens.request.new')}
            </Link>
          ) : undefined
        }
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
      type={REQUEST_KEY}
      columns={[
        'number',
        'itemSummary',
        'purpose',
        'createdById',
        'autoReorder',
        'status',
        'scheduleDate',
        'progressOrdered',
        'progressReceived',
      ]}
      recordHref={recordHref}
      view={view}
    />
  );
}
