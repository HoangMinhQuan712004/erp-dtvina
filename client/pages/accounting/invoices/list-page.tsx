import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import { useCallback, type ReactElement } from 'react';
import { cn } from 'cn';
import { Link } from 'react-router';

import { InvoiceStatusBadge } from '#components/accounting-document/payment-status';
import type { FilterCondition } from '#components/data-table';
import {
  DocumentListPage,
  type DocumentListContext,
  type DocumentListView,
  type DocumentRecord,
} from '#components/document-list';
import { EmptyState } from '#components/empty-state';
import { PageHeader } from '#components/page-header';
import { RecordLink } from '#components/record-link';
import { Button } from '#components/ui/button';
import { usePageSearch } from '#hooks/use-page-search';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { useCatalogLinks } from '../../catalogs/links.js';
import { catalogModule } from '../../catalogs/modules.js';
import { INVOICE_KINDS, type InvoiceKind } from './kinds.js';

/**
 * The invoices of one kind (docs/design/accounting-ui.md 5, "Danh sách"): number, status with "Quá hạn", date, party, due
 * date, total and what is still owed; the purchase invoice adds the supplier's bill number and "Tạm giữ". Three quick chips
 * filter by payment (Chưa trả, Quá hạn, Nháp). The list has no footer of totals (not approved by the project owner).
 */

interface Chip {
  readonly key: 'unpaid' | 'overdue' | 'draft';
  readonly field: 'paymentStatus' | 'status';
  readonly values: readonly string[];
}

const CHIPS: readonly Chip[] = [
  {
    key: 'unpaid',
    field: 'paymentStatus',
    values: ['unpaid', 'partlyPaid', 'overdue'],
  },
  { key: 'overdue', field: 'paymentStatus', values: ['overdue'] },
  { key: 'draft', field: 'status', values: ['draft'] },
];

const same = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((value) => b.includes(value));

const isOn = (conditions: readonly FilterCondition[], chip: Chip): boolean =>
  conditions.some(
    (condition) =>
      condition.field === chip.field &&
      condition.op === 'in' &&
      Array.isArray(condition.value) &&
      same(condition.value as readonly string[], chip.values),
  );

function Chips({
  context,
}: {
  readonly context: DocumentListContext;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      role='group'
      aria-label={t('accountingInvoice.chips.label')}
      data-slot='invoice-chips'
      className='flex flex-wrap items-center gap-1.5'
    >
      {CHIPS.map((chip) => {
        const on = isOn(context.conditions, chip);
        return (
          <Button
            key={chip.key}
            type='button'
            size='sm'
            variant={on ? 'secondary' : 'outline'}
            aria-pressed={on}
            data-chip={chip.key}
            className='pointer-coarse:min-h-11'
            onClick={() => {
              const others = context.conditions.filter(
                (condition) => condition.field !== chip.field,
              );
              context.setConditions(
                on
                  ? others
                  : [
                      ...others,
                      { field: chip.field, op: 'in', value: [...chip.values] },
                    ],
              );
            }}
          >
            {t(`accountingInvoice.chips.${chip.key}`)}
          </Button>
        );
      })}
    </div>
  );
}

function useDate(): (value: string) => string {
  const { i18n } = useTranslation();
  const format = new Intl.DateTimeFormat(i18n.language, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  return (value) => {
    const [y, m, d] = value.slice(0, 10).split('-').map(Number);
    return y ? format.format(new Date(y, m - 1, d)) : '';
  };
}

/** The invoices of a kind, listed with the shared document list; a row opens the invoice's drawer over it. */
export function InvoiceListPage({
  kind,
}: {
  readonly kind: InvoiceKind;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const search = usePageSearch();
  const links = useCatalogLinks(kind.module);
  const date = useDate();
  const listPath = links.listPath(kind.type) ?? kind.path;
  const create = useDocumentCan(kind.type, 'create').can;
  const tone = catalogModule(kind.module).tone;
  const recordHref = useCallback(
    (record: DocumentRecord) => `${listPath}/${encodeURIComponent(record.id)}`,
    [listPath],
  );

  const columns = useCallback(
    (context: DocumentListContext): ColumnDef<DocumentRecord>[] => {
      const partyName = (record: DocumentRecord): string => {
        const id = textOf(record[kind.party]);
        return (
          context.refs?.catalogs?.[kind.partyCatalog]?.[id]?.name ??
          textOf(record[kind.partyName])
        );
      };
      const head = (
        id: string,
        label: string,
        cell: ColumnDef<DocumentRecord>['cell'],
        meta: Record<string, unknown> = {},
      ): ColumnDef<DocumentRecord> => ({
        id,
        accessorFn: (record) => record[id],
        header: label,
        meta: { label, ...meta },
        cell,
      });
      const money = (name: string, label: string, hidden = false) =>
        head(
          name,
          label,
          ({ row }) => {
            const value = textOf(row.original[name]);
            return value === '' ? null : (
              <span
                className={cn(
                  'tabular-nums',
                  Number(value) < 0 && 'text-destructive',
                )}
              >
                {formatAmount(value, i18n.language)}
              </span>
            );
          },
          {
            align: 'end',
            fitWidth: 130,
            minWidth: 110,
            defaultHidden: hidden || undefined,
          },
        );
      return [
        {
          ...head(
            'number',
            t('documents.columns.number'),
            ({ row }) => (
              <RecordLink
                to={{
                  pathname: recordHref(row.original),
                  search: context.search,
                }}
                className='tabular-nums whitespace-nowrap'
              >
                {textOf(row.original.number)}
              </RecordLink>
            ),
            { fitWidth: 150, minWidth: 140 },
          ),
          enableHiding: false,
        },
        head(
          'status',
          t('documents.columns.status'),
          ({ row }) => (
            <span className='flex flex-wrap items-center gap-1.5'>
              <InvoiceStatusBadge record={row.original} size='sm' />
              {row.original.onHold === true ? (
                <span
                  data-slot='hold-mark'
                  className='text-xs font-semibold whitespace-nowrap text-muted-foreground'
                >
                  {t('accountingInvoice.holdMark')}
                </span>
              ) : null}
            </span>
          ),
          { fitWidth: 190, minWidth: 150 },
        ),
        head(
          'postingDate',
          t('accountingInvoice.columns.postingDate'),
          ({ row }) => (
            <span className='tabular-nums'>
              {date(textOf(row.original.postingDate))}
            </span>
          ),
          { fitWidth: 120, minWidth: 108, autoHide: 4 },
        ),
        head(
          kind.party,
          t(`${kind.copy}.partyColumn`),
          ({ row }) => (
            <span className='line-clamp-2 max-w-72 break-words whitespace-normal'>
              {partyName(row.original)}
            </span>
          ),
          { fitWidth: 220, minWidth: 160, wrap: true },
        ),
        ...(kind.key === 'purchase'
          ? [
              head(
                'billNo',
                t('accountingInvoice.columns.billNo'),
                ({ row }) => (
                  <span className='truncate'>
                    {textOf(row.original.billNo)}
                  </span>
                ),
                { fitWidth: 140, minWidth: 110, autoHide: 3 },
              ),
            ]
          : []),
        head(
          'dueDate',
          t('accountingInvoice.columns.dueDate'),
          ({ row }) => (
            <span className='tabular-nums'>
              {date(textOf(row.original.dueDate))}
            </span>
          ),
          { fitWidth: 120, minWidth: 108, autoHide: 2 },
        ),
        money('grandTotal', t('accountingInvoice.columns.grandTotal')),
        money('outstandingAmount', t('accountingInvoice.columns.outstandingAmount')),
      ];
    },
    [t, i18n.language, kind, recordHref, date],
  );

  const renderCard = useCallback(
    (
      context: DocumentListContext,
    ): ReturnType<DocumentListView['renderCard']> =>
      function drawCard(row, card) {
        const record = row.original;
        const id = textOf(record[kind.party]);
        const name =
          context.refs?.catalogs?.[kind.partyCatalog]?.[id]?.name ??
          textOf(record[kind.partyName]);
        const owed = textOf(record.outstandingAmount);
        return (
          <div
            data-slot='invoice-card'
            className='relative flex flex-col gap-1.5 rounded-lg border border-border bg-card py-2 pr-1 pl-3 text-sm'
          >
            <div className='flex min-h-11 items-center gap-2'>
              {/* In the title row, so the box centres on the number (it hung above it in the corner slot). */}
              {card.select ? (
                <span className='relative z-10 flex'>{card.select}</span>
              ) : null}
              <RecordLink
                to={{ pathname: recordHref(record), search: context.search }}
                className='tabular-nums after:absolute after:inset-0 after:rounded-lg'
              >
                {textOf(record.number)}
              </RecordLink>
              <InvoiceStatusBadge record={record} size='sm' />
              <span className='relative z-10 ml-auto'>{card.actions}</span>
            </div>
            <span className='pr-2 break-words'>{name}</span>
            <span className='flex flex-wrap items-baseline gap-x-3 gap-y-0.5 pr-2 text-muted-foreground'>
              <span className='tabular-nums'>
                {date(textOf(record.postingDate))}
              </span>
              <span
                className={cn(
                  'ml-auto font-medium text-foreground tabular-nums',
                  Number(textOf(record.grandTotal)) < 0 && 'text-destructive',
                )}
              >
                {formatAmount(textOf(record.grandTotal), i18n.language)}
              </span>
            </span>
            {owed && Number(owed) !== 0 && record.status === 'approved' ? (
              <span className='pr-2 text-[13px] text-muted-foreground'>
                {t('accountingInvoice.owedOn', {
                  amount: formatAmount(owed, i18n.language),
                  date: date(textOf(record.dueDate)),
                })}
              </span>
            ) : null}
          </div>
        );
      },
    [t, i18n.language, kind, recordHref, date],
  );

  const view: DocumentListView = {
    tableId: `accounting.${kind.type}`,
    header: (
      <PageHeader
        title={t(`${kind.copy}.title`)}
        description={t(`${kind.copy}.description`)}
        icon={kind.icon}
        tone={tone}
        primaryAction={
          create
            ? {
                label: t(`${kind.copy}.new`),
                icon: Plus,
                render: <Link to={{ pathname: `${listPath}/new`, search }} />,
              }
            : undefined
        }
      />
    ),
    searchPlaceholder: t(`${kind.copy}.searchPlaceholder`),
    defaultSorting: [{ id: 'postingDate', desc: true }],
    toolbar: (_table, context) => <Chips context={context} />,
    columns,
    // A choice filters by the several values the chips and the filter panel name only when it has its choices:
    // without them the "in" condition of a chip is dropped and the list never changes.
    filterFields: (description, built) =>
      built.map((field) => {
        if (field.name !== 'paymentStatus') return field;
        const choices =
          description.fields.find((item) => item.name === 'paymentStatus')
            ?.options ?? [];
        return {
          ...field,
          options: choices.map((choice) => ({
            value: choice.value,
            label:
              choice.value === 'overdue'
                ? t('accountingInvoice.overdue')
                : t(`accountingInvoice.paymentStatus.${choice.value}`, {
                    defaultValue: choice.value,
                  }),
          })),
        };
      }),
    serverConditions: (conditions) => conditions,
    renderCard,
    emptyState: () => (
      <EmptyState
        icon={kind.icon}
        tone={tone}
        title={t(`${kind.copy}.emptyTitle`)}
        description={
          create ? t(`${kind.copy}.emptyText`) : t('accountingInvoice.noCreate')
        }
        action={
          create ? (
            <Button
              render={<Link to={{ pathname: `${listPath}/new`, search }} />}
              nativeButton={false}
              className='pointer-coarse:min-h-11'
            >
              <Plus aria-hidden />
              {t(`${kind.copy}.new`)}
            </Button>
          ) : undefined
        }
      />
    ),
    noResultsState: (context) => (
      <EmptyState
        variant='filtered'
        icon={kind.icon}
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
    'paymentStatus',
    'postingDate',
    kind.party,
    kind.partyName,
    ...(kind.key === 'purchase' ? ['billNo', 'onHold'] : []),
    'dueDate',
    'grandTotal',
    'outstandingAmount',
    'isReturn',
    'isDebitNote',
    'createdAt',
    'updatedAt',
  ];

  return (
    <DocumentListPage
      key={kind.type}
      type={kind.type}
      columns={names}
      recordHref={recordHref}
      view={view}
    />
  );
}

export function SalesInvoiceListPage(): ReactElement {
  return <InvoiceListPage kind={INVOICE_KINDS.sales} />;
}

export function PurchaseInvoiceListPage(): ReactElement {
  return <InvoiceListPage kind={INVOICE_KINDS.purchase} />;
}
