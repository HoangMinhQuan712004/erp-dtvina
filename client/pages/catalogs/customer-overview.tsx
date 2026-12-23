/**
 * "Tổng quan" of a customer in a project of short forms (`de-bai-man-xem.md`, mock `xem-khach-hang`): the invoices that still
 * owe, read a page at a time from the receivables list. Who may not see that report gets the words, not the table.
 */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';
import { useState } from 'react';
import { Link } from 'react-router';

import { DocLines, type DocLineColumn } from '#components/document-form';
import { ShortTable } from '#components/short-form';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';

interface OpenRow {
  readonly id: string;
  readonly invoice: string;
  readonly number: string | null;
  readonly postingDate: string | null;
  readonly dueDate: string | null;
  readonly grandTotal: number;
  readonly outstanding: number;
  readonly daysOverdue: number;
  readonly daysLeft: number | null;
}

const PAGE = 20;

export function CustomerOverview({ customerId }: { readonly customerId: string }): ReactElement {
  const { t, i18n } = useTranslation();
  const [limit, setLimit] = useState(PAGE);
  const read = useListData<{ data: { invoices: readonly Omit<OpenRow, 'id'>[]; total: number } }>(
    `sales/receivables?view=invoice&customer=${encodeURIComponent(customerId)}&limit=${limit}`,
    { keepPreviousData: true, scopes: ['documents/salesInvoice', 'documents/paymentEntry'] },
  );
  if (read.error && !read.data)
    return <p className='py-6 text-center text-13 text-muted-foreground'>{t('shortForms.view.noDebtView')}</p>;
  if (!read.data) return <Skeleton className='m-4 h-40' />;
  const { invoices, total } = read.data.data;
  const rows: OpenRow[] = invoices.map((row) => ({ ...row, id: row.invoice }));
  const number = (value: number): string =>
    new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 }).format(value);
  const figure = (key: string, header: string, role: DocLineColumn['role'], width: string): DocLineColumn => ({
    key,
    header,
    role,
    width,
  });
  const columns: DocLineColumn[] = [
    { key: 'invoice', header: t('shortForms.view.invoice'), role: 'name' },
    figure('date', t('shortForms.view.invoiceDate'), 'text', '8rem'),
    figure('due', t('shortForms.view.dueDate'), 'text', '9rem'),
    figure('total', t('shortForms.view.invoiceTotal'), 'amount', '9rem'),
    figure('collected', t('shortForms.view.collected'), 'amount', '8rem'),
    figure('left', t('shortForms.view.stillDue'), 'amount', '9rem'),
  ];
  const cell = (row: OpenRow, column: DocLineColumn): ReactNode => {
    switch (column.key) {
      case 'invoice':
        return (
          <Link
            to={`/sales/sales-invoices/${encodeURIComponent(row.invoice)}`}
            className='font-bold text-primary hover:underline'
          >
            {row.number ?? row.invoice}
          </Link>
        );
      case 'date':
        return row.postingDate ? dayText(row.postingDate) : '';
      case 'due':
        return row.dueDate ? (
          <span className='grid'>
            {dayText(row.dueDate)}
            <small
              className={
                row.daysOverdue > 0 ? 'text-13 font-semibold text-destructive' : 'text-13 text-muted-foreground'
              }
            >
              {row.daysOverdue > 0
                ? t('salesCollect.overdueDays', { count: row.daysOverdue })
                : row.daysLeft !== null
                  ? t('shortForms.view.daysLeft', { count: row.daysLeft })
                  : ''}
            </small>
          </span>
        ) : (
          ''
        );
      case 'total':
        return number(row.grandTotal);
      case 'collected':
        return number(row.grandTotal - row.outstanding);
      case 'left':
        return <b>{number(row.outstanding)}</b>;
      default:
        return '';
    }
  };
  return (
    <div data-slot='customer-overview' className='@container/doc grid content-start gap-3 py-4'>
      <h3 className='flex items-baseline gap-3 text-16 font-bold'>
        {t('shortForms.view.openInvoices')}
        <small className='text-13 font-normal text-muted-foreground'>
          {t('shortForms.view.invoices', { count: total })}
        </small>
      </h3>
      {rows.length ? (
        <ShortTable>
          <DocLines<OpenRow>
            mode='view'
            short
            shortCardLabels
            tableId='customer.openInvoices'
            rows={rows}
            columns={columns}
            renderCell={(row, column) => cell(row, column)}
            rowLabel={(_row, index) => String(index + 1)}
            rowTitle={(row) => row.number ?? row.invoice}
          />
        </ShortTable>
      ) : (
        <p className='py-6 text-center text-13 text-muted-foreground'>{t('shortForms.view.noOpenInvoices')}</p>
      )}
      {total > rows.length && limit < 200 ? (
        <Button variant='outline' className='justify-self-center' onClick={() => setLimit(limit + PAGE)}>
          {t('shortForms.view.showMore')}
        </Button>
      ) : null}
    </div>
  );
}
