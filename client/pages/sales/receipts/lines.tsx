import { PendingNote } from '#components/pending-note';
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { DENSE_TABLE_CLASS, DenseTableFrame } from '#components/dense-table';
import { Checkbox } from '#components/ui/checkbox';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';
import { dayText } from '#lib/day-text';

import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { ORDER_PATH } from '../selling/config.js';
import { INVOICE_PATH } from '../return/model.js';
import { plainNumber, useAmountText, type DebtType } from './model.js';

const LINK =
  'font-medium text-primary underline-offset-4 hover:underline pointer-coarse:-my-3.5 pointer-coarse:inline-block pointer-coarse:py-3.5';

/** A line of either table: an invoice owed, or an order paid ahead. */
export interface PayLine {
  /** What vouchers still being approved already hold of the invoice. */
  readonly pending?: number | undefined;
  readonly id: string;
  /** What kind of debt a line of the invoices table is. */
  readonly type?: DebtType | undefined;
  readonly number: string | null;
  readonly einvoiceNumber?: string | null;
  /** The order a return to pay back was sold on. */
  readonly order?: { readonly id: string; readonly number: string | null };
  /** The invoice's day, or the order's. */
  readonly date: string | null;
  /** The day to pay by, or the day the goods are needed. */
  readonly dueDate: string | null;
  readonly daysOverdue?: number;
  readonly daysLeft?: number | null;
  /** Still owed on the invoice; the order's total. */
  readonly figure: number;
  /** What an order has left after what is paid ahead. */
  readonly left?: number;
}

export interface PayLinesProps {
  readonly kind: 'invoices' | 'orders';
  /** The lines are returns paid back: the money columns say so. */
  readonly refund?: boolean;
  readonly rows: readonly PayLine[];
  /** What is paid on each line; a line not ticked has none. */
  readonly paid: Readonly<Record<string, string>>;
  /** Left out, the lines are only read. */
  readonly onTick?: (id: string, amount: string | undefined) => void;
  /** The currency of the debts when it is not the company's: the money columns say it. */
  readonly currency?: string;
}

export function Due({
  row,
  always,
}: {
  readonly row: PayLine;
  /** The short form says the days left of a debt not yet close too, quietly. */
  readonly always?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  // A line with nothing left to pay (a saved receipt of a debt paid in full) says nothing about a due day (qt-mold, item 15).
  const open = Math.abs(row.left ?? row.figure) > 0;
  const late = open ? (row.daysOverdue ?? 0) : 0;
  const soon = open ? row.daysLeft : undefined;
  return (
    <span className='grid'>
      <span className='tabular-nums'>
        {row.dueDate ? dayText(row.dueDate) : ''}
      </span>
      {late > 0 ? (
        <span className='text-12 text-destructive'>
          {t('salesCollect.overdueDays', { count: late })}
        </span>
      ) : soon !== undefined && soon !== null && soon <= 7 ? (
        <span className='text-12 text-tone-amber-foreground'>
          {soon === 0
            ? t('salesCollect.dueToday')
            : t('salesCollect.daysLeft', { count: soon })}
        </span>
      ) : always && soon !== undefined && soon !== null && soon > 7 ? (
        <span className='text-12 text-muted-foreground'>
          {t('salesCollect.daysLeft', { count: soon })}
        </span>
      ) : null}
    </span>
  );
}

/** On a phone the day to pay by and how late it is, in one sentence. */
export function DueLine({ row }: { readonly row: PayLine }): ReactElement | null {
  const { t } = useTranslation();
  if (!row.dueDate) return null;
  // A line with nothing left to pay (a saved receipt of a debt paid in full) says nothing about a due day (qt-mold, item 15).
  const open = Math.abs(row.left ?? row.figure) > 0;
  const late = open ? (row.daysOverdue ?? 0) : 0;
  const soon = open ? row.daysLeft : undefined;
  const tail =
    late > 0
      ? t('salesCollect.overdueDays', { count: late })
      : soon !== undefined && soon !== null && soon <= 7
        ? soon === 0
          ? t('salesCollect.dueToday')
          : t('salesCollect.daysLeft', { count: soon })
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
      {t('salesCollect.dueOn', { date: dayText(row.dueDate) })}
      {tail ? `, ${tail}` : ''}
    </div>
  );
}

/** The ticked table of a payment; in a narrow column each line is a card. */
export function PayLines({
  kind,
  refund,
  rows,
  paid,
  onTick,
  currency,
}: PayLinesProps): ReactElement {
  const { t } = useTranslation();
  const amount = useAmountText();
  const orders = kind === 'orders';
  const path = (row: PayLine): string => {
    const id = encodeURIComponent(row.id);
    return orders ? `${ORDER_PATH}/${id}` : `${INVOICE_PATH}/${id}`;
  };
  const link = (row: PayLine, words: ReactNode): ReactNode => {
    return (
      <Link to={path(row)} className={LINK}>
        {words}
      </Link>
    );
  };
  const linked = (row: PayLine, words: ReactNode): ReactNode => (
    <>
      {link(row, words)}
      <PendingNote amount={row.pending} />
    </>
  );
  const document = (row: PayLine): ReactNode => linked(row, row.number);
  const name = (row: PayLine): string =>
    row.einvoiceNumber || row.number || row.id;
  const tickBox = (row: PayLine): ReactElement | null =>
    onTick ? (
      <Checkbox
        checked={paid[row.id] !== undefined}
        aria-label={t('salesCollect.tickRow', { number: name(row) })}
        onCheckedChange={(next) =>
          onTick(
            row.id,
            next
              ? plainNumber(orders ? (row.left ?? row.figure) : row.figure)
              : undefined,
          )
        }
      />
    ) : null;
  const input = (row: PayLine): ReactNode =>
    onTick ? (
      <NumberCell
        value={paid[row.id] ?? ''}
        unit='money'
        label={t('salesCollect.payNowOf', { number: name(row) })}
        placeholder='0'
        onChange={(next) => onTick(row.id, Number(next) > 0 ? next : undefined)}
        className='bg-background'
      />
    ) : (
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
        ['voucher', false],
        ['einvoiceNumber', false],
        ['invoiceDate', false],
        ['dueDate', false],
        [refund ? 'refundLeft' : 'outstanding', true],
        [refund ? 'refundNow' : 'payNow', true],
      ];
  return (
    <div data-slot={`pay-lines-${kind}`} className='@container/lines min-w-0'>
      <DenseTableFrame className='hidden @min-[40rem]/lines:block'>
        <Table className={DENSE_TABLE_CLASS}>
          <TableHeader>
            <TableRow>
              {onTick ? (
                <TableHead className='w-11 px-3! text-xs! leading-4!' />
              ) : null}
              {headers.map(([key, right]) => (
                <TableHead
                  key={String(key)}
                  className={cn(
                    'bg-muted/50 text-xs! leading-4! text-muted-foreground',
                    right && 'text-right',
                  )}
                >
                  {t(`salesCollect.columns.${String(key)}`)}
                  {currency && right ? ` (${currency})` : ''}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow
                key={row.id}
                data-state={
                  onTick && paid[row.id] !== undefined ? 'selected' : undefined
                }
                className='data-[state=selected]:bg-tone-blue-surface/50!'
              >
                {onTick ? (
                  <TableCell className='px-3!'>{tickBox(row)}</TableCell>
                ) : null}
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
                    <TableCell>{document(row)}</TableCell>
                    <TableCell className='font-semibold tabular-nums'>
                      {row.einvoiceNumber}
                    </TableCell>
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
                  {input(row)}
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
            className={cn(
              'bg-card grid gap-1.5 rounded-lg border p-3 text-13',
              onTick &&
                paid[row.id] !== undefined &&
                'border-primary bg-tone-blue-surface/50',
            )}
          >
            <div className='flex items-center gap-3'>
              {tickBox(row)}
              <span className='min-w-0 flex-1 font-semibold'>
                {orders || !row.einvoiceNumber
                  ? document(row)
                  : linked(
                      row,
                      t('salesCollect.invoiceNamed', {
                        number: row.einvoiceNumber,
                      }),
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
                  {t('salesCollect.needOn', { date: dayText(row.dueDate) })}
                </div>
              ) : null
            ) : (
              <DueLine row={row} />
            )}
            <div className='flex items-center justify-between gap-3'>
              <span className='text-muted-foreground'>
                {t(`salesCollect.columns.${refund ? 'refundNow' : 'payNow'}`)}
              </span>
              <span className='w-40 text-right'>{input(row)}</span>
            </div>
            {orders ? (
              <div className='flex justify-between gap-3'>
                <span className='text-muted-foreground'>
                  {t('salesCollect.columns.orderLeft')}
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
