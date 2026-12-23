import { useTranslation } from '@nocobase/i18n/client';
import { ChevronRight, ReceiptText } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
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
import { dayText } from '#lib/day-text';

import { Button } from '#components/ui/button';
import { ItemHistoryTable } from '../reports/history-parts.js';
import { columnKey, useBuyingReport } from '../reports/model.js';
import { returnPath } from '../return/model.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { formatAmount } from '../../catalogs/form-model.js';
import { ORDER_PATH, PAYMENT_PATH, RECEIPT_PATH } from '../config.js';
import { INVOICE_PATH } from '../invoice/goods-model.js';
import { plainNumber } from '../pay/model.js';
import { useSupplierOverview, type DebtLine } from './model.js';

const HISTORY_PATH = '/purchasing/reports/item-history';

const LINK =
  'font-medium text-primary underline-offset-4 hover:underline pointer-coarse:-my-3.5 pointer-coarse:inline-block pointer-coarse:py-3.5';

const PATHS: Readonly<Record<string, string>> = {
  purchaseInvoice: INVOICE_PATH,
  purchaseReceipt: RECEIPT_PATH,
  purchaseOrder: ORDER_PATH,
  paymentEntry: PAYMENT_PATH,
  // A cost still owed on a receipt opens the receipt.
  buyingCharge: RECEIPT_PATH,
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

/** A return the supplier still owes for opens on the returns screen, not on the invoice one. */
function credit(line: DebtLine): ReactElement {
  return (
    <Link to={returnPath('purchaseInvoice', line.voucherId)} className={LINK}>
      {line.number}
    </Link>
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
  // What the supplier owes back for returns is not money paid ahead of anything: it has its own list.
  const credits = advances.filter(
    (line) => line.voucherType === 'purchaseInvoice',
  );
  const paidAhead = advances.filter(
    (line) => line.voucherType !== 'purchaseInvoice',
  );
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
        name='credits'
        title={t('purchasingPay.credits')}
        lines={credits}
        card={(line) => ({
          title: credit(line),
          more: line.detail,
          side: day(line),
        })}
        columns={[
          {
            key: 'voucher',
            label: t('purchasingReturns.kind'),
            cell: credit,
          },
          {
            key: 'date',
            label: t('purchasingPay.list.date'),
            cell: day,
          },
          {
            key: 'amount',
            label: t('purchasingPay.list.amount'),
            right: true,
            cell: (line) => amount(line.amount),
          },
        ]}
      />
      <Block
        name='advances'
        title={t('purchasingPay.supplierPage.advances')}
        lines={paidAhead}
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

/**
 * "Hàng mua" of a supplier: the same table and the same server answer as the report "Lịch sử giá theo mặt hàng" (reports/), asked for
 * this one supplier, so the two never say different things. A row opens the item's purchases in that report.
 */
export function SupplierGoodsTab({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t } = useTranslation();
  const supplier = String(page.bundle.record.id);
  const overview = useSupplierOverview(supplier).data;
  // Asked only when the server says this person reads it: nothing is fetched to be refused.
  const report = useBuyingReport(
    'itemHistory',
    { supplier },
    { active: overview?.history === true },
  );
  const rows = report.rows;
  if (report.loading && !report.data)
    return <Skeleton className='h-24 w-full' />;
  if (!rows.length)
    return (
      <p className='text-sm text-muted-foreground'>
        {t('purchasingPay.supplierPage.noGoods')}
      </p>
    );
  return (
    <div data-slot='supplier-goods'>
      <ItemHistoryTable
        tableId={`purchasing.supplier.goods`}
        rows={rows}
        months={(report.data?.columns ?? []).map(columnKey)}
        openTo={(row) =>
          overview?.historyLinks
            ? `${HISTORY_PATH}/${encodeURIComponent(String(row.id))}`
            : undefined
        }
        cheaperTo={() => undefined}
      />
      {report.hasMore ? (
        <Button
          type='button'
          variant='ghost'
          onClick={() => void report.loadMore()}
          disabled={report.loadingMore}
        >
          {t('purchasingReports.common.loadMore')}
        </Button>
      ) : null}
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
