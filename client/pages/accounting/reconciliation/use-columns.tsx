import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { useCallback, useMemo, type ReactElement, type ReactNode } from 'react';

import { formatAmount } from '../../catalogs/form-model.js';
import { COMPANY_CURRENCY } from '#hooks/use-currencies';
import { CostCenterName } from './cost-center-name.js';
import { dateOf, type InvoiceRow, type PaymentRow } from './model.js';

/**
 * The two lists of what is open for the party (docs/design/accounting-fields/so-va-thanh-toan.md, 5.2 and 5.3), as the
 * shared `DataTable`: the checkbox column and "select this page" are the table's own, the columns sort by their heading,
 * and what is ticked comes back through `onPick`. A row shows the document and, under it, what dates it; the amount is
 * the column that never shrinks. The fields that matter less (the due day, the invoice total, the cost centre, the
 * payment's remarks) are columns a person turns on in "Column settings". Under 768px each row is a card with its tick.
 * Not a line editor: nothing in it is typed. What is ticked is counted in the dock, not here.
 */

/** A row in another currency says so: its amount is in it, and it pays or is paid by the same currency only. */
function foreignCurrency(code: string | null | undefined): ReactElement | null {
  return code && code !== COMPANY_CURRENCY ? <span>{code}</span> : null;
}

/** The two lists' columns and their phone cards, made once per language. */
export function useReconColumns(language: string): {
  readonly invoiceColumns: ColumnDef<InvoiceRow>[];
  readonly paymentColumns: ColumnDef<PaymentRow>[];
  readonly invoiceCard: (
    row: InvoiceRow,
    select: ReactNode,
    toggle: () => void,
  ) => ReactElement;
  readonly paymentCard: (
    row: PaymentRow,
    select: ReactNode,
    toggle: () => void,
  ) => ReactElement;
} {
  const { t } = useTranslation();
  const money = useCallback(
    (value: number) => formatAmount(String(value), language),
    [language],
  );
  const c = useCallback(
    (name: string) => t(`accountingReconciliation.columns.${name}`),
    [t],
  );
  const invoiceKind = useCallback(
    (row: InvoiceRow) =>
      t(`accountingReconciliation.invoiceTypes.${row.invoiceType}`, {
        defaultValue: row.invoiceType,
      }),
    [t],
  );
  const sourceText = useCallback(
    (row: PaymentRow) =>
      t(`accountingReconciliation.sources.${row.referenceType}`, {
        defaultValue: row.referenceType,
      }),
    [t],
  );
  return useMemo(() => {
    const invoiceColumns: ColumnDef<InvoiceRow>[] = [
      {
        id: 'document',
        accessorFn: (row) => row.invoiceLabel ?? row.invoiceNumber,
        header: c('document'),
        meta: {
          label: c('document'),
          fitWidth: 170,
          minWidth: 120,
          wrap: true,
        },
        cell: ({ row }) => (
          <span className='flex min-w-0 flex-col'>
            <span className='font-medium tabular-nums'>
              {row.original.invoiceLabel ?? row.original.invoiceNumber}
            </span>
            <span className='flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground'>
              <span className='tabular-nums'>
                {dateOf(row.original.invoiceDate, language)}
              </span>
              <span>{invoiceKind(row.original)}</span>
              {foreignCurrency(row.original.currency)}
            </span>
          </span>
        ),
      },
      {
        id: 'due',
        accessorFn: (row) => row.dueDate ?? '',
        header: c('due'),
        meta: {
          label: c('due'),
          plain: true,
          defaultHidden: true,
          fitWidth: 110,
        },
        cell: ({ row }) => (
          <span className='tabular-nums'>
            {dateOf(row.original.dueDate, language)}
          </span>
        ),
      },
      {
        id: 'total',
        accessorFn: (row) => row.amount,
        header: c('total'),
        meta: {
          label: c('total'),
          align: 'end',
          defaultHidden: true,
          fitWidth: 130,
        },
        cell: ({ row }) => (
          <span className='tabular-nums'>{money(row.original.amount)}</span>
        ),
      },
      {
        id: 'costCenter',
        accessorFn: (row) => row.costCenter ?? '',
        header: c('costCenter'),
        meta: {
          label: c('costCenter'),
          plain: true,
          defaultHidden: true,
          fitWidth: 140,
        },
        cell: ({ row }) => <CostCenterName id={row.original.costCenter} />,
      },
      {
        id: 'outstanding',
        accessorFn: (row) => row.outstandingAmount,
        header: c('outstanding'),
        meta: {
          label: c('outstanding'),
          align: 'end',
          fitWidth: 130,
          minWidth: 118,
        },
        cell: ({ row }) => (
          <span className='tabular-nums'>
            {money(row.original.outstandingAmount)}
          </span>
        ),
      },
    ];
    const paymentColumns: ColumnDef<PaymentRow>[] = [
      {
        id: 'document',
        accessorFn: (row) => row.referenceNumber ?? row.referenceName,
        header: c('document'),
        meta: {
          label: c('document'),
          fitWidth: 200,
          minWidth: 130,
          wrap: true,
        },
        cell: ({ row }) => (
          <span className='flex min-w-0 flex-col'>
            <span className='font-medium tabular-nums'>
              {row.original.referenceNumber ?? row.original.referenceName}
            </span>
            <span className='flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground'>
              <span className='tabular-nums'>
                {dateOf(row.original.postingDate, language)}
              </span>
              <span>{sourceText(row.original)}</span>
              {foreignCurrency(row.original.currency)}
              {row.original.isAdvance ? (
                <span className='rounded-md border px-1.5 text-[11px]'>
                  {t('accountingReconciliation.advance')}
                </span>
              ) : null}
            </span>
          </span>
        ),
      },
      {
        id: 'remarks',
        accessorFn: (row) => row.remarks ?? '',
        header: c('remarks'),
        meta: {
          label: c('remarks'),
          plain: true,
          wrap: true,
          defaultHidden: true,
          fitWidth: 200,
          minWidth: 120,
        },
        cell: ({ row }) => (
          <span className='truncate' title={row.original.remarks ?? undefined}>
            {row.original.remarks}
          </span>
        ),
      },
      {
        id: 'costCenter',
        accessorFn: (row) => row.costCenter ?? '',
        header: c('costCenter'),
        meta: {
          label: c('costCenter'),
          plain: true,
          defaultHidden: true,
          fitWidth: 140,
        },
        cell: ({ row }) => <CostCenterName id={row.original.costCenter} />,
      },
      {
        id: 'unreconciled',
        accessorFn: (row) => row.amount,
        header: c('unreconciled'),
        meta: {
          label: c('unreconciled'),
          align: 'end',
          fitWidth: 130,
          minWidth: 118,
        },
        cell: ({ row }) => (
          <span className='tabular-nums'>{money(row.original.amount)}</span>
        ),
      },
    ];
    // Under 768px a row is a card: the tick, the document and what dates it, the amount at the right.
    const cardClass =
      'flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border bg-card px-3 py-2 text-sm';
    const invoiceCard = (
      row: InvoiceRow,
      select: ReactNode,
      toggle: () => void,
    ): ReactElement => (
      <div data-line-slot='invoice-row' onClick={toggle} className={cardClass}>
        {select}
        <span className='flex min-w-0 flex-1 flex-col'>
          <span className='font-medium tabular-nums'>
            {row.invoiceLabel ?? row.invoiceNumber}
          </span>
          <span className='flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground'>
            <span className='tabular-nums'>
              {dateOf(row.invoiceDate, language)}
            </span>
            <span>{invoiceKind(row)}</span>
            {foreignCurrency(row.currency)}
          </span>
        </span>
        <span className='tabular-nums'>{money(row.outstandingAmount)}</span>
      </div>
    );
    const paymentCard = (
      row: PaymentRow,
      select: ReactNode,
      toggle: () => void,
    ): ReactElement => (
      <div data-line-slot='payment-row' onClick={toggle} className={cardClass}>
        {select}
        <span className='flex min-w-0 flex-1 flex-col'>
          <span className='font-medium tabular-nums'>
            {row.referenceNumber ?? row.referenceName}
          </span>
          <span className='flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground'>
            <span className='tabular-nums'>
              {dateOf(row.postingDate, language)}
            </span>
            <span>{sourceText(row)}</span>
            {foreignCurrency(row.currency)}
            {row.isAdvance ? (
              <span className='rounded-md border px-1.5 text-[11px]'>
                {t('accountingReconciliation.advance')}
              </span>
            ) : null}
          </span>
        </span>
        <span className='tabular-nums'>{money(row.amount)}</span>
      </div>
    );
    return { invoiceColumns, paymentColumns, invoiceCard, paymentCard };
  }, [c, invoiceKind, language, money, sourceText, t]);
}
