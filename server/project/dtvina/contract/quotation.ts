import type { DatabaseConnection } from '@nocobase/db';

import {
  numberOf,
  precisionOf,
  roundTo,
} from '../../../accounting/posting-math.js';
import { dateText, flag, text } from '../../../accounting/records.js';
import { DocumentError } from '../../../documents/values.js';
import type { Figures } from './types.js';

type Row = Record<string, unknown>;

export interface ContractLine extends Row {
  readonly itemId: unknown;
  readonly uom: unknown;
  readonly qty: number;
  readonly rate: number;
  readonly vatPercent: number;
  readonly amount: number;
}

/** What a contract takes from its quotation. */
export interface QuotationTerms {
  readonly number: string;
  readonly date: string | null;
  readonly customerId: string | null;
  readonly customerName: string;
  readonly buyerRep: string | null;
  readonly deliveryAddress: string | null;
  readonly terms: string | null;
  readonly lines: readonly ContractLine[];
  readonly figures: Figures;
}

const READY: readonly unknown[] = ['approved', 'active', 'completed', 'closed'];

/** A quotation a contract may stand on: confirmed and not lost. */
export const isReady = (head: Row): boolean =>
  READY.includes(head.status) && !flag(head.isLost);

const round = (value: number): number => roundTo(value, precisionOf('VND'));

/**
 * The lines, the VAT and the total of a quotation, in đồng. The figures are the quotation's own, never counted again, so the
 * contract says what the customer was quoted and what the order made from the quotation will say. Prices that hold the VAT are
 * written without it, or the table would not add up.
 */
export async function termsOfQuotation(
  tx: DatabaseConnection,
  id: string,
): Promise<QuotationTerms> {
  const rows = (table: string) =>
    tx.query
      .selectFrom(table)
      .selectAll()
      .where('documentId', '=', id)
      .orderBy('sort')
      .execute<Row>();
  const head = await tx.query
    .selectFrom('quotations')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!head)
    throw new DocumentError(
      'SOURCE_NOT_FOUND',
      `Quotation ${id} was not found.`,
      'quotation',
    );
  if (!isReady(head))
    throw new DocumentError(
      'SOURCE_NOT_READY',
      `Quotation ${id} is not approved, or is lost.`,
      'quotation',
    );
  const items = await rows('quotationItems');
  const taxes = await rows('quotationTaxes');
  const vat = new Map<number, number>();
  // `itemRow` is the place of the line in the quotation, counted from 1.
  for (const detail of await rows('quotationItemTaxDetails')) {
    const at = numberOf(detail.itemRow) - 1;
    vat.set(at, (vat.get(at) ?? 0) + numberOf(detail.rate));
  }
  const inside = taxes.some((tax) => flag(tax.includedInPrintRate));
  const lines = items.map((item, index): ContractLine => ({
    itemId: item.itemCode,
    uom: item.uom ?? null,
    qty: numberOf(item.qty),
    rate: numberOf(inside ? item.baseNetRate : item.baseRate),
    vatPercent: vat.get(index) ?? 0,
    amount: numberOf(inside ? item.baseNetAmount : item.baseAmount),
  }));
  const goodsAmount = round(
    numberOf(inside ? head.baseNetTotal : head.baseTotal),
  );
  const taxAmount = round(numberOf(head.baseTotalTaxesAndCharges));
  const totalAmount = round(numberOf(head.baseGrandTotal));
  // A freight or another fixed charge stands among the tax rows and is no VAT.
  const chargesAmount = round(
    taxes
      .filter((tax) => tax.chargeType === 'actual')
      .reduce(
        (sum, tax) => sum + numberOf(tax.baseTaxAmountAfterDiscountAmount),
        0,
      ),
  );
  return {
    number: text(head.number) ?? '',
    date: dateText(head.transactionDate),
    customerId: text(head.customer),
    customerName: text(head.customerName) ?? '',
    buyerRep: text(head.contactPerson),
    deliveryAddress: text(head.shippingAddress) ?? text(head.customerAddress),
    terms: text(head.terms),
    lines,
    figures: {
      goodsAmount,
      // What is left between the goods and the total, so the column adds up whatever the core rounded.
      discountAmount: goodsAmount + taxAmount - totalAmount,
      chargesAmount,
      vatAmount: taxAmount - chargesAmount,
      totalAmount,
    },
  };
}

/** The figures of a contract written by hand: VAT by rate on what the goods of that rate come to. */
export function figuresOf(
  rows: readonly {
    readonly amount?: unknown;
    readonly vatPercent?: unknown;
  }[],
): Figures {
  const byRate = new Map<number, number>();
  for (const row of rows) {
    const rate = numberOf(row.vatPercent);
    byRate.set(rate, (byRate.get(rate) ?? 0) + numberOf(row.amount));
  }
  let goodsAmount = 0;
  let vatAmount = 0;
  for (const [rate, net] of byRate) {
    goodsAmount += net;
    vatAmount += round((net * rate) / 100);
  }
  return {
    goodsAmount,
    discountAmount: 0,
    chargesAmount: 0,
    vatAmount,
    totalAmount: goodsAmount + vatAmount,
  };
}

export const amountOf = (qty: unknown, rate: unknown): number =>
  round(numberOf(qty) * numberOf(rate));
