import { createElement, type ReactNode } from 'react';
import { Link } from 'react-router';

import type { DocLineColumn } from '#components/document-form';
import { useListData } from '#hooks/use-list-data';

import { formatAmount } from '../../catalogs/form-model.js';
import { RECEIPT_PATH } from '../config.js';
import { numberOf } from '../model.js';

export const INVOICE_KEY = 'purchaseInvoice';
export const INVOICE_PATH = '/purchasing/purchase-invoices';

interface Link {
  readonly id: string;
  readonly number: string;
}

export interface GoodsLine {
  readonly id: string;
  readonly mode: 'matched' | 'stocked' | 'awaiting' | 'plain';
  readonly qty: number;
  readonly receivedQty: number;
  readonly missingQty: number;
  readonly awaitingQty: number;
  readonly missingHandling: string | null;
  readonly receipt: Link | null;
  readonly order: Link | null;
  readonly rate?: number;
  /** Null on a row no order stands behind. */
  readonly orderRate?: number | null;
  readonly rateDifference?: number;
}

export type Handling = 'await' | 'supplierAdjusts' | 'unknown';

export interface InvoiceGoods {
  readonly currency: string;
  readonly awaitingAdjustment: boolean;
  readonly notOwed?: number;
  readonly lines: readonly GoodsLine[];
  readonly choices: readonly {
    readonly handling: Handling;
    readonly payable?: number;
  }[];
  /** The deductible tax of a confirmed invoice and how much of it cash payments took away. */
  readonly vatLost?: { readonly vat: number; readonly lost: number };
  readonly cashLoss?: {
    readonly lostVat: number;
    readonly disallowed: number;
    readonly paid: number;
    readonly supplier: string;
    readonly date: string;
  };
}

/** What the server says about the rows of a saved purchase invoice; nothing while there is no record. */
export function useInvoiceGoods(
  id: string | undefined,
): InvoiceGoods | undefined {
  const read = useListData<{ data: InvoiceGoods }>(
    `purchasing/invoices/${encodeURIComponent(id ?? '')}/goods`,
    { active: Boolean(id), scopes: [`documents/${INVOICE_KEY}`] },
  );
  const data = read.data?.data;
  return data?.lines ? data : undefined;
}

/** Goods of this invoice already entered the stock, or wait for it: returning them is not available yet. */
export function touchesStock(goods: InvoiceGoods | undefined): boolean {
  return Boolean(goods?.lines.some((line) => line.mode !== 'plain'));
}

/** Rows with a quantity still on its way. */
export function onTheWay(goods: InvoiceGoods | undefined): GoodsLine[] {
  return (goods?.lines ?? []).filter((line) => numberOf(line.awaitingQty) > 0);
}

/** The columns the rows' chain adds to the item table (mock: "Phiếu nhận", "Giá trên đơn", "Đã nhận", "Chưa về"). */
export function goodsColumns(
  goods: InvoiceGoods | undefined,
  t: (key: string) => string,
): DocLineColumn[] {
  const lines = goods?.lines ?? [];
  const label = (key: string) => t(`purchasingScreens.invoice.columns.${key}`);
  // Only where a receipt and the invoice disagree: goods wholly on the way are said by the block over the table.
  const short = lines.some(
    (line) => line.mode === 'matched' && numberOf(line.missingQty) > 0,
  );
  const receipts = new Set(lines.flatMap((line) => line.receipt?.id ?? []));
  const found: (DocLineColumn | false)[] = [
    // Beside the shortage columns it would squeeze the item names; the page's head names the receipts.
    !short &&
      receipts.size > 0 && {
        key: 'receipt',
        header: label('receipt'),
        role: 'text',
        width: '7rem',
      },
    lines.some((line) => line.orderRate != null) && {
      key: 'orderRate',
      header: label('orderRate'),
      role: 'amount',
      width: '6rem',
    },
    short && {
      key: 'received',
      header: label('received'),
      role: 'amount',
      width: '5rem',
    },
    short && {
      key: 'missing',
      header: label('missing'),
      role: 'amount',
      width: '5rem',
    },
  ];
  return found.filter((column): column is DocLineColumn => column !== false);
}

/** Beside "Đã nhận" the quantity column is what the invoice says ("Hoá đơn ghi"). */
export function nameBilledColumn(
  columns: DocLineColumn[],
  chain: readonly DocLineColumn[],
  t: (key: string) => string,
): void {
  if (!chain.some((column) => column.key === 'received')) return;
  const at = columns.findIndex((column) => column.key === 'qty');
  if (at >= 0)
    columns[at] = {
      ...columns[at],
      header: t('purchasingScreens.invoice.columns.billed'),
    };
}

const GOODS_KEYS = new Set(['receipt', 'orderRate', 'received', 'missing']);

/** The cell of one of those columns; `undefined` for any other column. */
export function goodsCell(
  goods: InvoiceGoods | undefined,
  column: string,
  lineId: string,
  language: string,
  t: (key: string) => string,
): ReactNode | undefined {
  if (!GOODS_KEYS.has(column)) return undefined;
  const line = goods?.lines.find((item) => item.id === lineId);
  if (!line) return null;
  const figure = (value: number) => formatAmount(String(value), language);
  if (column === 'receipt')
    return line.receipt
      ? createElement(
          Link,
          {
            to: `${RECEIPT_PATH}/${encodeURIComponent(line.receipt.id)}`,
            className:
              'relative font-medium text-primary underline-offset-4 hover:underline pointer-coarse:after:absolute pointer-coarse:after:-inset-y-4 pointer-coarse:after:inset-x-0',
          },
          line.receipt.number,
        )
      : null;
  if (column === 'orderRate')
    return line.orderRate == null
      ? null
      : createElement(
          'span',
          { className: 'tabular-nums' },
          figure(line.orderRate),
        );
  const missing = Math.max(
    numberOf(line.missingQty),
    numberOf(line.awaitingQty),
  );
  if (column === 'received')
    return createElement(
      'span',
      { className: 'tabular-nums' },
      figure(Math.max(0, numberOf(line.qty) - missing)),
    );
  return missing > 0
    ? createElement(
        'span',
        { className: 'font-semibold tabular-nums text-destructive' },
        figure(missing),
      )
    : createElement(
        'span',
        { className: 'text-tone-green-foreground' },
        t('purchasingScreens.invoice.columns.enough'),
      );
}
