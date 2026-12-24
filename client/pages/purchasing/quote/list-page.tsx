import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { MessageSquareQuote, Plus, Tags, type LucideIcon } from 'lucide-react';
import {
  useCallback,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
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
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { dayText } from '#lib/day-text';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { today } from '../../accounting/invoices/draft.js';
import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { numberOf, shownPercent } from '../model.js';
import { Progress } from '../shared.js';
import { usePurchaseDefaults } from '../shared-hooks.js';
import {
  QUOTATION_KEY,
  QUOTATION_PATH,
  quotationStageOf,
  RFQ_KEY,
  RFQ_PATH,
  rfqStageOf,
} from './model.js';
import { QuotationChip, RfqChip } from './status.js';

const RUNNING = ['approved', 'active'];

/** A bar with its percent, "Đủ" at the end of it, a word while there is nothing; a draft has nothing to say. */
function Percent({
  record,
  field,
  label,
}: {
  readonly record: DocumentRecord;
  readonly field: 'progressQuoted' | 'progressOrdered';
  readonly label: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const status = textOf(record.status);
  if (status === 'draft' || status === 'returned' || status === 'cancelled')
    return null;
  const value = numberOf(record[field]);
  if (value >= 100)
    return (
      <span className='font-medium text-tone-green-foreground'>
        {t('purchasingQuotes.full')}
      </span>
    );
  if (value <= 0)
    return (
      <span className='text-muted-foreground'>
        {t('purchasingQuotes.none')}
      </span>
    );
  return (
    <span className='flex w-full items-center gap-2'>
      <Progress value={value} label={label} />
      <span className='ml-auto shrink-0 text-12 tabular-nums'>
        {shownPercent(value)}%
      </span>
    </span>
  );
}

interface Column {
  readonly id: string;
  readonly label: string;
  readonly fit: number;
  readonly min: number;
  readonly cell: (record: DocumentRecord) => ReactNode;
  readonly wrap?: boolean;
  readonly end?: boolean;
  readonly fixed?: boolean;
}

const columnOf = (column: Column): ColumnDef<DocumentRecord> => ({
  id: column.id,
  accessorFn: (record) => record[column.id],
  header: column.label,
  ...(column.fixed ? { enableHiding: false } : {}),
  meta: {
    label: column.label,
    fitWidth: column.fit,
    minWidth: column.min,
    ...(column.wrap ? { wrap: true } : {}),
    ...(column.end ? { align: 'end' as const } : {}),
  },
  cell: ({ row }) => column.cell(row.original),
});

const card = (options: {
  readonly slot: string;
  readonly select: ReactNode;
  readonly actions: ReactNode;
  readonly link: ReactNode;
  readonly chip: ReactNode;
  readonly body: ReactNode;
  readonly left: ReactNode;
  readonly right: ReactNode;
}): ReactElement => (
  <div
    data-slot={options.slot}
    className='relative flex flex-col gap-1.5 rounded-lg border border-border bg-card py-2 pr-1 pl-3 text-sm'
  >
    <div className='flex min-h-11 flex-wrap items-center gap-2'>
      {options.select ? (
        <span className='relative z-10 flex'>{options.select}</span>
      ) : null}
      {options.link}
      <span className='ml-auto'>{options.chip}</span>
      <span className='relative z-10'>{options.actions}</span>
    </div>
    <div className='pr-2 break-words'>{options.body}</div>
    <div className='flex flex-wrap justify-between gap-x-3 pr-2 text-13 text-muted-foreground'>
      <span>{options.left}</span>
      <span>{options.right}</span>
    </div>
  </div>
);

/** The create button, the empty states and the counts of the tabs, the same for both lists. */
function useListFrame(options: {
  readonly key: string;
  readonly path: string;
  readonly api: string;
  readonly icon: LucideIcon;
  readonly words: 'rfq' | 'quotation';
}) {
  const { t } = useTranslation();
  const search = usePageSearch();
  const create = useDocumentCan(options.key, 'create').can;
  const Icon = options.icon;
  const w = (name: string): string =>
    t(`purchasingQuotes.${options.words}.${name}`);
  const counts = useListData<{ data: { counts: Record<string, number> } }>(
    `${options.api}?pageSize=1`,
    { scopes: [`documents/${options.key}`], remember: true },
  ).data?.data.counts;
  const to = { pathname: `${options.path}/new`, search };
  const rest = {
    header: (
      <PageHeader
        title={w('title')}
        icon={Icon}
        tone='blue'
        primaryAction={
          create
            ? { label: w('new'), icon: Plus, render: <Link to={to} /> }
            : undefined
        }
      />
    ),
    searchPlaceholder: w('search'),
    hideByDefault: 'cancelled' as const,
    savedViews: true,
    filterFields: (
      _description: unknown,
      fields: readonly Parameters<
        DocumentListView['filterFields']
      >[1][number][],
    ) => [...fields],
    serverConditions: <T,>(conditions: T): T => conditions,
    emptyState: () => (
      <EmptyState
        icon={Icon}
        tone='blue'
        title={w('emptyTitle')}
        description={w('emptyText')}
        action={
          create ? (
            <Link
              to={to}
              className='inline-flex min-h-11 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground'
            >
              <Plus className='size-4' aria-hidden />
              {w('new')}
            </Link>
          ) : undefined
        }
      />
    ),
    noResultsState: (context: DocumentListContext) => (
      <EmptyState
        variant='filtered'
        icon={Icon}
        tone='blue'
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
  return { rest, counts, w };
}

export function RfqListPage(): ReactElement {
  const { t } = useTranslation();
  const frame = useListFrame({
    key: RFQ_KEY,
    path: RFQ_PATH,
    api: 'purchasing/rfqs',
    icon: MessageSquareQuote,
    words: 'rfq',
  });
  const href = useCallback(
    (record: DocumentRecord) => `${RFQ_PATH}/${encodeURIComponent(record.id)}`,
    [],
  );
  const columns = useCallback(
    (context: DocumentListContext): ColumnDef<DocumentRecord>[] => {
      const label = (name: string): string =>
        t(`purchasingQuotes.rfq.list.${name}`);
      return (
        [
          {
            id: 'number',
            label: label('number'),
            fit: 160,
            min: 150,
            fixed: true,
            cell: (record) => (
              <RecordLink
                to={{ pathname: href(record), search: context.search }}
                className='font-medium tabular-nums'
              >
                {textOf(record.number)}
              </RecordLink>
            ),
          },
          {
            id: 'itemSummary',
            label: label('items'),
            fit: 260,
            min: 170,
            wrap: true,
            cell: (record) => (
              <span className='break-words whitespace-normal'>
                {textOf(record.itemSummary)}
              </span>
            ),
          },
          {
            id: 'supplierSummary',
            label: label('suppliers'),
            fit: 240,
            min: 160,
            wrap: true,
            cell: (record) => (
              <span className='break-words whitespace-normal'>
                {textOf(record.supplierSummary)}
              </span>
            ),
          },
          {
            id: 'status',
            label: label('status'),
            fit: 130,
            min: 120,
            cell: (record) => <RfqChip stage={rfqStageOf(record)} />,
          },
          {
            id: 'transactionDate',
            label: label('asked'),
            fit: 110,
            min: 100,
            cell: (record) => (
              <span className='tabular-nums'>
                {dayText(textOf(record.transactionDate))}
              </span>
            ),
          },
          {
            id: 'scheduleDate',
            label: label('needed'),
            fit: 110,
            min: 100,
            cell: (record) => (
              <span className='tabular-nums'>
                {dayText(textOf(record.scheduleDate))}
              </span>
            ),
          },
          {
            id: 'progressQuoted',
            label: label('quoted'),
            fit: 130,
            min: 110,
            cell: (record) => (
              <Percent
                record={record}
                field='progressQuoted'
                label={label('quoted')}
              />
            ),
          },
        ] satisfies Column[]
      ).map(columnOf);
    },
    [t, href],
  );
  const renderCard = useCallback(
    (
      context: DocumentListContext,
    ): ReturnType<DocumentListView['renderCard']> =>
      function drawCard(row, held) {
        const record = row.original;
        return card({
          slot: 'purchase-rfq-card',
          select: held.select,
          actions: held.actions,
          link: (
            <RecordLink
              to={{ pathname: href(record), search: context.search }}
              className='font-medium tabular-nums after:absolute after:inset-0 after:rounded-lg'
            >
              {textOf(record.number)}
            </RecordLink>
          ),
          chip: <RfqChip stage={rfqStageOf(record)} />,
          body: textOf(record.itemSummary),
          left: textOf(record.supplierSummary),
          right: record.scheduleDate
            ? t('purchasingQuotes.rfq.list.neededOn', {
                date: dayText(textOf(record.scheduleDate)),
              })
            : null,
        });
      },
    [t, href],
  );
  const view: DocumentListView = {
    ...frame.rest,
    tableId: `documents.${RFQ_KEY}`,
    quickTabs: {
      label: t('listToolbar.tabsLabel'),
      tabs: [
        { value: 'all', label: frame.w('tabs.all') },
        {
          value: 'waiting',
          label: frame.w('tabs.waiting'),
          count: frame.counts?.waiting,
          countTone: 'warning',
          conditions: [
            { field: 'status', op: 'in', value: RUNNING },
            { field: 'progressQuoted', op: 'lt', value: '100' },
          ],
        },
        {
          value: 'draft',
          label: frame.w('tabs.draft'),
          conditions: [{ field: 'status', op: 'eq', value: 'draft' }],
        },
        {
          value: 'closed',
          label: frame.w('tabs.closed'),
          conditions: [{ field: 'status', op: 'eq', value: 'closed' }],
        },
      ],
    },
    common: ['transactionDate', 'scheduleDate', 'deliveryWarehouse'],
    columns,
    renderCard,
  };
  return (
    <DocumentListPage
      type={RFQ_KEY}
      columns={[
        'number',
        'itemSummary',
        'supplierSummary',
        'status',
        'transactionDate',
        'scheduleDate',
        'progressQuoted',
      ]}
      recordHref={href}
      view={view}
    />
  );
}

export function QuotationListPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const [day] = useState(today);
  const base = usePurchaseDefaults().companyCurrency;
  const frame = useListFrame({
    key: QUOTATION_KEY,
    path: QUOTATION_PATH,
    api: 'purchasing/quotations',
    icon: Tags,
    words: 'quotation',
  });
  const href = useCallback(
    (record: DocumentRecord) =>
      `${QUOTATION_PATH}/${encodeURIComponent(record.id)}`,
    [],
  );
  const supplierName = useCallback(
    (context: DocumentListContext, record: DocumentRecord): string =>
      textOf(
        context.refs?.catalogs?.supplier?.[textOf(record.supplier)]?.name ??
          record.supplierName ??
          '',
      ),
    [],
  );
  const total = useCallback(
    (record: DocumentRecord): string => {
      const currency = textOf(record.currency);
      const text = formatAmount(textOf(record.grandTotal), i18n.language);
      return currency && currency !== base ? `${text} ${currency}` : text;
    },
    [base, i18n.language],
  );
  const columns = useCallback(
    (context: DocumentListContext): ColumnDef<DocumentRecord>[] => {
      const label = (name: string): string =>
        t(`purchasingQuotes.quotation.list.${name}`);
      // Without the price group the server leaves the money out of the description.
      const priced = context.description?.fields.some(
        (field) => field.name === 'grandTotal',
      );
      return (
        [
          {
            id: 'number',
            label: label('number'),
            fit: 170,
            min: 160,
            fixed: true,
            cell: (record) => (
              <RecordLink
                to={{ pathname: href(record), search: context.search }}
                className='font-medium tabular-nums'
              >
                {textOf(record.number)}
              </RecordLink>
            ),
          },
          {
            id: 'supplier',
            label: label('supplier'),
            fit: 260,
            min: 170,
            wrap: true,
            cell: (record) => (
              <span className='break-words whitespace-normal'>
                {supplierName(context, record)}
              </span>
            ),
          },
          {
            id: 'status',
            label: label('status'),
            fit: 160,
            min: 150,
            cell: (record) => (
              <QuotationChip stage={quotationStageOf(record, day)} />
            ),
          },
          {
            id: 'transactionDate',
            label: label('dated'),
            fit: 110,
            min: 100,
            cell: (record) => (
              <span className='tabular-nums'>
                {dayText(textOf(record.transactionDate))}
              </span>
            ),
          },
          {
            id: 'validTill',
            label: label('validTill'),
            fit: 120,
            min: 100,
            cell: (record) =>
              record.validTill ? (
                <span
                  className={
                    quotationStageOf(record, day) === 'expired'
                      ? 'text-destructive tabular-nums'
                      : 'tabular-nums'
                  }
                >
                  {dayText(textOf(record.validTill))}
                </span>
              ) : null,
          },
          {
            id: 'progressOrdered',
            label: label('ordered'),
            fit: 130,
            min: 110,
            cell: (record) => (
              <Percent
                record={record}
                field='progressOrdered'
                label={label('ordered')}
              />
            ),
          },
          ...(priced
            ? [
                {
                  id: 'grandTotal',
                  label: label('total'),
                  fit: 140,
                  min: 120,
                  end: true,
                  cell: (record: DocumentRecord) => (
                    <span className='tabular-nums'>{total(record)}</span>
                  ),
                },
              ]
            : []),
        ] satisfies Column[]
      ).map(columnOf);
    },
    [t, href, supplierName, total, day],
  );
  const renderCard = useCallback(
    (
      context: DocumentListContext,
    ): ReturnType<DocumentListView['renderCard']> =>
      function drawCard(row, held) {
        const record = row.original;
        return card({
          slot: 'purchase-quotation-card',
          select: held.select,
          actions: held.actions,
          link: (
            <RecordLink
              to={{ pathname: href(record), search: context.search }}
              className='font-medium tabular-nums after:absolute after:inset-0 after:rounded-lg'
            >
              {textOf(record.number)}
            </RecordLink>
          ),
          chip: <QuotationChip stage={quotationStageOf(record, day)} />,
          body: (
            <span className='flex items-start justify-between gap-x-3'>
              <span className='min-w-0 flex-1 break-words'>{supplierName(context, record)}</span>
              {record.grandTotal !== undefined ? (
                <span className='shrink-0 font-medium whitespace-nowrap tabular-nums'>
                  {total(record)}
                </span>
              ) : null}
            </span>
          ),
          left: record.validTill
            ? t('purchasingQuotes.quotation.list.validOn', {
                date: dayText(textOf(record.validTill)),
              })
            : null,
          right:
            numberOf(record.progressOrdered) > 0
              ? t('purchasingQuotes.quotation.list.orderedPart', {
                  percent: shownPercent(numberOf(record.progressOrdered)),
                })
              : null,
        });
      },
    [t, href, supplierName, total, day],
  );
  const running = { field: 'status', op: 'in' as const, value: RUNNING };
  const open = { field: 'progressOrdered', op: 'lt' as const, value: '100' };
  const view: DocumentListView = {
    ...frame.rest,
    tableId: `documents.${QUOTATION_KEY}`,
    quickTabs: {
      label: t('listToolbar.tabsLabel'),
      tabs: [
        { value: 'all', label: frame.w('tabs.all') },
        {
          value: 'valid',
          label: frame.w('tabs.valid'),
          count: frame.counts?.valid,
          conditions: [
            running,
            open,
            { field: 'validThrough', op: 'gte', value: day },
          ],
        },
        {
          value: 'expired',
          label: frame.w('tabs.expired'),
          conditions: [
            running,
            open,
            { field: 'validThrough', op: 'lt', value: day },
          ],
        },
        {
          value: 'ordered',
          label: frame.w('tabs.ordered'),
          conditions: [{ field: 'progressOrdered', op: 'gte', value: '100' }],
        },
        {
          value: 'draft',
          label: frame.w('tabs.draft'),
          conditions: [{ field: 'status', op: 'eq', value: 'draft' }],
        },
      ],
    },
    common: ['supplier', 'transactionDate', 'validTill'],
    columns,
    renderCard,
  };
  return (
    <DocumentListPage
      type={QUOTATION_KEY}
      columns={[
        'number',
        'supplier',
        'supplierName',
        'status',
        'transactionDate',
        'validTill',
        'validThrough',
        'progressOrdered',
        'grandTotal',
        'currency',
      ]}
      recordHref={href}
      view={view}
    />
  );
}
