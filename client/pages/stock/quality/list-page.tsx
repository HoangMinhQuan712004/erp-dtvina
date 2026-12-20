import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus, ShieldCheck } from 'lucide-react';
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
import { usePageSearch } from '#hooks/use-page-search';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { textOf } from '../../catalogs/form-model.js';
import { catalogModule } from '../../catalogs/modules.js';
import { QUALITY_KEY, QUALITY_PATH } from './config.js';
import { ResultText } from './result-text.js';

const tone = catalogModule('stock').tone;

const docStatus = (status: string): 'draft' | 'approved' | 'cancelled' | undefined =>
  status === 'draft' || status === 'approved' || status === 'cancelled' ? status : undefined;

/** The list of the quality inspections (mock chat-luong.html `kn`): number, result, date, item, voucher and the sample size. */
export function QualityListPage(): ReactElement {
  const { t } = useTranslation();
  const search = usePageSearch();
  const create = useDocumentCan(QUALITY_KEY, 'create').can;
  const recordHref = useCallback(
    (record: DocumentRecord) => `${QUALITY_PATH}/${encodeURIComponent(record.id)}`,
    [],
  );

  const columns = useCallback(
    (context: DocumentListContext): ColumnDef<DocumentRecord>[] => {
      const label = (key: string): string => t(`stockQuality.list.${key}`);
      return [
        {
          id: 'number',
          accessorFn: (record) => record.number,
          header: label('number'),
          enableHiding: false,
          meta: { label: label('number'), fitWidth: 170, minWidth: 150 },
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
          header: label('status'),
          meta: { label: label('status'), fitWidth: 130, minWidth: 110 },
          cell: ({ row }) => {
            const status = textOf(row.original.status);
            return (
              <StatusBadge size='sm' status={docStatus(status)}>
                {t(`docs.statuses.${status}`, { defaultValue: status })}
              </StatusBadge>
            );
          },
        },
        {
          id: 'inspectionStatus',
          accessorFn: (record) => record.inspectionStatus,
          header: label('result'),
          meta: { label: label('result'), fitWidth: 130, minWidth: 110 },
          cell: ({ row }) => <ResultText value={textOf(row.original.inspectionStatus)} />,
        },
        {
          id: 'reportDate',
          accessorFn: (record) => record.reportDate,
          header: label('reportDate'),
          meta: { label: label('reportDate'), fitWidth: 120, minWidth: 108 },
          cell: ({ row }) => (
            <span className='tabular-nums'>{dayText(textOf(row.original.reportDate))}</span>
          ),
        },
        {
          id: 'itemName',
          accessorFn: (record) => record.itemName,
          header: label('item'),
          meta: { label: label('item'), fitWidth: 220, minWidth: 150, wrap: true },
          cell: ({ row }) => (
            <span className='whitespace-normal'>{textOf(row.original.itemName)}</span>
          ),
        },
        {
          id: 'referenceNumber',
          accessorFn: (record) => record.referenceNumber,
          header: label('voucher'),
          meta: { label: label('voucher'), fitWidth: 170, minWidth: 130 },
          cell: ({ row }) => (
            <span className='tabular-nums'>{textOf(row.original.referenceNumber)}</span>
          ),
        },
        {
          id: 'sampleSize',
          accessorFn: (record) => record.sampleSize,
          header: label('sampleSize'),
          meta: { label: label('sampleSize'), align: 'end', fitWidth: 110, minWidth: 90 },
          cell: ({ row }) => (
            <span className='tabular-nums'>{textOf(row.original.sampleSize)}</span>
          ),
        },
      ];
    },
    [t, recordHref],
  );

  const renderCard = useCallback(
    (context: DocumentListContext): ReturnType<DocumentListView['renderCard']> =>
      function drawCard(row, card) {
        const record = row.original;
        return (
          <div
            data-slot='stock-quality-card'
            className='relative flex flex-col gap-1.5 rounded-lg border border-border bg-card py-2 pr-1 pl-3 text-sm'
          >
            <div className='flex min-h-11 items-center gap-2'>
              {card.select ? <span className='relative z-10 flex'>{card.select}</span> : null}
              <RecordLink
                to={{ pathname: recordHref(record), search: context.search }}
                className='font-medium tabular-nums after:absolute after:inset-0 after:rounded-lg'
              >
                {textOf(record.number)}
              </RecordLink>
              <span className='relative z-10 ml-auto'>{card.actions}</span>
            </div>
            <span className='flex flex-wrap items-center gap-x-3 gap-y-1 pr-2'>
              <ResultText value={textOf(record.inspectionStatus)} />
              <span className='tabular-nums'>{dayText(textOf(record.reportDate))}</span>
              <span className='min-w-0 break-words'>{textOf(record.itemName)}</span>
            </span>
          </div>
        );
      },
    [recordHref],
  );

  const empty = (): ReactNode => (
    <EmptyState
      icon={ShieldCheck}
      tone={tone}
      title={t('stockQuality.empty.title')}
      description={t('stockQuality.empty.description')}
      action={
        create ? (
          <Button
            nativeButton={false}
            className='pointer-coarse:min-h-11'
            render={<Link to={{ pathname: `${QUALITY_PATH}/new`, search }} />}
          >
            <Plus aria-hidden />
            {t('stockQuality.screens.new')}
          </Button>
        ) : undefined
      }
    />
  );

  const view: DocumentListView = {
    tableId: `documents.${QUALITY_KEY}`,
    header: (
      <PageHeader
        title={t('stockQuality.screens.title')}
        icon={ShieldCheck}
        tone={tone}
        primaryAction={
          create
            ? {
                label: t('stockQuality.screens.new'),
                icon: Plus,
                render: <Link to={{ pathname: `${QUALITY_PATH}/new`, search }} />,
              }
            : undefined
        }
      />
    ),
    searchPlaceholder: t('stockQuality.list.search'),
    defaultSorting: [{ id: 'reportDate', desc: true }],
    hideByDefault: 'cancelled',
    savedViews: true,
    common: ['reportDate', 'inspectionStatus'],
    columns,
    filterFields: (_description, fields) => [...fields],
    serverConditions: (conditions) => conditions,
    renderCard,
    emptyState: () => empty(),
    noResultsState: (context) => (
      <EmptyState
        variant='filtered'
        icon={ShieldCheck}
        tone={tone}
        description={
          context.q
            ? t('dataTable.noMatch.search', { q: context.q })
            : t('catalogs.common.noMatchFilters', { count: context.conditions.length })
        }
        actionLabel={t('dataTable.clearSearchAndFilters')}
        onClearFilters={context.clear}
      />
    ),
  };

  const names = [
    'number',
    'status',
    'inspectionStatus',
    'reportDate',
    'itemName',
    'referenceNumber',
    'sampleSize',
    'remarks',
  ];
  return (
    <DocumentListPage
      type={QUALITY_KEY}
      columns={names}
      recordHref={recordHref}
      view={view}
    />
  );
}
