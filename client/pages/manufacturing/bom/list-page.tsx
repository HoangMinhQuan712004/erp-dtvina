import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { ListTree, Plus } from 'lucide-react';
import { useCallback, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';

import {
  DocumentListPage,
  type DocumentListContext,
  type DocumentListView,
  type DocumentRecord,
  type DocumentTypeDescription,
} from '#components/document-list';
import { EmptyState } from '#components/empty-state';
import { PageHeader } from '#components/page-header';
import { RecordLink } from '#components/record-link';
import { StatusBadge } from '#components/status-badge';
import { usePageSearch } from '#hooks/use-page-search';
import { useListData } from '#hooks/use-list-data';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { textOf, formatAmount } from '../../catalogs/form-model.js';
import { numberOf } from '../../purchasing/model.js';
import { useNoMoney } from '../price-group.js';
import { BOM_KEY, BOM_PATH, stageOf } from './model.js';
import { BomChip } from './status.js';

/** The item's name, and "Mặc định" beside it when this is the BOM the work orders take for the item. */
function ItemName({ record }: { readonly record: DocumentRecord }): ReactNode {
  const { t } = useTranslation();
  return (
    <span className='flex flex-wrap items-center gap-x-2 gap-y-1'>
      <span className='break-words whitespace-normal'>
        {textOf(record.itemName)}
      </span>
      {record.isDefault === true ? (
        <StatusBadge size='sm' dot={false}>
          {t('manufacturingScreens.bom.default')}
        </StatusBadge>
      ) : null}
    </span>
  );
}

/** Định mức (mockups/san-xuat/bom.html): what is in use stands first; the number opens the record's drawer. */
export function BomListPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const search = usePageSearch();
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${BOM_KEY}`,
  );
  const noAccounting = useNoMoney(described.data?.data, 'totalCost');
  const create = useDocumentCan(BOM_KEY, 'create').can;
  const recordHref = useCallback(
    (record: DocumentRecord) => `${BOM_PATH}/${encodeURIComponent(record.id)}`,
    [],
  );
  const label = useCallback(
    (key: string): string => t(`manufacturingScreens.bom.list.${key}`),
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
          'itemName',
          'item',
          340,
          200,
          (record) => <ItemName record={record} />,
          {
            wrap: true,
          },
        ),
        column('status', 'status', 150, 130, (record) => (
          <BomChip stage={stageOf(record)} />
        )),
        column(
          'quantity',
          'quantity',
          110,
          90,
          (record) => (
            <span className='tabular-nums'>
              {formatAmount(textOf(record.quantity), i18n.language)}
            </span>
          ),
          { right: true },
        ),
        column('uomId', 'uom', 80, 70, (record) =>
          textOf(context.refs?.catalogs?.uom?.[textOf(record.uomId)]?.name),
        ),
        column(
          'operationCount',
          'operations',
          110,
          90,
          (record) =>
            numberOf(record.operationCount) > 0 ? (
              <span className='tabular-nums'>
                {numberOf(record.operationCount)}
              </span>
            ) : null,
          { right: true },
        ),
        ...(noAccounting
          ? []
          : [
              column(
                'totalCost',
                'cost',
                130,
                110,
                (record) => (
                  <span className='tabular-nums'>
                    {formatAmount(
                      String(Math.round(Number(textOf(record.totalCost)) || 0)),
                      i18n.language,
                    )}
                  </span>
                ),
                { right: true },
              ),
            ]),
      ];
    },
    [label, i18n.language, noAccounting, recordHref],
  );

  const renderCard = useCallback(
    (
      context: DocumentListContext,
    ): ReturnType<DocumentListView['renderCard']> =>
      function drawCard(row, card) {
        const record = row.original;
        return (
          <div
            data-slot='bom-card'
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
                <BomChip stage={stageOf(record)} />
              </span>
              <span className='relative z-10'>{card.actions}</span>
            </div>
            <div className='pr-2'>
              <ItemName record={record} />
            </div>
            <div className='flex flex-wrap justify-between gap-x-3 pr-2 text-13 text-muted-foreground'>
              <span className='tabular-nums'>
                {label('quantity')}{' '}
                {formatAmount(textOf(record.quantity), i18n.language)}{' '}
                {textOf(
                  context.refs?.catalogs?.uom?.[textOf(record.uomId)]?.name,
                )}
              </span>
              <span>
                {label('operations')}{' '}
                {numberOf(record.operationCount) > 0
                  ? numberOf(record.operationCount)
                  : label('none')}
              </span>
            </div>
          </div>
        );
      },
    [label, i18n.language, recordHref],
  );

  const view: DocumentListView = {
    tableId: `documents.${BOM_KEY}`,
    header: (
      <PageHeader
        title={t('manufacturingScreens.bom.title')}
        icon={ListTree}
        tone='orange'
        primaryAction={
          create
            ? {
                label: t('manufacturingScreens.bom.new'),
                icon: Plus,
                render: <Link to={{ pathname: `${BOM_PATH}/new`, search }} />,
              }
            : undefined
        }
      />
    ),
    searchPlaceholder: label('search'),
    quickTabs: {
      label: t('listToolbar.tabsLabel'),
      tabs: [
        {
          value: 'active',
          label: t('manufacturingScreens.bom.tabs.active'),
          conditions: [
            { field: 'status', op: 'eq', value: 'approved' },
            { field: 'isActive', op: 'eq', value: true },
          ],
        },
        {
          value: 'draft',
          label: t('manufacturingScreens.bom.tabs.draft'),
          conditions: [
            {
              field: 'status',
              op: 'in',
              value: ['draft', 'review', 'returned'],
            },
          ],
        },
        {
          value: 'stopped',
          label: t('manufacturingScreens.bom.tabs.stopped'),
          conditions: [
            { field: 'status', op: 'eq', value: 'approved' },
            { field: 'isActive', op: 'eq', value: false },
          ],
        },
        { value: 'all', label: t('manufacturingScreens.bom.tabs.all') },
      ],
    },
    hideByDefault: 'cancelled',
    savedViews: true,
    common: ['itemId', 'isActive', 'isDefault', 'postingDate'],
    columns,
    filterFields: (_description, fields) => [...fields],
    serverConditions: (conditions) => conditions,
    renderCard,
    emptyState: () => (
      <EmptyState
        icon={ListTree}
        tone='orange'
        title={t('manufacturingScreens.bom.empty.title')}
        description={t('manufacturingScreens.bom.empty.description')}
        action={
          create ? (
            <Link
              to={{ pathname: `${BOM_PATH}/new`, search }}
              className='inline-flex min-h-11 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground'
            >
              <Plus className='size-4' aria-hidden />
              {t('manufacturingScreens.bom.new')}
            </Link>
          ) : undefined
        }
      />
    ),
    noResultsState: (context) => (
      <EmptyState
        variant='filtered'
        icon={ListTree}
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
      type={BOM_KEY}
      columns={[
        'number',
        'itemName',
        'status',
        'quantity',
        'uomId',
        'operationCount',
        'isDefault',
        'isActive',
        'totalCost',
      ]}
      recordHref={recordHref}
      view={view}
    />
  );
}
