import { PendingNote } from '#components/pending-note';
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { DENSE_TABLE_CLASS, DenseTableFrame } from '#components/dense-table';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';
import { dayText } from '#lib/day-text';

import { LINK, linePath, useAmountText, type DebtType } from './model.js';

/** A line of either table: an invoice owed, or an order paid ahead. */
export interface PayLine {
  /** What vouchers still being approved already hold of the invoice. */
  readonly pending?: number | undefined;
  readonly id: string;
  /** What kind of debt a line of the invoices table is. */
  readonly type?: DebtType | undefined;
  readonly number: string | null;
  readonly billNo?: string | null;
  /** The invoice's day, or the order's. */
  readonly date: string | null;
  /** The day to pay by, or the day the goods are needed. */
  readonly dueDate: string | null;
  readonly overdueDays?: number;
  readonly daysLeft?: number | null;
  /** Still owed on the invoice; the order's total. */
  readonly figure: number;
  /** What an order has left after what is paid ahead. */
  readonly left?: number;
}

export function Due({ row }: { readonly row: PayLine }): ReactElement {
  const { t } = useTranslation();
  // A line with nothing left to pay (a saved receipt of a debt paid in full) says nothing about a due day (qt-mold, item 15).
  const open = Math.abs(row.left ?? row.figure) > 0;
  const late = open ? (row.overdueDays ?? 0) : 0;
  const soon = open ? row.daysLeft : undefined;
  return (
    <span className='grid'>
      <span className='tabular-nums'>
        {row.dueDate ? dayText(row.dueDate) : ''}
      </span>
      {late > 0 ? (
        <span className='text-12 text-destructive'>
          {t('purchasingPay.overdueDays', { count: late })}
        </span>
      ) : soon !== undefined && soon !== null ? (
        <span
          className={cn(
            'text-12',
            soon <= 7 ? 'text-tone-amber-foreground' : 'text-muted-foreground',
          )}
        >
          {soon === 0
            ? t('purchasingPay.dueToday')
            : t('purchasingPay.daysLeft', { count: soon })}
        </span>
      ) : null}
    </span>
  );
}

/** On a phone the day to pay by and how late it is, in one sentence. */
export function DueLine({
  row,
}: {
  readonly row: PayLine;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!row.dueDate) return null;
  // A line with nothing left to pay (a saved receipt of a debt paid in full) says nothing about a due day (qt-mold, item 15).
  const open = Math.abs(row.left ?? row.figure) > 0;
  const late = open ? (row.overdueDays ?? 0) : 0;
  const soon = open ? row.daysLeft : undefined;
  const tail =
    late > 0
      ? t('purchasingPay.overdueDays', { count: late })
      : soon !== undefined && soon !== null && soon <= 7
        ? soon === 0
          ? t('purchasingPay.dueToday')
          : t('purchasingPay.daysLeft', { count: soon })
        : '';
  return (
    <div
      className={cn(
        late > 0
          ? 'text-destructive'
          : tail
            ? 'text-tone-amber-foreground'
            : 'text-muted-foreground',
      )}
    >
      {t('purchasingPay.dueOn', { date: dayText(row.dueDate) })}
      {tail ? `, ${tail}` : ''}
    </div>
  );
}

/** What a saved payment paid, only read; in a narrow column each line is a card. */
export function PayLines({
  kind,
  rows,
  paid,
  currency,
}: {
  readonly kind: 'invoices' | 'orders';
  readonly rows: readonly PayLine[];
  readonly paid: Readonly<Record<string, string>>;
  /** The currency of the debts when it is not the company's: the money columns say it. */
  readonly currency?: string;
}): ReactElement {
  const { t } = useTranslation();
  const amount = useAmountText();
  const orders = kind === 'orders';
  const link = (row: PayLine, words: ReactNode): ReactNode => {
    const to = linePath(kind, row);
    return to ? (
      <Link to={to} className={LINK}>
        {words}
      </Link>
    ) : (
      words
    );
  };
  const linked = (row: PayLine, words: ReactNode): ReactNode => (
    <>
      {link(row, words)}
      <PendingNote amount={row.pending} />
    </>
  );
  const document = (row: PayLine): ReactNode => linked(row, row.number);
  const payNow = (row: PayLine): ReactNode => (
    <span className='font-medium whitespace-nowrap tabular-nums'>
      {amount(Number(paid[row.id] ?? 0))}
    </span>
  );
  const headers = orders
    ? [
        ['order', false],
        ['orderDate', false],
        ['needDate', false],
        ['orderTotal', true],
        ['payNow', true],
        ['orderLeft', true],
      ]
    : [
        ['billNo', false],
        ['voucher', false],
        ['invoiceDate', false],
        ['dueDate', false],
        ['outstanding', true],
        ['payNow', true],
      ];
  return (
    <div data-slot={`pay-lines-${kind}`} className='@container/lines min-w-0'>
      <DenseTableFrame className='hidden @min-[40rem]/lines:block'>
        <Table className={DENSE_TABLE_CLASS}>
          <TableHeader>
            <TableRow>
              {headers.map(([key, right]) => (
                <TableHead
                  key={String(key)}
                  className={cn(
                    'bg-muted/50 text-xs! leading-4! text-muted-foreground',
                    right && 'text-right',
                  )}
                >
                  {t(`purchasingPay.columns.${String(key)}`)}
                  {currency && right ? ` (${currency})` : ''}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id}>
                {orders ? (
                  <>
                    <TableCell>{document(row)}</TableCell>
                    <TableCell className='tabular-nums'>
                      {row.date ? dayText(row.date) : ''}
                    </TableCell>
                    <TableCell className='tabular-nums'>
                      {row.dueDate ? dayText(row.dueDate) : ''}
                    </TableCell>
                  </>
                ) : (
                  <>
                    <TableCell className='font-semibold tabular-nums'>
                      {row.billNo}
                    </TableCell>
                    <TableCell>{document(row)}</TableCell>
                    <TableCell className='tabular-nums'>
                      {row.date ? dayText(row.date) : ''}
                    </TableCell>
                    <TableCell className='py-1!'>
                      <Due row={row} />
                    </TableCell>
                  </>
                )}
                <TableCell className='text-right tabular-nums'>
                  {amount(row.figure)}
                </TableCell>
                <TableCell className='w-36 py-1! text-right'>
                  {payNow(row)}
                </TableCell>
                {orders ? (
                  <TableCell className='text-right tabular-nums'>
                    {amount(
                      (row.left ?? row.figure) - Number(paid[row.id] ?? 0),
                    )}
                  </TableCell>
                ) : null}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </DenseTableFrame>
      <ul className='grid gap-2 @min-[40rem]/lines:hidden'>
        {rows.map((row) => (
          <li
            key={row.id}
            data-slot='pay-card'
            className='bg-card grid gap-1.5 rounded-lg border p-3 text-13'
          >
            <div className='flex items-center gap-3'>
              <span className='min-w-0 flex-1 font-semibold'>
                {orders || !row.billNo
                  ? document(row)
                  : linked(
                      row,
                      t('purchasingPay.invoiceNamed', { number: row.billNo }),
                    )}
              </span>
              <span className='font-semibold whitespace-nowrap tabular-nums'>
                {amount(row.figure)}
                {currency ? ` ${currency}` : ''}
              </span>
            </div>
            {orders ? (
              row.dueDate ? (
                <div className='text-muted-foreground'>
                  {t('purchasingPay.needOn', { date: dayText(row.dueDate) })}
                </div>
              ) : null
            ) : (
              <DueLine row={row} />
            )}
            <div className='flex items-center justify-between gap-3'>
              <span className='text-muted-foreground'>
                {t('purchasingPay.columns.payNow')}
              </span>
              <span className='w-40 text-right'>{payNow(row)}</span>
            </div>
            {orders ? (
              <div className='flex justify-between gap-3'>
                <span className='text-muted-foreground'>
                  {t('purchasingPay.columns.orderLeft')}
                </span>
                <span className='font-medium whitespace-nowrap tabular-nums'>
                  {amount((row.left ?? row.figure) - Number(paid[row.id] ?? 0))}
                </span>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
