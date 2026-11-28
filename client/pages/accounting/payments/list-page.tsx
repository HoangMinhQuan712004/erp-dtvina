import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import { useCallback, type ReactElement } from 'react';
import { cn } from 'cn';
import type { ComponentProps } from 'react';
import { Link } from 'react-router';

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
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { usePageSearch } from '#hooks/use-page-search';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { PAYMENT_ICON, PAYMENT_PATH, PAYMENT_TYPE } from './kinds.js';

type BadgeStatus = ComponentProps<typeof StatusBadge>['status'];

/**
 * The payment entries (docs/design/accounting-ui.md 6): number, status, kind (Thu, Chi, Chuyển nội bộ), date, party, amount, what
 * is not yet allocated and the bank's reference. Two rows of chips filter by status and by kind.
 */

const LIST_PATH = `/accounting${PAYMENT_PATH}`;

interface Chip {
  readonly key: string;
  readonly field: 'status' | 'paymentType';
  readonly values: readonly string[];
}

const STATUS_CHIPS: readonly Chip[] = [
  { key: 'draft', field: 'status', values: ['draft', 'returned'] },
  { key: 'approved', field: 'status', values: ['approved'] },
  { key: 'cancelled', field: 'status', values: ['cancelled'] },
];
const KIND_CHIPS: readonly Chip[] = [
  { key: 'receive', field: 'paymentType', values: ['receive'] },
  { key: 'pay', field: 'paymentType', values: ['pay'] },
  {
    key: 'internalTransfer',
    field: 'paymentType',
    values: ['internalTransfer'],
  },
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
  const draw = (chip: Chip, label: string) => {
    const on = isOn(context.conditions, chip);
    return (
      <Button
        key={`${chip.field}-${chip.key}`}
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
        {label}
      </Button>
    );
  };
  return (
    <div
      data-slot='payment-chips'
      className='flex flex-wrap items-center gap-x-4 gap-y-1.5'
    >
      <div
        role='group'
        aria-label={t('accountingPayment.chips.statusLabel')}
        className='flex flex-wrap items-center gap-1.5'
      >
        {STATUS_CHIPS.map((chip) =>
          draw(chip, t(`accountingPayment.chips.${chip.key}`)),
        )}
      </div>
      <div
        role='group'
        aria-label={t('accountingPayment.chips.kindLabel')}
        className='flex flex-wrap items-center gap-1.5'
      >
        {KIND_CHIPS.map((chip) =>
          draw(chip, t(`accountingPayment.kinds.${chip.key}`)),
        )}
      </div>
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

/** The payment entries, listed with the shared document list; a row opens the entry's drawer over it. */
export function PaymentListPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const search = usePageSearch();
  const date = useDate();
  const create = useDocumentCan(PAYMENT_TYPE, 'create').can;
  const recordHref = useCallback(
    (record: DocumentRecord) => `${LIST_PATH}/${encodeURIComponent(record.id)}`,
    [],
  );

  const columns = useCallback(
    (context: DocumentListContext): ColumnDef<DocumentRecord>[] => {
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
          ({ row }) => {
            const status = textOf(row.original.status);
            return status ? (
              <StatusBadge status={status as BadgeStatus} size='sm'>
                {t(`docs.statuses.${status}`, { defaultValue: status })}
              </StatusBadge>
            ) : null;
          },
          { fitWidth: 130, minWidth: 110 },
        ),
        head(
          'paymentType',
          t('accountingPayment.columns.kind'),
          ({ row }) => (
            <span className='whitespace-nowrap'>
              {t(
                `accountingPayment.kinds.${textOf(row.original.paymentType)}`,
                {
                  defaultValue: '',
                },
              )}
            </span>
          ),
          { fitWidth: 140, minWidth: 110 },
        ),
        head(
          'postingDate',
          t('accountingPayment.columns.postingDate'),
          ({ row }) => (
            <span className='tabular-nums'>
              {date(textOf(row.original.postingDate))}
            </span>
          ),
          { fitWidth: 120, minWidth: 108, autoHide: 4 },
        ),
        head(
          'partyName',
          t('accountingPayment.columns.party'),
          ({ row }) => (
            <span className='line-clamp-2 max-w-72 break-words whitespace-normal'>
              {textOf(row.original.partyName)}
            </span>
          ),
          { fitWidth: 220, minWidth: 160, wrap: true },
        ),
        money('paidAmount', t('accountingPayment.columns.amount')),
        money('unallocatedAmount', t('accountingPayment.columns.unallocated')),
        head(
          'chequeNo',
          t('accountingPayment.columns.chequeNo'),
          ({ row }) => (
            <span className='truncate'>{textOf(row.original.chequeNo)}</span>
          ),
          { fitWidth: 150, minWidth: 110, autoHide: 3 },
        ),
      ];
    },
    [t, i18n.language, recordHref, date],
  );

  const renderCard = useCallback(
    (
      context: DocumentListContext,
    ): ReturnType<DocumentListView['renderCard']> =>
      function drawCard(row, card) {
        const record = row.original;
        const status = textOf(record.status);
        const kind = textOf(record.paymentType);
        const free = textOf(record.unallocatedAmount);
        return (
          <div
            data-slot='payment-card'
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
              {status ? (
                <StatusBadge status={status as BadgeStatus} size='sm'>
                  {t(`docs.statuses.${status}`, { defaultValue: status })}
                </StatusBadge>
              ) : null}
              <span className='relative z-10 ml-auto'>{card.actions}</span>
            </div>
            <span className='pr-2 break-words'>
              {textOf(record.partyName) || t(`accountingPayment.kinds.${kind}`)}
            </span>
            <span className='flex flex-wrap items-baseline gap-x-3 gap-y-0.5 pr-2 text-muted-foreground'>
              <span>
                {t(`accountingPayment.kinds.${kind}`, { defaultValue: '' })}
              </span>
              <span className='tabular-nums'>
                {date(textOf(record.postingDate))}
              </span>
              <span className='ml-auto font-medium text-foreground tabular-nums'>
                {formatAmount(textOf(record.paidAmount), i18n.language)}
              </span>
            </span>
            {free && Number(free) !== 0 && status === 'approved' ? (
              <span className='pr-2 text-[13px] text-muted-foreground'>
                {t('accountingPayment.unallocatedOn', {
                  amount: formatAmount(free, i18n.language),
                })}
              </span>
            ) : null}
          </div>
        );
      },
    [t, i18n.language, recordHref, date],
  );

  const addTo = { pathname: `${LIST_PATH}/new`, search };
  const view: DocumentListView = {
    tableId: `accounting.${PAYMENT_TYPE}`,
    header: (
      <PageHeader
        title={t('accountingPayment.title')}
        description={t('accountingPayment.description')}
        icon={PAYMENT_ICON}
        tone='green'
        primaryAction={
          create
            ? {
                label: t('accountingPayment.new'),
                icon: Plus,
                render: <Link to={addTo} />,
              }
            : undefined
        }
      />
    ),
    searchPlaceholder: t('accountingPayment.searchPlaceholder'),
    defaultSorting: [{ id: 'postingDate', desc: true }],
    toolbar: (_table, context) => <Chips context={context} />,
    columns,
    // A choice filters by the several values the chips name only when it has its choices: without them the "in" condition of
    // a chip is dropped and the list never changes (the same as the invoices' payment status).
    filterFields: (description, built) =>
      built.map((field) => {
        if (field.name !== 'paymentType' && field.name !== 'status')
          return field;
        const choices =
          description.fields.find((item) => item.name === field.name)
            ?.options ?? [];
        return {
          ...field,
          options: choices.map((choice) => ({
            value: choice.value,
            label:
              field.name === 'paymentType'
                ? t(`accountingPayment.kinds.${choice.value}`, {
                    defaultValue: choice.value,
                  })
                : t(`docs.statuses.${choice.value}`, {
                    defaultValue: choice.value,
                  }),
          })),
        };
      }),
    serverConditions: (conditions) => conditions,
    renderCard,
    emptyState: () => (
      <EmptyState
        icon={PAYMENT_ICON}
        tone='green'
        title={t('accountingPayment.emptyTitle')}
        description={
          create
            ? t('accountingPayment.emptyText')
            : t('accountingPayment.noCreate')
        }
        action={
          create ? (
            <Button
              render={<Link to={addTo} />}
              nativeButton={false}
              className='pointer-coarse:min-h-11'
            >
              <Plus aria-hidden />
              {t('accountingPayment.new')}
            </Button>
          ) : undefined
        }
      />
    ),
    noResultsState: (context) => (
      <EmptyState
        variant='filtered'
        icon={PAYMENT_ICON}
        tone='green'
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
    'paymentType',
    'postingDate',
    'party',
    'partyName',
    'paidAmount',
    'unallocatedAmount',
    'chequeNo',
    'createdAt',
    'updatedAt',
  ];

  return (
    <DocumentListPage
      type={PAYMENT_TYPE}
      columns={names}
      recordHref={recordHref}
      view={view}
    />
  );
}
