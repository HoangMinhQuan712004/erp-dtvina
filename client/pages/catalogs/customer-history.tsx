/**
 * "Hàng bán" and "Chứng từ" of a customer in a project of short forms (`de-bai-man-xem.md`, mock `xem-khach-hang`), each
 * read a page at a time. The money columns are there only when the server sends money.
 */
import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';

import { DocLines, type DocLineColumn } from '#components/document-form';
import { InvoiceStatusBadge } from '#components/accounting-document/payment-status';
import { ShortTable } from '#components/short-form';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';

import { PAYMENT_PATH } from '../sales/receipts/paths.js';
import { PayChip } from '../sales/receipts/status.js';
import { SellingChip } from '../sales/selling/chips.js';
import {
  deliveryShown,
  orderShown,
  quotationShown,
} from '../sales/selling/model.js';
import { INVOICE_PATH } from '../sales/return/model.js';
import {
  DELIVERY_PATH,
  ORDER_PATH,
  QUOTATION_PATH,
} from '../sales/selling/config.js';

const PAGE = 20;

const PATHS: Readonly<Record<string, string>> = {
  quotation: QUOTATION_PATH,
  salesOrder: ORDER_PATH,
  deliveryNote: DELIVERY_PATH,
  salesInvoice: INVOICE_PATH,
  paymentEntry: PAYMENT_PATH,
};

/** The `shortForms.view.types` key of a paper. */
const typeKey = (row: PaperRow): string =>
  row.type === 'salesInvoice'
    ? row.isReturn
      ? 'returnInvoice'
      : 'invoice'
    : row.type === 'deliveryNote'
      ? row.isReturn
        ? 'returnNote'
        : 'delivery'
      : row.type === 'paymentEntry'
        ? row.refund
          ? 'refundPayment'
          : 'receipt'
        : row.type === 'salesOrder'
          ? 'order'
          : 'quotation';

interface SoldRow {
  readonly id: string;
  readonly item: string;
  readonly itemName: string;
  readonly uom: string;
  readonly qty: number;
  readonly lastDate: string | null;
  readonly lastPrice?: number;
  readonly value?: number;
}

interface PaperRow {
  readonly id: string;
  readonly type: string;
  readonly record: string;
  readonly number: string | null;
  readonly date: string | null;
  readonly status: string;
  readonly isReturn: boolean;
  readonly refund: boolean;
  readonly state: Readonly<Record<string, unknown>>;
  readonly amount?: number;
}

/** The chip the paper's own screen shows. */
function PaperStatus({ row }: { readonly row: PaperRow }): ReactElement {
  const record = { ...row.state, status: row.status, isReturn: row.isReturn };
  switch (row.type) {
    case 'quotation':
      return <SellingChip kind='quotation' shown={quotationShown(record)} />;
    case 'salesOrder':
      return <SellingChip kind='order' shown={orderShown(record)} />;
    case 'deliveryNote':
      return <SellingChip kind='delivery' shown={deliveryShown(record)} />;
    case 'salesInvoice':
      return <InvoiceStatusBadge record={record} size='sm' />;
    default:
      return <PayChip status={row.status} refund={row.refund} />;
  }
}

function usePaged<Row>(
  customerId: string,
  part: string,
  scopes: readonly `documents/${string}`[],
) {
  const [limit, setLimit] = useState(PAGE);
  const read = useListData<{ data: { rows: readonly Row[]; total: number } }>(
    `sales/customers/${encodeURIComponent(customerId)}/${part}?limit=${limit}`,
    { keepPreviousData: true, scopes },
  );
  const data = read.data?.data;
  const more =
    data && data.total > data.rows.length && limit < 200
      ? () => setLimit(limit + PAGE)
      : undefined;
  return { data, failed: Boolean(read.error && !read.data), more };
}

function Frame({
  slot,
  failed,
  loading,
  empty,
  more,
  children,
}: {
  readonly slot: string;
  readonly failed: boolean;
  readonly loading: boolean;
  readonly empty: string | undefined;
  readonly more: (() => void) | undefined;
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  if (failed)
    return (
      <p className='py-6 text-center text-13 text-muted-foreground'>
        {t('shortForms.view.historyFailed')}
      </p>
    );
  if (loading) return <Skeleton className='m-4 h-40' />;
  return (
    <div
      data-slot={slot}
      className='@container/doc grid content-start gap-3 py-4'
    >
      {empty ? (
        <p className='py-6 text-center text-13 text-muted-foreground'>
          {empty}
        </p>
      ) : (
        <ShortTable>{children}</ShortTable>
      )}
      {more ? (
        <Button
          variant='outline'
          className='justify-self-center'
          onClick={more}
        >
          {t('shortForms.view.showMore')}
        </Button>
      ) : null}
    </div>
  );
}

export function CustomerGoodsTab({
  customerId,
}: {
  readonly customerId: string;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const { data, failed, more } = usePaged<SoldRow>(customerId, 'soldItems', [
    'documents/salesInvoice',
  ]);
  const number = (value: number): string =>
    new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 6 }).format(
      value,
    );
  const priced = Boolean(data?.rows.some((row) => row.value !== undefined));
  const figure = (
    key: string,
    header: string,
    role: DocLineColumn['role'],
    width: string,
  ): DocLineColumn => ({
    key,
    header,
    role,
    width,
  });
  const columns: DocLineColumn[] = [
    { key: 'item', header: t('shortForms.view.goods'), role: 'name' },
    figure('qty', t('shortForms.view.soldQty'), 'amount', '8rem'),
    figure('uom', t('shortForms.view.unit'), 'text', '6rem'),
    figure('date', t('shortForms.view.lastSold'), 'text', '9rem'),
    ...(priced
      ? [
          figure('price', t('shortForms.view.lastPrice'), 'amount', '9rem'),
          figure('value', t('shortForms.view.soldValue'), 'amount', '10rem'),
        ]
      : []),
  ];
  return (
    <Frame
      slot='customer-goods'
      failed={failed}
      loading={!data}
      empty={data && !data.total ? t('shortForms.view.noSoldGoods') : undefined}
      more={more}
    >
      <DocLines<SoldRow>
        mode='view'
        short
        shortCardLabels
        tableId='customer.soldItems'
        shortCardColumns={priced ? ['qty', 'date', 'value'] : ['qty', 'date']}
        rows={data?.rows ?? []}
        columns={columns}
        renderCell={(row, column) => {
          switch (column.key) {
            case 'item':
              return (
                <Link
                  to={`/stock/items/${encodeURIComponent(row.item)}`}
                  className='font-bold text-primary hover:underline pointer-coarse:py-3'
                >
                  {row.itemName}
                </Link>
              );
            case 'qty':
              return <b>{number(row.qty)}</b>;
            case 'uom':
              return row.uom;
            case 'date':
              return row.lastDate ? dayText(row.lastDate) : '';
            case 'price':
              return number(row.lastPrice ?? 0);
            default:
              return <b>{number(row.value ?? 0)}</b>;
          }
        }}
        rowLabel={(_row, index) => String(index + 1)}
        rowTitle={(row) => row.itemName}
      />
    </Frame>
  );
}

export function CustomerPapersTab({
  customerId,
}: {
  readonly customerId: string;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const { data, failed, more } = usePaged<PaperRow>(customerId, 'papers', [
    'documents/salesOrder',
    'documents/salesInvoice',
    'documents/paymentEntry',
  ]);
  const number = (value: number): string =>
    new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 }).format(
      value,
    );
  const priced = Boolean(data?.rows.some((row) => row.amount !== undefined));
  const figure = (
    key: string,
    header: string,
    role: DocLineColumn['role'],
    width: string,
  ): DocLineColumn => ({
    key,
    header,
    role,
    width,
    cardBare: role === 'text',
  });
  const columns: DocLineColumn[] = [
    { key: 'number', header: t('shortForms.view.paper'), role: 'name' },
    figure('type', t('shortForms.view.paperKind'), 'text', '12rem'),
    figure('date', t('shortForms.view.paperDate'), 'text', '8rem'),
    figure('status', t('shortForms.view.paperStatus'), 'text', '9rem'),
    ...(priced
      ? [figure('amount', t('shortForms.view.paperAmount'), 'amount', '10rem')]
      : []),
  ];
  return (
    <Frame
      slot='customer-papers'
      failed={failed}
      loading={!data}
      empty={data && !data.total ? t('shortForms.view.noPapers') : undefined}
      more={more}
    >
      <DocLines<PaperRow>
        mode='view'
        short
        tableId='customer.papers'
        shortCardColumns={['type', 'date', 'status', 'amount']}
        rows={data?.rows ?? []}
        columns={columns}
        renderCell={(row, column) => {
          switch (column.key) {
            case 'number':
              return (
                <Link
                  to={`${PATHS[row.type]}/${encodeURIComponent(row.record)}`}
                  className='font-bold text-primary hover:underline pointer-coarse:py-3'
                >
                  {row.number ?? row.record}
                </Link>
              );
            case 'type':
              return t(`shortForms.view.types.${typeKey(row)}`);
            case 'date':
              return row.date ? dayText(row.date) : '';
            case 'status':
              return <PaperStatus row={row} />;
            default:
              return <b>{number(row.amount ?? 0)}</b>;
          }
        }}
        rowLabel={(_row, index) => String(index + 1)}
        rowTitle={(row) => row.number ?? row.record}
      />
    </Frame>
  );
}
