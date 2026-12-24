import { cn } from 'cn';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { ArrowLeftRight, ArrowRight, ClipboardCheck, Plus } from 'lucide-react';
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
import { Skeleton } from '#components/ui/skeleton';
import { StatusBadge } from '#components/status-badge';
import { useListData } from '#hooks/use-list-data';
import { useFeatureOff } from '#lib/features';
import { Button } from '#components/ui/button';
import { dayText } from '#lib/day-text';
import { usePageSearch } from '#hooks/use-page-search';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { catalogModule } from '../../catalogs/modules.js';
import {
  COUNT_PATH,
  ENTRY_KEY,
  ENTRY_PATH,
  type EntryPurpose,
  type TransitStatus,
} from '../voucher-config.js';
import { useCatalogRows } from '../catalog-rows.js';
import { TransitChip } from './chips.js';
import { daysSince } from './model.js';
import { useEntryListFigures } from './figures.js';
import { PURPOSE_ICON } from './purpose.js';

const tone = catalogModule('stock').tone;

/** What a row's warehouses say: where the goods leave, where they go, "from → to" for a transfer. A warehouse only on the lines still shows. */
function Warehouses({
  record,
  name,
  loading,
  ids,
}: {
  readonly record: DocumentRecord;
  readonly name: (id: unknown) => string;
  readonly loading: boolean;
  readonly ids: readonly string[];
}): ReactElement {
  const figures = useEntryListFigures(ids)[record.id];
  const names = (
    header: unknown,
    lines: readonly string[] | undefined,
  ): string[] => {
    const found = [header, ...(lines ?? [])]
      .map((id) => name(id))
      .filter(Boolean);
    return [...new Set(found)];
  };
  const from = names(record.fromWarehouse, figures?.fromWarehouses);
  const to = names(record.toWarehouse, figures?.toWarehouses);
  // One name and how many more: a row of many warehouses must not stand three lines high.
  const join = (list: readonly string[]): string =>
    list.length > 1 ? `${list[0]} +${list.length - 1}` : (list[0] ?? '');
  if (from.length && to.length)
    return (
      <span
        title={`${from.join(', ')} → ${to.join(', ')}`}
        className='flex flex-wrap items-center gap-x-1.5 gap-y-0.5 whitespace-normal'
      >
        <span>{join(from)}</span>
        <ArrowRight
          className='size-3.5 shrink-0 text-muted-foreground'
          aria-hidden
        />
        <span>{join(to)}</span>
      </span>
    );
  if (loading) return <Skeleton className='h-4 w-32' />;
  const one = from.length ? from : to;
  return (
    <span title={one.join(', ')} className='whitespace-normal'>
      {join(one)}
    </span>
  );
}

/** The status cell: the document's chip, the transfer's own chip under it and the hint the data gives ("Đi đường 7 ngày"). */
function StateCell({
  record,
  ids,
  end = false,
  submitLabel,
}: {
  readonly record: DocumentRecord;
  readonly ids: readonly string[];
  /** What the type's own description calls sending on. */
  readonly submitLabel?: 'submit' | 'confirm';
  /** At the right of a phone card's first line. */
  readonly end?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const short = useEntryListFigures(ids)[record.id]?.shortLines ?? 0;
  const status = textOf(record.status);
  const transit = textOf(record.transitStatus) as TransitStatus | '';
  const onTheRoad =
    status === 'approved' &&
    (transit === 'inTransit' || transit === 'partlyReceived');
  // A paper nobody approves was confirmed, not approved: the record says which (every row asks the same read).
  const shortEdition = useFeatureOff('fullEntry');
  const asked = shortEdition && status === 'approved' && ids.length > 0;
  const process = useListData<{ data: { submitLabel?: string } }>(
    `documents/stockEntry/records/${encodeURIComponent(ids[0] ?? '')}/process`,
    { active: asked },
  );
  const confirmed =
    status === 'approved' &&
    (process.data?.data.submitLabel ?? submitLabel) === 'confirm';
  // Until it is known which word the paper takes, no word is drawn: the wrong one would flash in the wrong colour.
  const unknown = asked && !confirmed && !process.data && !process.error;
  const word = confirmed
    ? t('stockShort.view.confirmed')
    : t(`docs.statuses.${status}`, { defaultValue: status });
  return (
    <span
      className={cn(
        'flex min-w-0 flex-col gap-1 whitespace-normal',
        end ? 'items-end py-1' : 'items-start',
      )}
    >
      {unknown ? (
        <Skeleton className='h-5 w-24 rounded-full' />
      ) : (
        <StatusBadge
          size='sm'
          // "Đã xác nhận" is green, not the colour of an approval.
          {...(confirmed
            ? { tone: 'success' as const }
            : status === 'draft' ||
                status === 'approved' ||
                status === 'cancelled'
              ? { status }
              : {})}
        >
          {word}
        </StatusBadge>
      )}
      {status === 'approved' && transit ? (
        <TransitChip size='sm' status={transit} />
      ) : null}
      {onTheRoad ? (
        <span className='text-12 text-muted-foreground'>
          {daysSince(record.postingDate) > 0
            ? t('stockScreens.entry.list.onTheRoad', {
                count: daysSince(record.postingDate),
              })
            : t('stockScreens.entry.list.onTheRoadToday')}
        </span>
      ) : null}
      {status === 'draft' && short > 0 ? (
        <span className='text-12 font-normal text-muted-foreground'>
          {t('stockScreens.entry.list.shortLines', { count: short })}
        </span>
      ) : null}
    </span>
  );
}

/** The list of the stock entries (docs/design/kho-ui.md, mục 1): quick tabs by purpose, the status with its hint, "từ → đến". */
export function EntryListPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const search = usePageSearch();
  const create = useDocumentCan(ENTRY_KEY, 'create').can;
  const { name: warehouseName, loading: warehousesLoading } =
    useCatalogRows('warehouse');
  const types = useCatalogRows('stockEntryType');
  const recordHref = useCallback(
    (record: DocumentRecord) =>
      `${ENTRY_PATH}/${encodeURIComponent(record.id)}`,
    [],
  );

  const columns = useCallback(
    (context: DocumentListContext): ColumnDef<DocumentRecord>[] => {
      const label = (key: string): string =>
        t(`stockScreens.entry.list.${key}`);
      return [
        {
          id: 'number',
          accessorFn: (record) => record.number,
          header: label('number'),
          enableHiding: false,
          meta: {
            label: label('number'),
            fitWidth: 200,
            minWidth: 170,
            wrap: true,
          },
          cell: ({ row }) => (
            <span className='flex min-w-0 flex-col gap-0.5 whitespace-normal'>
              <RecordLink
                to={{
                  pathname: recordHref(row.original),
                  search: context.search,
                }}
                className='font-medium tabular-nums'
              >
                {textOf(row.original.number)}
              </RecordLink>
              {textOf(row.original.remarks) ? (
                <span className='line-clamp-2 text-12 font-normal break-words text-muted-foreground/80'>
                  {textOf(row.original.remarks)}
                </span>
              ) : null}
            </span>
          ),
        },
        {
          id: 'status',
          accessorFn: (record) => record.status,
          header: label('status'),
          meta: {
            label: label('status'),
            fitWidth: 150,
            minWidth: 130,
            wrap: true,
          },
          cell: ({ row }) => (
            <StateCell
              record={row.original}
              ids={context.pageIds}
              submitLabel={context.description.submitLabel}
            />
          ),
        },
        {
          id: 'postingDate',
          accessorFn: (record) => record.postingDate,
          header: label('postingDate'),
          meta: { label: label('postingDate'), fitWidth: 120, minWidth: 108 },
          cell: ({ row }) => (
            <span className='tabular-nums'>
              {dayText(textOf(row.original.postingDate))}
            </span>
          ),
        },
        {
          id: 'stockEntryType',
          accessorFn: (record) => record.stockEntryType,
          header: label('type'),
          meta: {
            label: label('type'),
            fitWidth: 170,
            minWidth: 130,
            wrap: true,
          },
          cell: ({ row }) => {
            const purpose = textOf(row.original.purpose) as EntryPurpose;
            const Icon = PURPOSE_ICON[purpose] ?? ArrowLeftRight;
            return (
              <span className='flex items-center gap-1.5 whitespace-normal'>
                <Icon
                  className='size-3.5 shrink-0 text-muted-foreground'
                  aria-hidden
                />
                <span>{types.name(row.original.stockEntryType)}</span>
              </span>
            );
          },
        },
        {
          id: 'fromWarehouse',
          accessorFn: (record) => record.fromWarehouse,
          header: label('warehouse'),
          meta: {
            label: label('warehouse'),
            fitWidth: 300,
            minWidth: 170,
            wrap: true,
          },
          cell: ({ row }) => (
            <Warehouses
              record={row.original}
              name={warehouseName}
              loading={warehousesLoading}
              ids={context.pageIds}
            />
          ),
        },
        {
          id: 'totalAmount',
          accessorFn: (record) => record.totalAmount,
          header: label('amount'),
          meta: {
            label: label('amount'),
            align: 'end',
            fitWidth: 130,
            minWidth: 110,
          },
          cell: ({ row }) => (
            <span className='tabular-nums'>
              {formatAmount(textOf(row.original.totalAmount), i18n.language)}
            </span>
          ),
        },
      ];
    },
    [t, i18n.language, recordHref, warehouseName, warehousesLoading, types],
  );

  const renderCard = useCallback(
    (
      context: DocumentListContext,
    ): ReturnType<DocumentListView['renderCard']> =>
      function drawCard(row, card) {
        const record = row.original;
        return (
          <div
            data-slot='stock-entry-card'
            className='relative flex flex-col gap-1.5 rounded-lg border border-border bg-card py-2 pr-1 pl-3 text-sm'
          >
            <div className='flex min-h-11 items-center gap-2'>
              {card.select ? (
                <span className='relative z-10 flex'>{card.select}</span>
              ) : null}
              <RecordLink
                to={{ pathname: recordHref(record), search: context.search }}
                className='font-medium tabular-nums after:absolute after:inset-0 after:rounded-lg'
              >
                {textOf(record.number)}
              </RecordLink>
              <span className='ml-auto flex min-w-0 justify-end text-right'>
                <StateCell
                  record={record}
                  ids={context.pageIds}
                  submitLabel={context.description.submitLabel}
                  end
                />
              </span>
              <span className='relative z-10'>{card.actions}</span>
            </div>
            {textOf(record.remarks) ? (
              <span className='pr-2 break-words text-muted-foreground'>
                {textOf(record.remarks)}
              </span>
            ) : null}
            <span className='flex flex-wrap items-center gap-x-3 gap-y-1 pr-2'>
              <span className='tabular-nums'>
                {dayText(textOf(record.postingDate))}
              </span>
              <Warehouses
                record={record}
                name={warehouseName}
                loading={warehousesLoading}
                ids={context.pageIds}
              />
              {context.description.fields.some(
                (field) => field.name === 'totalAmount',
              ) ? (
                <span className='ml-auto tabular-nums'>
                  {formatAmount(textOf(record.totalAmount), i18n.language)}
                </span>
              ) : null}
            </span>
          </div>
        );
      },
    [i18n.language, recordHref, warehouseName, warehousesLoading],
  );

  const quick = (value: string, purpose?: EntryPurpose) => ({
    value,
    label: t(`stockScreens.entry.tabs.${value}`),
    ...(purpose
      ? {
          conditions: [{ field: 'purpose', op: 'eq' as const, value: purpose }],
        }
      : {}),
  });

  const empty = (): ReactNode => (
    <EmptyState
      icon={ArrowLeftRight}
      tone={tone}
      title={t('stockScreens.entry.empty.title')}
      description={t('stockScreens.entry.empty.description')}
      action={
        create ? (
          <div className='flex flex-wrap justify-center gap-2'>
            <Button
              variant='outline'
              nativeButton={false}
              className='pointer-coarse:min-h-11'
              render={
                <Link
                  to={{
                    pathname: `${COUNT_PATH}/new`,
                    search: '?purpose=openingStock',
                  }}
                />
              }
            >
              <ClipboardCheck aria-hidden />
              {t('stockScreens.entry.empty.opening')}
            </Button>
            <Button
              nativeButton={false}
              className='pointer-coarse:min-h-11'
              render={<Link to={{ pathname: `${ENTRY_PATH}/new`, search }} />}
            >
              <Plus aria-hidden />
              {t('stockScreens.entry.empty.receipt')}
            </Button>
          </div>
        ) : undefined
      }
    />
  );

  const view: DocumentListView = {
    tableId: `documents.${ENTRY_KEY}`,
    header: (
      <PageHeader
        title={t('stockScreens.entry.title')}
        icon={ArrowLeftRight}
        tone={tone}
        primaryAction={
          create
            ? {
                label: t('stockScreens.entry.new'),
                icon: Plus,
                render: <Link to={{ pathname: `${ENTRY_PATH}/new`, search }} />,
              }
            : undefined
        }
      />
    ),
    searchPlaceholder: t('stockScreens.entry.list.search'),
    defaultSorting: [{ id: 'postingDate', desc: true }],
    quickTabs: {
      label: t('listToolbar.tabsLabel'),
      tabs: [
        quick('all'),
        quick('receipt', 'materialReceipt'),
        quick('issue', 'materialIssue'),
        quick('transfer', 'materialTransfer'),
      ],
    },
    hideByDefault: 'cancelled',
    savedViews: true,
    common: [
      'postingDate',
      'stockEntryType',
      'fromWarehouse',
      'toWarehouse',
      'transitStatus',
    ],
    columns,
    filterFields: (_description, fields) => [...fields],
    serverConditions: (conditions) => conditions,
    renderCard,
    emptyState: () => empty(),
    noResultsState: (context) => (
      <EmptyState
        variant='filtered'
        icon={ArrowLeftRight}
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
    'postingDate',
    'stockEntryType',
    'fromWarehouse',
    'totalAmount',
    'toWarehouse',
    'purpose',
    'transitStatus',
    'remarks',
  ];
  return (
    <DocumentListPage
      type={ENTRY_KEY}
      columns={names}
      recordHref={recordHref}
      view={view}
    />
  );
}
