import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import {
  DENSE_TABLE_CLASS,
  DenseTableFrame,
} from '#components/dense-table';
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
import { formatAmount } from '../../catalogs/form-model.js';
import { ORDER_PATH } from '../config.js';
import { plainNumber } from './model.js';

const LINK =
  'font-medium text-primary underline-offset-4 hover:underline pointer-coarse:-my-3 pointer-coarse:inline-block pointer-coarse:py-3';

/** A line of either table: an invoice owed, or an order paid ahead. */
export interface PayLine {
  readonly id: string;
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

export interface PayLinesProps {
  readonly kind: 'invoices' | 'orders';
  readonly rows: readonly PayLine[];
  /** What is paid on each line; a line not ticked has none. */
  readonly paid: Readonly<Record<string, string>>;
  /** Left out, the lines are only read. */
  readonly onTick?: (id: string, amount: string | undefined) => void;
}

export function useAmountText(): (value: number) => string {
  const { i18n } = useTranslation();
  return (value: number) => formatAmount(plainNumber(value), i18n.language);
}

function Due({ row }: { readonly row: PayLine }): ReactElement {
  const { t } = useTranslation();
  const late = row.overdueDays ?? 0;
  const soon = row.daysLeft;
  return (
    <span className='grid'>
      <span className='tabular-nums'>
        {row.dueDate ? dayText(row.dueDate) : ''}
      </span>
      {late > 0 ? (
        <span className='text-12 text-destructive'>
          {t('purchasingPay.overdueDays', { count: late })}
        </span>
      ) : soon !== undefined && soon !== null && soon <= 7 ? (
        <span className='text-12 text-tone-amber-foreground'>
          {soon === 0
            ? t('purchasingPay.dueToday')
            : t('purchasingPay.daysLeft', { count: soon })}
        </span>
      ) : null}
    </span>
  );
}

/** The ticked table of a payment; in a narrow column each line is a card. */
export function PayLines({
  kind,
  rows,
  paid,
  onTick,
}: PayLinesProps): ReactElement {
  const { t } = useTranslation();
  const amount = useAmountText();
  const orders = kind === 'orders';
  const path = (id: string): string =>
    orders
      ? `${ORDER_PATH}/${encodeURIComponent(id)}`
      : `/purchasing/purchase-invoices/${encodeURIComponent(id)}`;
  const document = (row: PayLine): ReactNode => (
    <Link to={path(row.id)} className={LINK}>
      {row.number}
    </Link>
  );
  const name = (row: PayLine): string => row.billNo || row.number || row.id;
  const tickBox = (row: PayLine): ReactElement | null =>
    onTick ? (
      <Checkbox
        checked={paid[row.id] !== undefined}
        aria-label={t('purchasingPay.tickRow', { number: name(row) })}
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
        label={t('purchasingPay.payNowOf', { number: name(row) })}
        placeholder='0'
        onChange={(next) => onTick(row.id, next === '' ? undefined : next)}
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
              {onTick ? <TableHead className='w-10' /> : null}
              {headers.map(([key, right]) => (
                <TableHead
                  key={String(key)}
                  className={cn(
                    'bg-muted/50 text-muted-foreground',
                    right && 'text-right',
                  )}
                >
                  {t(`purchasingPay.columns.${String(key)}`)}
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
              >
                {onTick ? <TableCell>{tickBox(row)}</TableCell> : null}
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
              onTick && paid[row.id] !== undefined && 'bg-muted',
            )}
          >
            <div className='flex items-center gap-3'>
              {tickBox(row)}
              <span className='min-w-0 flex-1 font-semibold'>
                {orders ? document(row) : row.billNo || document(row)}
              </span>
              <span className='font-semibold whitespace-nowrap tabular-nums'>
                {amount(row.figure)}
              </span>
            </div>
            {orders ? (
              row.dueDate ? (
                <div className='text-muted-foreground'>
                  {t('purchasingPay.needOn', { date: dayText(row.dueDate) })}
                </div>
              ) : null
            ) : (
              <div className='flex items-start justify-between gap-3'>
                {row.billNo ? document(row) : <span />}
                <span className='text-right'>
                  <Due row={row} />
                </span>
              </div>
            )}
            <div className='flex items-center justify-between gap-3'>
              <span className='text-muted-foreground'>
                {t('purchasingPay.columns.payNow')}
              </span>
              <span className='w-40 text-right'>{input(row)}</span>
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
