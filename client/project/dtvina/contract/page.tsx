import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { Handshake, Plus } from 'lucide-react';
import { useCallback, type ReactElement } from 'react';
import { Link } from 'react-router';

import {
  DocumentListPage,
  type DocumentListContext,
  type DocumentListView,
  type DocumentRecord,
  type DocumentTypeDescription,
} from '#components/document-list';
import { EmptyState } from '#components/empty-state';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { RecordLink } from '#components/record-link';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { dayText } from '#lib/day-text';

import { formatAmount, textOf } from '../../../pages/catalogs/form-model.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { CONTRACT_KEY, CONTRACT_PATH } from './model.js';
import { ContractStatus } from './status.js';

const hrefOf = (record: DocumentRecord): string =>
  `${CONTRACT_PATH}/${encodeURIComponent(record.id)}`;

const customerOf = (
  context: DocumentListContext,
  record: DocumentRecord,
): string =>
  textOf(context.refs?.catalogs?.customer?.[textOf(record.customerId)]?.name);

export default function ContractPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const search = usePageSearch();
  const create = useDocumentCan(CONTRACT_KEY, 'create').can;
  // The name of the page stands while the type is read; the list below reads the same answer.
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${CONTRACT_KEY}`,
  );
  const money = useCallback(
    (value: unknown): string =>
      formatAmount(textOf(value) || '0', i18n.language),
    [i18n.language],
  );

  const columns = useCallback(
    (context: DocumentListContext): ColumnDef<DocumentRecord>[] => {
      const label = (name: string): string => t(`dtvContract.fields.${name}`);
      const day = (
        name: 'signDate' | 'endDate',
      ): ColumnDef<DocumentRecord> => ({
        id: name,
        accessorFn: (record) => record[name],
        header: label(name),
        meta: { label: label(name), fitWidth: 120, minWidth: 108 },
        cell: ({ row }) => (
          <span className='tabular-nums'>
            {dayText(textOf(row.original[name]))}
          </span>
        ),
      });
      return [
        {
          id: 'number',
          accessorFn: (record) => record.number,
          header: t('documents.columns.number'),
          enableHiding: false,
          meta: {
            label: t('documents.columns.number'),
            fitWidth: 160,
            minWidth: 140,
          },
          cell: ({ row }) => (
            <RecordLink
              to={{ pathname: hrefOf(row.original), search: context.search }}
              className='font-medium tabular-nums'
            >
              {textOf(row.original.number)}
            </RecordLink>
          ),
        },
        {
          id: 'title',
          accessorFn: (record) => record.title,
          header: label('title'),
          meta: {
            label: label('title'),
            fitWidth: 280,
            minWidth: 160,
            wrap: true,
          },
          cell: ({ row }) => (
            <span className='whitespace-normal'>
              {textOf(row.original.title)}
            </span>
          ),
        },
        {
          id: 'customerId',
          accessorFn: (record) => record.customerId,
          header: label('customerId'),
          meta: {
            label: label('customerId'),
            fitWidth: 240,
            minWidth: 150,
            wrap: true,
          },
          cell: ({ row }) => (
            <span className='whitespace-normal'>
              {customerOf(context, row.original)}
            </span>
          ),
        },
        day('signDate'),
        day('endDate'),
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
              {money(row.original.totalAmount)}
            </span>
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
          cell: ({ row }) => (
            <ContractStatus status={textOf(row.original.status)} />
          ),
        },
      ];
    },
    [money, t],
  );

  const renderCard = useCallback(
    (
      context: DocumentListContext,
    ): ReturnType<DocumentListView['renderCard']> =>
      function drawCard(row, card) {
        const record = row.original;
        return (
          <div className='relative flex flex-col gap-1.5 rounded-lg border border-border bg-card py-2 pr-1 pl-3 text-sm'>
            <div className='flex min-h-11 items-center gap-2'>
              {card.select ? (
                <span className='relative z-10 flex'>{card.select}</span>
              ) : null}
              <RecordLink
                to={{ pathname: hrefOf(record), search: context.search }}
                className='font-medium tabular-nums after:absolute after:inset-0 after:rounded-lg'
              >
                {textOf(record.number)}
              </RecordLink>
              <span className='ml-auto'>
                <ContractStatus status={textOf(record.status)} />
              </span>
              <span className='relative z-10'>{card.actions}</span>
            </div>
            <span>{textOf(record.title)}</span>
            <span className='text-muted-foreground'>
              {customerOf(context, record)}
            </span>
            <span className='flex flex-wrap items-center gap-x-3 gap-y-1 pr-2 text-muted-foreground'>
              <span className='tabular-nums'>
                {dayText(textOf(record.signDate))}
              </span>
              {record.totalAmount === undefined ? null : (
                <b className='ml-auto text-foreground tabular-nums'>
                  {money(record.totalAmount)}
                </b>
              )}
            </span>
          </div>
        );
      },
    [money],
  );

  const add = <Link to={{ pathname: `${CONTRACT_PATH}/new`, search }} />;
  const header = (
    <PageHeader
      title={t('dtvContract.title')}
      icon={Handshake}
      tone='orange'
      primaryAction={
        create
          ? { label: t('dtvContract.new'), icon: Plus, render: add }
          : undefined
      }
    />
  );
  if (!described.data?.data.fields && !described.error)
    return (
      <PageContainer>
        {header}
        <Skeleton className='h-40 w-full' />
      </PageContainer>
    );
  const view: DocumentListView = {
    tableId: `documents.${CONTRACT_KEY}`,
    header,
    searchPlaceholder: t('dtvContract.search'),
    defaultSorting: [{ id: 'signDate', desc: true }],
    hideByDefault: 'cancelled',
    savedViews: true,
    common: ['customerId', 'signDate', 'endDate'],
    columns,
    // The quotation is held by its id, which nobody types.
    filterFields: (_description, fields) =>
      fields.filter((field) => field.name !== 'quotation'),
    serverConditions: (conditions) => conditions,
    renderCard,
    emptyState: () => (
      <EmptyState
        icon={Handshake}
        tone='orange'
        title={t('dtvContract.empty')}
        description={t('dtvContract.emptyHint')}
        action={
          create ? (
            <Button
              nativeButton={false}
              className='pointer-coarse:min-h-11'
              render={add}
            >
              <Plus aria-hidden />
              {t('dtvContract.new')}
            </Button>
          ) : undefined
        }
      />
    ),
    noResultsState: (context) => (
      <EmptyState
        variant='filtered'
        icon={Handshake}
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
      type={CONTRACT_KEY}
      columns={[
        'number',
        'title',
        'customerId',
        'signDate',
        'endDate',
        'totalAmount',
        'status',
      ]}
      recordHref={hrefOf}
      view={view}
    />
  );
}
