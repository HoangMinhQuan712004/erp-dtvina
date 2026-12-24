import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { ClipboardCheck, Plus } from 'lucide-react';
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
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { dayText } from '#lib/day-text';
import { buildListPath, useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { useFeatureOff } from '#lib/features';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { catalogModule } from '../../catalogs/modules.js';
import { COUNT_KEY, COUNT_PATH } from '../voucher-config.js';
import { useCatalogRows } from '../catalog-rows.js';

const tone = catalogModule('stock').tone;

/** A count's warehouse: the one on its head, else those of its lines, read once for the page. */
function CountWarehouses({
  record,
  name,
  ids,
}: {
  readonly record: DocumentRecord;
  readonly name: (id: unknown) => string;
  readonly ids: readonly string[];
}): ReactElement {
  const read = useListData<{ data: Record<string, readonly string[]> }>(
    buildListPath('stock/reconciliations/listWarehouses', {
      ids: ids.slice(0, 100).join(','),
    }),
    { active: ids.length > 0, scopes: [`documents/${COUNT_KEY}`] },
  );
  const head = textOf(record.setWarehouse);
  const found = head ? [head] : (read.data?.data[record.id] ?? []);
  const names = found.map((id) => name(id)).filter(Boolean);
  return (
    <span title={names.join(', ')} className='whitespace-normal'>
      {names.length > 1 ? `${names[0]} +${names.length - 1}` : names[0]}
    </span>
  );
}

/** The list of the stock counts (docs/design/kho-ui.md, mục 2): number, status, count date, purpose, warehouse and the difference. */
export function CountListPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const search = usePageSearch();
  const create = useDocumentCan(COUNT_KEY, 'create').can;
  const { name: warehouseName } = useCatalogRows('warehouse');
  const recordHref = useCallback(
    (record: DocumentRecord) =>
      `${COUNT_PATH}/${encodeURIComponent(record.id)}`,
    [],
  );

  // A count of the short edition is confirmed by the one who keeps the warehouse: nobody approves it.
  const short = useFeatureOff('fullEntry');
  const statusWord = useCallback(
    (status: string): string =>
      short && status === 'approved'
        ? t('stockShort.view.confirmed')
        : t(`docs.statuses.${status}`, { defaultValue: status }),
    [short, t],
  );

  // "Đã xác nhận" is green, not the colour of an approval.
  const badgeOf = useCallback(
    (status: string) =>
      short && status === 'approved'
        ? { tone: 'success' as const }
        : status === 'draft'
          ? { status: 'draft' as const }
          : status === 'approved'
            ? { status: 'approved' as const }
            : status === 'cancelled'
              ? { status: 'cancelled' as const }
              : {},
    [short],
  );

  const columns = useCallback(
    (context: DocumentListContext): ColumnDef<DocumentRecord>[] => {
      const label = (key: string): string =>
        t(`stockScreens.count.list.${key}`);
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
          meta: { label: label('status'), fitWidth: 130, minWidth: 110 },
          cell: ({ row }) => {
            const status = textOf(row.original.status);
            return (
              <StatusBadge
                size='sm'
                {...badgeOf(status)}
              >
                {statusWord(status)}
              </StatusBadge>
            );
          },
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
          id: 'purpose',
          accessorFn: (record) => record.purpose,
          header: label('purpose'),
          meta: {
            label: label('purpose'),
            fitWidth: 150,
            minWidth: 120,
            wrap: true,
          },
          cell: ({ row }) => (
            <span className='whitespace-normal'>
              {t(
                `stockVouchers.options.purpose.${textOf(row.original.purpose)}`,
                {
                  defaultValue: textOf(row.original.purpose),
                },
              )}
            </span>
          ),
        },
        {
          id: 'setWarehouse',
          accessorFn: (record) => record.setWarehouse,
          header: label('warehouse'),
          meta: {
            label: label('warehouse'),
            fitWidth: 200,
            minWidth: 140,
            wrap: true,
          },
          cell: ({ row }) => (
            <CountWarehouses
              record={row.original}
              name={warehouseName}
              ids={context.pageIds}
            />
          ),
        },
        {
          id: 'differenceAmount',
          accessorFn: (record) => record.differenceAmount,
          header: label('difference'),
          meta: {
            label: label('difference'),
            align: 'end',
            fitWidth: 140,
            minWidth: 110,
          },
          cell: ({ row }) => {
            const value = Number(textOf(row.original.differenceAmount) || 0);
            return (
              // A figure keeps the plain text colour; its sign says short or over (owner list 2026-12-20, rule 3).
              <span className='tabular-nums'>
                {value > 0 ? '+' : ''}
                {formatAmount(String(value), i18n.language)}
              </span>
            );
          },
        },
      ];
    },
    [t, i18n.language, recordHref, warehouseName, statusWord, badgeOf],
  );

  const renderCard = useCallback(
    (
      context: DocumentListContext,
    ): ReturnType<DocumentListView['renderCard']> =>
      function drawCard(row, card) {
        const record = row.original;
        const status = textOf(record.status);
        return (
          <div
            data-slot='stock-count-card'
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
              <span className='ml-auto'>
                <StatusBadge
                  size='sm'
                  {...badgeOf(status)}
                >
                  {statusWord(status)}
                </StatusBadge>
              </span>
              <span className='relative z-10'>{card.actions}</span>
            </div>
            <span className='flex flex-wrap items-center gap-x-3 gap-y-1 pr-2'>
              <span className='tabular-nums'>
                {dayText(textOf(record.postingDate))}
              </span>
              <CountWarehouses
                record={record}
                name={warehouseName}
                ids={context.pageIds}
              />
              {/* The same signed figure as the table, said by its column's name. */}
              {context.description.fields.some((field) => field.name === 'differenceAmount') ? (
              <span className='ml-auto tabular-nums'>
                <span className='text-muted-foreground'>
                  {t('stockScreens.count.list.difference')}{' '}
                </span>
                {Number(textOf(record.differenceAmount) || 0) > 0 ? '+' : ''}
                {formatAmount(textOf(record.differenceAmount), i18n.language)}
              </span>
              ) : null}
            </span>
          </div>
        );
      },
    [t, i18n.language, recordHref, statusWord, warehouseName, badgeOf],
  );

  const empty = (): ReactNode => (
    <EmptyState
      icon={ClipboardCheck}
      tone={tone}
      title={t('stockScreens.count.empty.title')}
      description={t('stockScreens.count.empty.description')}
      action={
        create ? (
          <Button
            nativeButton={false}
            className='pointer-coarse:min-h-11'
            render={<Link to={{ pathname: `${COUNT_PATH}/new`, search }} />}
          >
            <Plus aria-hidden />
            {t('stockScreens.count.new')}
          </Button>
        ) : undefined
      }
    />
  );

  const view: DocumentListView = {
    tableId: `documents.${COUNT_KEY}`,
    header: (
      <PageHeader
        title={t('stockScreens.count.title')}
        icon={ClipboardCheck}
        tone={tone}
        primaryAction={
          create
            ? {
                label: t('stockScreens.count.new'),
                icon: Plus,
                render: <Link to={{ pathname: `${COUNT_PATH}/new`, search }} />,
              }
            : undefined
        }
      />
    ),
    searchPlaceholder: t('stockScreens.count.list.search'),
    defaultSorting: [{ id: 'postingDate', desc: true }],
    hideByDefault: 'cancelled',
    savedViews: true,
    common: ['postingDate', 'purpose', 'setWarehouse'],
    columns,
    filterFields: (_description, fields) => [...fields],
    serverConditions: (conditions) => conditions,
    renderCard,
    emptyState: () => empty(),
    noResultsState: (context) => (
      <EmptyState
        variant='filtered'
        icon={ClipboardCheck}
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
    'purpose',
    'setWarehouse',
    'differenceAmount',
    'remarks',
  ];
  return (
    <DocumentListPage
      type={COUNT_KEY}
      columns={names}
      recordHref={recordHref}
      view={view}
    />
  );
}
