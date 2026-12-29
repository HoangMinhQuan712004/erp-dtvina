import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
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
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { usePageSearch } from '#hooks/use-page-search';
import { dayText } from '#lib/day-text';

import { formatAmount, textOf } from '../../../pages/catalogs/form-model.js';
import { useCatalogRows } from '../../../pages/stock/catalog-rows.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { ISSUE_KIND, RECEIPT_KIND, type SlipKind } from './kinds.js';

const badgeOf = (status: string) =>
  status === 'approved'
    ? { tone: 'success' as const }
    : status === 'draft'
      ? { status: 'draft' as const }
      : status === 'cancelled'
        ? { status: 'cancelled' as const }
        : {};

function SlipList({ kind }: { readonly kind: SlipKind }): ReactElement {
  const { t, i18n } = useTranslation();
  const search = usePageSearch();
  const create = useDocumentCan(kind.key, 'create').can;
  const { name: warehouseName } = useCatalogRows('warehouse');
  const title = t(`dtvGoods.${kind.key}.title`);
  const label = useCallback(
    (field: string): string => t(`dtvGoods.${kind.key}.fields.${field}`),
    [t, kind.key],
  );
  const recordHref = useCallback(
    (record: DocumentRecord) => `${kind.path}/${encodeURIComponent(record.id)}`,
    [kind.path],
  );
  const statusWord = useCallback(
    (status: string): string =>
      status === 'approved'
        ? t(`dtvGoods.${kind.words}.done`)
        : t(`docs.statuses.${status}`, { defaultValue: status }),
    [t, kind.words],
  );
  const partyName = useCallback(
    (context: DocumentListContext, record: DocumentRecord): string =>
      textOf(
        context.refs?.catalogs?.[kind.partyCatalog]?.[
          textOf(record[kind.party])
        ]?.name,
      ),
    [kind],
  );

  const columns = useCallback(
    (context: DocumentListContext): ColumnDef<DocumentRecord>[] => [
      {
        id: 'number',
        accessorFn: (record) => record.number,
        header: t('documents.columns.number'),
        enableHiding: false,
        meta: {
          label: t('documents.columns.number'),
          fitWidth: 170,
          minWidth: 150,
        },
        cell: ({ row }) => (
          <RecordLink
            to={{ pathname: recordHref(row.original), search: context.search }}
            className='font-medium tabular-nums'
          >
            {textOf(row.original.number)}
          </RecordLink>
        ),
      },
      {
        id: 'status',
        accessorFn: (record) => record.status,
        header: t('documents.columns.status'),
        meta: {
          label: t('documents.columns.status'),
          fitWidth: 130,
          minWidth: 110,
        },
        cell: ({ row }) => {
          const status = textOf(row.original.status);
          return (
            <StatusBadge size='sm' {...badgeOf(status)}>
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
        id: kind.party,
        accessorFn: (record) => record[kind.party],
        header: label(kind.party),
        meta: {
          label: label(kind.party),
          fitWidth: 260,
          minWidth: 160,
          wrap: true,
        },
        cell: ({ row }) => (
          <span className='whitespace-normal'>
            {partyName(context, row.original)}
          </span>
        ),
      },
      {
        id: 'warehouseId',
        accessorFn: (record) => record.warehouseId,
        header: label('warehouseId'),
        meta: {
          label: label('warehouseId'),
          fitWidth: 180,
          minWidth: 130,
          wrap: true,
        },
        cell: ({ row }) => (
          <span className='whitespace-normal'>
            {warehouseName(row.original.warehouseId)}
          </span>
        ),
      },
      {
        id: 'totalAmount',
        accessorFn: (record) => record.totalAmount,
        header: label('totalAmount'),
        meta: {
          label: label('totalAmount'),
          align: 'end',
          fitWidth: 140,
          minWidth: 110,
        },
        cell: ({ row }) => (
          <span className='tabular-nums'>
            {formatAmount(
              textOf(row.original.totalAmount) || '0',
              i18n.language,
            )}
          </span>
        ),
      },
    ],
    [
      t,
      i18n.language,
      label,
      kind,
      partyName,
      recordHref,
      statusWord,
      warehouseName,
    ],
  );

  const renderCard = useCallback(
    (
      context: DocumentListContext,
    ): ReturnType<DocumentListView['renderCard']> =>
      function drawCard(row, card) {
        const record = row.original;
        const status = textOf(record.status);
        return (
          <div className='relative flex flex-col gap-1.5 rounded-lg border border-border bg-card py-2 pr-1 pl-3 text-sm'>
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
                <StatusBadge size='sm' {...badgeOf(status)}>
                  {statusWord(status)}
                </StatusBadge>
              </span>
              <span className='relative z-10'>{card.actions}</span>
            </div>
            <span>{partyName(context, record)}</span>
            <span className='flex flex-wrap items-center gap-x-3 gap-y-1 pr-2 text-muted-foreground'>
              <span className='tabular-nums'>
                {dayText(textOf(record.postingDate))}
              </span>
              <span>{warehouseName(record.warehouseId)}</span>
              {record.totalAmount === undefined ? null : (
                <b className='ml-auto text-foreground tabular-nums'>
                  {formatAmount(
                    textOf(record.totalAmount) || '0',
                    i18n.language,
                  )}
                </b>
              )}
            </span>
          </div>
        );
      },
    [i18n.language, partyName, recordHref, statusWord, warehouseName],
  );

  const add = <Link to={{ pathname: `${kind.path}/new`, search }} />;
  const view: DocumentListView = {
    tableId: `documents.${kind.key}`,
    header: (
      <PageHeader
        title={title}
        icon={kind.icon}
        tone='teal'
        primaryAction={
          create
            ? {
                label: t(`dtvGoods.${kind.words}.new`),
                icon: Plus,
                render: add,
              }
            : undefined
        }
      />
    ),
    searchPlaceholder: t('dtvGoods.list.search'),
    defaultSorting: [{ id: 'postingDate', desc: true }],
    hideByDefault: 'cancelled',
    savedViews: true,
    common: ['postingDate', kind.party, 'warehouseId'],
    columns,
    filterFields: (_description, fields) => [...fields],
    serverConditions: (conditions) => conditions,
    renderCard,
    emptyState: () => (
      <EmptyState
        icon={kind.icon}
        tone='teal'
        title={t(`dtvGoods.${kind.words}.empty`)}
        description={t(`dtvGoods.${kind.words}.emptyHint`)}
        action={
          create ? (
            <Button
              nativeButton={false}
              className='pointer-coarse:min-h-11'
              render={add}
            >
              <Plus aria-hidden />
              {t(`dtvGoods.${kind.words}.new`)}
            </Button>
          ) : undefined
        }
      />
    ),
    noResultsState: (context) => (
      <EmptyState
        variant='filtered'
        icon={kind.icon}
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
      type={kind.key}
      columns={[
        'number',
        'status',
        'postingDate',
        kind.party,
        'warehouseId',
        'totalAmount',
      ]}
      recordHref={recordHref}
      view={view}
    />
  );
}

export function ReceiptListPage(): ReactElement {
  return <SlipList kind={RECEIPT_KIND} />;
}
export function IssueListPage(): ReactElement {
  return <SlipList kind={ISSUE_KIND} />;
}
