import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { Calculator, Plus } from 'lucide-react';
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
import { PaperChip } from '../paper/status.js';
import { COSTING_KEY, COSTING_PATH } from './model.js';

/** Giá thành kỳ (mockups/san-xuat/gia-thanh.html): one costing per period; the number opens its drawer. */
export function CostingListPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const search = usePageSearch();
  const create = useDocumentCan(COSTING_KEY, 'create').can;
  const language = i18n.language;
  const recordHref = useCallback(
    (record: DocumentRecord) =>
      `${COSTING_PATH}/${encodeURIComponent(record.id)}`,
    [],
  );
  const label = useCallback(
    (key: string): string => t(`manufacturingScreens.costing.list.${key}`),
    [t],
  );
  const period = (record: DocumentRecord): string =>
    `${dayText(textOf(record.periodFrom))} - ${dayText(textOf(record.periodTo))}`;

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
      const money = (id: string, key: string): ColumnDef<DocumentRecord> =>
        column(
          id,
          key,
          150,
          120,
          (record) =>
            record[id] === undefined || record[id] === null ? null : (
              <span className='tabular-nums'>
                {formatAmount(String(Math.round(Number(record[id]))), language)}
              </span>
            ),
          true,
        );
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
        column('periodFrom', 'period', 220, 180, (record) => (
          <span className='tabular-nums'>{period(record)}</span>
        )),
        money('totalIncurred', 'incurred'),
        money('totalVariance', 'variance'),
        column('status', 'status', 150, 130, (record) => (
          <PaperChip status={textOf(record.status) || 'draft'} />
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
        return (
          <div
            data-slot='costing-card'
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
            <div className='pr-2 text-13 text-muted-foreground tabular-nums'>
              {period(record)}
            </div>
          </div>
        );
      },
    [recordHref],
  );

  const view: DocumentListView = {
    tableId: `documents.${COSTING_KEY}`,
    header: (
      <PageHeader
        title={t('manufacturingScreens.costing.title')}
        description={t('manufacturingScreens.costing.listHint')}
        icon={Calculator}
        tone='orange'
        primaryAction={
          create
            ? {
                label: t('manufacturingScreens.costing.new'),
                icon: Plus,
                render: <Link to={{ pathname: `${COSTING_PATH}/new`, search }} />,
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
    common: ['periodFrom', 'periodTo'],
    columns,
    filterFields: (_description, fields) => [...fields],
    serverConditions: (conditions) => conditions,
    renderCard,
    emptyState: () => (
      <EmptyState
        icon={Calculator}
        tone='orange'
        title={t('manufacturingScreens.costing.title')}
        description={label('empty')}
      />
    ),
    noResultsState: (context) => (
      <EmptyState
        variant='filtered'
        icon={Calculator}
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
      type={COSTING_KEY}
      columns={[
        'number',
        'periodFrom',
        'periodTo',
        'totalIncurred',
        'totalVariance',
        'status',
      ]}
      recordHref={recordHref}
      view={view}
    />
  );
}
