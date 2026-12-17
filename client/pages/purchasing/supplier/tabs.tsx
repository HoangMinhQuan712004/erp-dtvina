import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ChevronDown, ChevronRight, ReceiptText } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { DENSE_TABLE_CLASS, DenseTableFrame } from '#components/dense-table';
import type { RecordPageContextValue } from '#components/record-page/context';
import { Skeleton } from '#components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { formatAmount } from '../../catalogs/form-model.js';
import { ORDER_PATH, PAYMENT_PATH, RECEIPT_PATH } from '../config.js';
import { INVOICE_PATH } from '../invoice/goods-model.js';
import { plainNumber } from '../pay/model.js';
import { useSupplierOverview, type DebtLine } from './model.js';

const LINK =
  'font-medium text-primary underline-offset-4 hover:underline pointer-coarse:-my-3.5 pointer-coarse:inline-block pointer-coarse:py-3.5';

const PATHS: Readonly<Record<string, string>> = {
  purchaseInvoice: INVOICE_PATH,
  purchaseReceipt: RECEIPT_PATH,
  purchaseOrder: ORDER_PATH,
  paymentEntry: PAYMENT_PATH,
};

function useAmount(): (value: number | null) => string {
  const { i18n } = useTranslation();
  return (value) =>
    value === null ? '' : formatAmount(plainNumber(value), i18n.language);
}

function voucher(line: DebtLine): ReactElement {
  const base = PATHS[line.voucherType];
  return base ? (
    <Link to={`${base}/${encodeURIComponent(line.voucherId)}`} className={LINK}>
      {line.number}
    </Link>
  ) : (
    <span>{line.number}</span>
  );
}

interface Column {
  readonly key: string;
  readonly label: string;
  readonly right?: boolean;
  readonly cell: (line: DebtLine) => ReactNode;
}

/** The day to pay by and how late it is, in the one sentence of a phone card. */
function DueText({ line }: { readonly line: DebtLine }): ReactElement | null {
  const { t } = useTranslation();
  if (!line.dueDate) return null;
  const tail =
    line.overdueDays > 0
      ? t('purchasingPay.overdueDays', { count: line.overdueDays })
      : line.daysLeft !== null && line.daysLeft <= 7
        ? line.daysLeft === 0
          ? t('purchasingPay.dueToday')
          : t('purchasingPay.daysLeft', { count: line.daysLeft })
        : '';
  return (
    <span
      className={cn(
        line.overdueDays > 0
          ? 'text-destructive'
          : tail
            ? 'text-tone-amber-foreground'
            : 'text-muted-foreground',
      )}
    >
      {t('purchasingPay.dueOn', { date: dayText(line.dueDate) })}
      {tail ? `, ${tail}` : ''}
    </span>
  );
}

/** One block of the debt tab: a table, and in a narrow column one card per line. */
function Block({
  name,
  title,
  action,
  lines,
  columns,
  card,
}: {
  /** The two ends of a phone card's lines: what it is and its amount, then what says more about it. */
  readonly card: (line: DebtLine) => {
    readonly title: ReactNode;
    readonly more: ReactNode;
    readonly side?: ReactNode;
  };
  readonly name: string;
  readonly title: string;
  readonly action?: ReactNode;
  readonly lines: readonly DebtLine[];
  readonly columns: readonly Column[];
}): ReactElement | null {
  if (!lines.length) return null;
  return (
    <section data-slot={`debt-${name}`} className='@container/debt grid gap-2'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <h3 className='text-sm font-semibold'>{title}</h3>
        {action}
      </div>
      <DenseTableFrame className='hidden @min-[30rem]/debt:block'>
        <Table className={DENSE_TABLE_CLASS}>
          <TableHeader>
            <TableRow>
              {columns.map((column) => (
                <TableHead
                  key={column.key}
                  className={cn(
                    'bg-muted/50 text-xs! leading-4! text-muted-foreground',
                    column.right && 'text-right',
                  )}
                >
                  {column.label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.map((line) => (
              <TableRow key={line.voucherId}>
                {columns.map((column) => (
                  <TableCell
                    key={column.key}
                    className={cn(
                      'py-1!',
                      column.right && 'text-right font-semibold tabular-nums',
                    )}
                  >
                    {column.cell(line)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </DenseTableFrame>
      <ul className='grid gap-2 @min-[30rem]/debt:hidden'>
        {lines.map((line) => {
          const shown = card(line);
          return (
            <li
              key={line.voucherId}
              className='grid gap-1 rounded-lg border bg-card p-3 text-13'
            >
              <div className='flex justify-between gap-3'>
                <span className='min-w-0 font-semibold break-words'>
                  {shown.title}
                </span>
                <span className='font-semibold whitespace-nowrap tabular-nums'>
                  {columns.at(-1)?.cell(line)}
                </span>
              </div>
              <div className='flex justify-between gap-3'>
                <span className='min-w-0 break-words'>{shown.more}</span>
                {shown.side ? (
                  <span className='whitespace-nowrap text-muted-foreground tabular-nums'>
                    {shown.side}
                  </span>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function SupplierDebtTab({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t } = useTranslation();
  const amount = useAmount();
  const id = String(page.bundle.record.id);
  const { data, failed } = useSupplierOverview(id);
  const bill = useDocumentCan('purchaseInvoice', 'create').can;
  if (failed || (data && !data.debts))
    return (
      <p className='py-6 text-center text-13 text-muted-foreground'>
        {t(
          failed
            ? 'purchasingPay.loadFailed'
            : 'purchasingPay.supplierPage.noDebtRight',
        )}
      </p>
    );
  if (!data?.debts) return <Skeleton className='h-32 w-full' />;
  const { invoices, receipts, advances } = data.debts;
  if (!invoices.length && !receipts.length && !advances.length)
    return (
      <p className='py-6 text-center text-13 text-muted-foreground'>
        {t('purchasingPay.supplierPage.noDebt')}
      </p>
    );
  const due = (line: DebtLine): ReactNode => (
    <span className='grid'>
      <span className='tabular-nums'>
        {line.dueDate ? dayText(line.dueDate) : ''}
      </span>
      {line.overdueDays > 0 ? (
        <span className='text-12 text-destructive'>
          {t('purchasingPay.overdueDays', { count: line.overdueDays })}
        </span>
      ) : line.daysLeft !== null && line.daysLeft <= 7 ? (
        <span className='text-12 text-tone-amber-foreground'>
          {line.daysLeft === 0
            ? t('purchasingPay.dueToday')
            : t('purchasingPay.daysLeft', { count: line.daysLeft })}
        </span>
      ) : null}
    </span>
  );
  const day = (line: DebtLine): string => (line.date ? dayText(line.date) : '');
  return (
    <div data-slot='supplier-debts' className='grid gap-4'>
      <Block
        name='invoices'
        title={t('purchasingPay.supplierPage.invoices')}
        lines={invoices}
        card={(line) => ({
          title: (
            <Link
              to={`${INVOICE_PATH}/${encodeURIComponent(line.voucherId)}`}
              className={LINK}
            >
              {t('purchasingPay.invoiceNamed', {
                number: line.billNo || line.number,
              })}
            </Link>
          ),
          more: <DueText line={line} />,
        })}
        columns={[
          {
            key: 'billNo',
            label: t('purchasingPay.columns.billNo'),
            cell: (line) => (
              <span className='font-semibold'>{line.billNo}</span>
            ),
          },
          {
            key: 'voucher',
            label: t('purchasingPay.columns.voucher'),
            cell: voucher,
          },
          {
            key: 'date',
            label: t('purchasingPay.columns.invoiceDate'),
            cell: day,
          },
          {
            key: 'due',
            label: t('purchasingPay.columns.dueDate'),
            cell: due,
          },
          {
            key: 'amount',
            label: t('purchasingPay.columns.outstanding'),
            right: true,
            cell: (line) => amount(line.amount),
          },
        ]}
      />
      <Block
        name='receipts'
        title={t('purchasingPay.supplierPage.receipts')}
        action={
          bill && receipts.length === 1 ? (
            <Link
              to={`${INVOICE_PATH}/new?receipt=${encodeURIComponent(receipts[0]?.voucherId ?? '')}`}
              className={cn(LINK, 'inline-flex items-center gap-1 text-13')}
            >
              <ReceiptText aria-hidden className='size-3.5' />
              {t('purchasingScreens.invoice.make')}
            </Link>
          ) : null
        }
        lines={receipts}
        card={(line) => ({
          title: voucher(line),
          more: line.detail,
          side: day(line),
        })}
        columns={[
          {
            key: 'voucher',
            label: t('purchasingPay.supplierPage.receipt'),
            cell: voucher,
          },
          {
            key: 'date',
            label: t('purchasingPay.supplierPage.receivedOn'),
            cell: day,
          },
          {
            key: 'detail',
            label: t('purchasingPay.supplierPage.goods'),
            cell: (line) => (
              <span className='whitespace-normal'>{line.detail}</span>
            ),
          },
          {
            key: 'amount',
            label: t('purchasingPay.supplierPage.provisional'),
            right: true,
            cell: (line) => amount(line.amount),
          },
        ]}
      />
      <Block
        name='advances'
        title={t('purchasingPay.supplierPage.advances')}
        lines={advances}
        card={(line) => ({
          title: voucher(line),
          more: line.detail,
          side: day(line),
        })}
        columns={[
          {
            key: 'voucher',
            label: t('purchasingPay.supplierPage.payment'),
            cell: voucher,
          },
          {
            key: 'date',
            label: t('purchasingPay.list.date'),
            cell: day,
          },
          {
            key: 'detail',
            label: t('purchasingPay.supplierPage.forOrder'),
            cell: (line) => line.detail,
          },
          {
            key: 'amount',
            label: t('purchasingPay.list.amount'),
            right: true,
            cell: (line) => amount(line.amount),
          },
        ]}
      />
    </div>
  );
}

interface Item {
  readonly item: string;
  readonly name: string;
  readonly uomName: string | null;
  readonly lastDate: string;
  readonly lastPrice: number | null;
  readonly months: readonly {
    readonly month: string;
    readonly price: number | null;
  }[];
  readonly change: number | null;
  readonly cheaper: {
    readonly name: string;
    readonly price: number;
  } | null;
}

interface Bought {
  readonly date: string;
  readonly qty: number;
  readonly price: number;
  readonly voucherType: string;
  readonly voucherId: string;
  readonly number: string | null;
}

/** Six months of prices as a line; months without a purchase keep the price before. */
function Spark({ months }: { readonly months: Item['months'] }): ReactElement {
  const prices: number[] = [];
  for (const month of months)
    if (month.price !== null) prices.push(month.price);
    else if (prices.length) prices.push(prices[prices.length - 1]);
  if (prices.length < 2) return <span />;
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const points = prices.map((price, index) => [
    4 + (index * 64) / (prices.length - 1),
    high === low ? 11 : 19 - ((price - low) / (high - low)) * 16,
  ]);
  const last = points[points.length - 1];
  return (
    <svg aria-hidden width='72' height='22' className='text-muted-foreground'>
      <polyline
        fill='none'
        stroke='currentColor'
        strokeWidth='1.5'
        points={points.map((point) => point.join(',')).join(' ')}
      />
      <circle cx={last[0]} cy={last[1]} r='3' className='fill-primary' />
    </svg>
  );
}

export function SupplierGoodsTab({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const amount = useAmount();
  const id = encodeURIComponent(String(page.bundle.record.id));
  const read = useListData<{
    data: { total: number; items: readonly Item[] };
  }>(`purchasing/suppliers/${id}/items?pageSize=100`);
  const [history, setHistory] = useState<
    Readonly<Record<string, readonly Bought[]>>
  >({});
  const toggle = async (item: string): Promise<void> => {
    if (history[item]) {
      setHistory((held) => {
        const next = { ...held };
        delete next[item];
        return next;
      });
      return;
    }
    const answer = await api
      .request<{ data: readonly Bought[] }>({
        path: `purchasing/suppliers/${id}/items/${encodeURIComponent(item)}`,
      })
      .catch(() => undefined);
    if (answer) setHistory((held) => ({ ...held, [item]: answer.data }));
  };
  if (read.error)
    return (
      <p className='py-6 text-center text-13 text-muted-foreground'>
        {t('purchasingPay.loadFailed')}
      </p>
    );
  const items = read.data?.data.items;
  if (!items) return <Skeleton className='h-32 w-full' />;
  if (!items.length)
    return (
      <p className='py-6 text-center text-13 text-muted-foreground'>
        {t('purchasingPay.supplierPage.noGoods')}
      </p>
    );
  const percent = new Intl.NumberFormat(i18n.language, {
    maximumFractionDigits: 1,
  });
  const change = (item: Item): ReactElement | null =>
    item.change === null || item.change === 0 ? null : (
      <span
        className={cn(
          'whitespace-nowrap',
          item.change > 0 ? 'text-destructive' : 'text-tone-green-foreground',
        )}
      >
        {t(
          item.change > 0
            ? 'purchasingPay.supplierPage.up'
            : 'purchasingPay.supplierPage.down',
          { percent: percent.format(Math.abs(item.change)) },
        )}
      </span>
    );
  const price = (item: Item): ReactElement | null =>
    item.lastPrice === null ? null : (
      <span className='whitespace-nowrap tabular-nums'>
        <b className='font-semibold'>{amount(item.lastPrice)}</b>{' '}
        <span className='text-muted-foreground'>
          {item.uomName
            ? t('purchasingPay.supplierPage.per', { unit: item.uomName })
            : ''}
        </span>
      </span>
    );
  const toggleButton = (item: Item): ReactElement => (
    <button
      type='button'
      aria-expanded={Boolean(history[item.item])}
      className='flex min-h-6 items-start gap-1 text-left leading-4 font-medium pointer-coarse:min-h-11 pointer-coarse:items-center'
      onClick={() => void toggle(item.item)}
    >
      {history[item.item] ? (
        <ChevronDown aria-hidden className='mt-0.5 size-4 shrink-0' />
      ) : (
        <ChevronRight aria-hidden className='mt-0.5 size-4 shrink-0' />
      )}
      <span className='break-words whitespace-normal'>{item.name}</span>
    </button>
  );
  const bought = (row: Bought): ReactElement => (
    <>
      <Link
        to={`${PATHS[row.voucherType] ?? RECEIPT_PATH}/${encodeURIComponent(row.voucherId)}`}
        className={LINK}
      >
        {row.number}
      </Link>{' '}
      <span className='text-muted-foreground'>{amount(row.qty)}</span>
    </>
  );
  return (
    <div data-slot='supplier-goods' className='@container/goods'>
      <DenseTableFrame className='hidden @min-[38rem]/goods:block'>
        <Table className={DENSE_TABLE_CLASS}>
          <TableHeader>
            <TableRow>
              {(
                [
                  ['item', false],
                  ['lastDate', false],
                  ['lastPrice', true],
                  ['sixMonths', false],
                  ['change', false],
                  ['cheaper', false],
                ] as const
              ).map(([key, right]) => (
                <TableHead
                  key={key}
                  className={cn(
                    'bg-muted/50 text-xs! leading-4! text-muted-foreground',
                    right && 'text-right',
                  )}
                >
                  {t(`purchasingPay.supplierPage.${key}`)}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.flatMap((item) => [
              <TableRow key={item.item}>
                <TableCell className='min-w-36 py-0! whitespace-normal'>
                  {toggleButton(item)}
                </TableCell>
                <TableCell className='tabular-nums'>
                  {dayText(item.lastDate)}
                </TableCell>
                <TableCell className='text-right'>{price(item)}</TableCell>
                <TableCell className='py-1!'>
                  <Spark months={item.months} />
                </TableCell>
                <TableCell>{change(item)}</TableCell>
                <TableCell className='py-1! whitespace-normal'>
                  {item.cheaper ? (
                    <span className='grid'>
                      <span>{item.cheaper.name}</span>
                      <span className='text-12 text-muted-foreground tabular-nums'>
                        {amount(item.cheaper.price)}
                      </span>
                    </span>
                  ) : (
                    <span className='text-muted-foreground'>
                      {t('purchasingPay.supplierPage.none')}
                    </span>
                  )}
                </TableCell>
              </TableRow>,
              ...(history[item.item] ?? []).map((row, index) => (
                <TableRow
                  key={`${item.item}-${row.voucherId}-${index}`}
                  className='bg-muted/30'
                >
                  <TableCell className='pl-8!'>{bought(row)}</TableCell>
                  <TableCell className='tabular-nums'>
                    {dayText(row.date)}
                  </TableCell>
                  <TableCell className='text-right tabular-nums'>
                    {amount(row.price)}
                  </TableCell>
                  <TableCell />
                  <TableCell />
                  <TableCell />
                </TableRow>
              )),
            ])}
          </TableBody>
        </Table>
      </DenseTableFrame>
      <ul className='grid gap-2 @min-[38rem]/goods:hidden'>
        {items.map((item) => (
          <li
            key={item.item}
            className='grid gap-1.5 rounded-lg border bg-card p-3 text-13'
          >
            {toggleButton(item)}
            <div className='flex justify-between gap-3'>
              <span className='text-muted-foreground tabular-nums'>
                {dayText(item.lastDate)}
              </span>
              {price(item)}
            </div>
            <div className='flex items-center justify-between gap-3'>
              <Spark months={item.months} />
              {change(item)}
            </div>
            {item.cheaper ? (
              <div className='text-muted-foreground'>
                {t('purchasingPay.supplierPage.cheaperAt', {
                  name: item.cheaper.name,
                  price: amount(item.cheaper.price),
                })}
              </div>
            ) : null}
            {history[item.item]?.map((row, index) => (
              <div
                key={`${row.voucherId}-${index}`}
                className='flex justify-between gap-3 border-t pt-1.5'
              >
                <span>{bought(row)}</span>
                <span className='text-right tabular-nums'>
                  {dayText(row.date)}
                  <br />
                  {amount(row.price)}
                </span>
              </div>
            ))}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The supplier's documents: how many of each, and the list of them. */
export function SupplierDocumentsTab({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t } = useTranslation();
  const id = String(page.bundle.record.id);
  const { data } = useSupplierOverview(id);
  if (!data) return <Skeleton className='h-32 w-full' />;
  const filter = JSON.stringify([{ field: 'supplier', op: 'eq', value: id }]);
  // The payment list filters by the supplier's name, which is what its "Lọc" shows.
  const paidFilter = JSON.stringify([
    { field: 'supplierName', op: 'eq', value: String(page.bundle.record.name) },
  ]);
  const links = [
    ...(['purchaseOrder', 'purchaseReceipt', 'purchaseInvoice'] as const).map(
      (type) => ({
        type,
        to: `${PATHS[type]}?${new URLSearchParams({ filter }).toString()}`,
      }),
    ),
    {
      type: 'paymentEntry' as const,
      to: `${PAYMENT_PATH}?${new URLSearchParams({ filter: paidFilter }).toString()}`,
    },
  ];
  return (
    <ul
      data-slot='supplier-documents'
      className='grid max-w-md divide-y rounded-lg border'
    >
      {links.map(({ type, to }) => (
        <li key={type}>
          <Link
            to={to}
            className='flex min-h-11 items-center justify-between gap-3 px-3 text-sm hover:bg-hover'
          >
            <span className='min-w-0 flex-1'>
              {t(`purchasingPay.supplierPage.types.${type}`)}
            </span>
            <span className='font-semibold tabular-nums'>
              {data.documents[type]}
            </span>
            <ChevronRight
              aria-hidden
              className='size-4 text-muted-foreground'
            />
          </Link>
        </li>
      ))}
    </ul>
  );
}
