import type { DatabaseConnection } from '@nocobase/db';

import { docKey } from '../documents/registry.js';
import { lockEntries } from '../process/progress.js';
import { readCompany } from './company.js';
import {
  approvedReturns,
  storedInvoice,
  storedLines,
  type Row,
} from './invoice-store.js';
import type { InvoiceSpec } from './invoice-types.js';
import {
  JOURNAL_COLLECTION,
  JOURNAL_LINES_COLLECTION,
} from './journal-types.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
import { PAYMENT_COLLECTION } from './payment-types.js';
import { dateText, flag, text } from './records.js';

/**
 * The rate of money paid in advance (TT99 and TT133, docs/design/nhap-khau.md 9.1): the part of the goods (or the revenue) that was
 * paid for before it was received is booked at the rate of the day it was paid, the rest at the invoice's rate, and the part paid
 * in advance makes no exchange difference. Money dated after the invoice was not paid in advance. **Not ERPNext**, which books the whole invoice at one rate.
 *
 * A return gives the goods back at what they were booked for. What it takes off the debt still owed is at the invoice's rate, so
 * the debt closes to nothing; what goes beyond it gives advance money back, at the advance's rate. The two sides differ by an
 * exchange gain or loss.
 *
 * Only the general ledger and the payment ledger change: the receivable or payable line is split, and what that moves is spread
 * over the item rows. The `base_*` columns of the invoice, the taxes and the VAT return stay at the invoice's rate.
 *
 * Everything here is read from what is stored (the invoice, its advance rows, the rate each payment or journal line was booked at),
 * so posting again gives the same lines.
 */

export interface AdvanceRatePart {
  /** The advance row of the invoice (the first one, when two rows name the same payment). */
  readonly rowId: string;
  /** `advanceKey` of the payment or journal line the money comes from. */
  readonly key: string;
  /** In the invoice's currency. */
  readonly amount: number;
  readonly rate: number;
  /** In the company's currency, at `rate`. */
  readonly base: number;
}

export interface AdvanceRateBooking {
  /** The advances taken at another rate than the invoice's. None on a return, which only follows the invoice it returns. */
  readonly parts: readonly AdvanceRatePart[];
  /** What is left of the receivable or payable, at the invoice's rate. */
  readonly rest: { readonly amount: number; readonly base: number };
  /** What the receivable or payable line is worth more (or less) than at the invoice's rate. */
  readonly difference: number;
  /** What each item row is worth more (or less), by the row's id. On an invoice they add up to `difference`. */
  readonly shares: ReadonlyMap<string, number>;
  /** `difference` less the shares: an exchange gain or loss of a return, booked on the side of the item rows. */
  readonly exchange: number;
  /** Of a return: the amount, in its currency, that goes beyond the debt still owed (kept as `advanceRateReturned`). */
  readonly returned?: number;
}

export const advanceKey = (
  type: unknown,
  name: unknown,
  row: unknown,
): string =>
  `${String(type)}:${String(name)}:${type === 'journalEntry' ? (text(row) ?? '') : ''}`;

/** The rate the money of an advance row was booked at, when it stands on the invoice's own account in the invoice's currency. */
async function rateOfAdvance(
  tx: DatabaseConnection,
  spec: InvoiceSpec,
  row: Row,
  account: string,
  currency: string,
  invoiceDate: string | null,
): Promise<number | null> {
  const name = text(row.referenceName);
  if (!name) return null;
  const after = (day: unknown): boolean =>
    Boolean(invoiceDate) && (dateText(day) ?? '') > (invoiceDate as string);
  if (row.referenceType === 'paymentEntry') {
    const payment = await tx.query
      .selectFrom(PAYMENT_COLLECTION)
      .selectAll()
      .where('id', '=', name)
      .executeTakeFirst<Row>();
    const receive = spec.kind === 'sales';
    if (
      !payment ||
      after(payment.postingDate) ||
      text(payment.paymentType) !== (receive ? 'receive' : 'pay') ||
      // Money kept in the party's separate advance account is not on the invoice's account.
      flag(payment.bookAdvancePaymentsInSeparatePartyAccount) ||
      text(receive ? payment.paidFrom : payment.paidTo) !== account ||
      text(
        receive
          ? payment.paidFromAccountCurrency
          : payment.paidToAccountCurrency,
      ) !== currency
    )
      return null;
    return (
      numberOf(
        receive ? payment.sourceExchangeRate : payment.targetExchangeRate,
      ) || null
    );
  }
  const lineId = text(row.referenceRow);
  if (row.referenceType !== 'journalEntry' || !lineId) return null;
  const line = await tx.query
    .selectFrom(JOURNAL_LINES_COLLECTION)
    .select(['account', 'accountCurrency', 'exchangeRate'])
    .where('id', '=', lineId)
    .where('documentId', '=', name)
    .executeTakeFirst<Row>();
  const entry = await tx.query
    .selectFrom(JOURNAL_COLLECTION)
    .select(['postingDate'])
    .where('id', '=', name)
    .executeTakeFirst<Row>();
  if (
    !line ||
    !entry ||
    after(entry.postingDate) ||
    text(line.account) !== account ||
    text(line.accountCurrency) !== currency
  )
    return null;
  return numberOf(line.exchangeRate) || null;
}

/** `difference` over the item rows, in proportion to their value; the last row takes what rounding left. */
function sharesOf(
  items: readonly Row[],
  difference: number,
  precision: number,
): Map<string, number> {
  const valued = items.filter((row) =>
    roundTo(numberOf(row.baseNetAmount), precision),
  );
  const total = valued.reduce(
    (sum, row) => sum + numberOf(row.baseNetAmount),
    0,
  );
  const out = new Map<string, number>();
  if (!total) return out;
  let left = difference;
  for (const [index, row] of valued.entries()) {
    const share =
      index === valued.length - 1
        ? roundTo(left, precision)
        : roundTo(
            (difference * numberOf(row.baseNetAmount)) / total,
            precision,
          );
    left -= share;
    out.set(String(row.id), share);
  }
  return out;
}

const valueOf = (items: readonly Row[]): number =>
  items.reduce((sum, row) => sum + numberOf(row.baseNetAmount), 0);

/**
 * How the invoice is booked because of the rate of its advances, or null when it is booked at its own rate throughout (no advance,
 * the company's currency, or advances at the invoice's rate).
 */
export async function advanceRateBooking(
  tx: DatabaseConnection,
  spec: InvoiceSpec,
  header: Row,
  lines: {
    readonly items: readonly Row[];
    readonly advances: readonly Row[];
  },
): Promise<AdvanceRateBooking | null> {
  const company = await readCompany(tx);
  const currency = text(header.currency) ?? company.defaultCurrency;
  if (
    currency === company.defaultCurrency ||
    (text(header.partyAccountCurrency) ?? currency) !== currency
  )
    return null;
  const precision = precisionOf(company.defaultCurrency);

  if (flag(header.isReturn)) {
    const against = text(header.returnAgainst);
    if (!against) return null;
    const stored = header.advanceRateReturned;
    const first = stored === null || stored === undefined;
    // Two returns of one invoice approved at once must not both read the same debt.
    if (first && header.status === 'approved')
      await lockEntries(tx, [docKey(spec.type, against)]);
    const original = await storedInvoice(tx, spec, against);
    if (!original || flag(original.isReturn)) return null;
    const originalLines = await storedLines(tx, spec, against);
    const booked = await advanceRateBooking(tx, spec, original, originalLines);
    const whole = valueOf(originalLines.items);
    if (!booked || !whole) return null;
    const goods = roundTo(
      (booked.difference * valueOf(lines.items)) / whole,
      precision,
    );
    const shares = sharesOf(lines.items, goods, precision);
    const advanced = booked.parts.reduce((sum, part) => sum + part.amount, 0);
    const advancedBase = booked.parts.reduce((sum, part) => sum + part.base, 0);
    let returned = numberOf(stored);
    if (first) {
      const value = Math.abs(
        numberOf(header.roundedTotal) || numberOf(header.grandTotal),
      );
      const owed = Math.max(0, numberOf(original.outstandingAmount));
      const earlier = (
        await approvedReturns(tx, spec, against, text(header.id))
      ).reduce((sum, row) => sum + numberOf(row.advanceRateReturned), 0);
      returned = roundTo(
        Math.min(Math.max(0, value - owed), Math.max(0, advanced - earlier)),
        precisionOf(currency),
      );
    }
    // The return's total is negative: the advance money it gives back is taken out at its own rate instead of the invoice's.
    const difference =
      returned && advanced
        ? roundTo(
            returned * (numberOf(original.conversionRate) || 1),
            precision,
          ) - roundTo((returned * advancedBase) / advanced, precision)
        : 0;
    const spread = [...shares.values()].reduce((sum, value) => sum + value, 0);
    return {
      parts: [],
      rest: { amount: 0, base: 0 },
      difference,
      shares,
      exchange: roundTo(difference - spread, precision),
      returned,
    };
  }

  if (!lines.advances.length) return null;
  const invoiceRate = numberOf(header.conversionRate) || 1;
  const account = text(header[spec.accountField]);
  if (!account) return null;
  const docPrecision = precisionOf(currency);
  const taken = new Map<
    string,
    { rowId: string; amount: number; rate: number }
  >();
  for (const row of lines.advances) {
    const amount = numberOf(row.allocatedAmount);
    if (!(amount > 0)) continue;
    const rate = await rateOfAdvance(
      tx,
      spec,
      row,
      account,
      currency,
      dateText(header.postingDate),
    );
    if (rate === null || rate === invoiceRate) continue;
    const key = advanceKey(
      row.referenceType,
      row.referenceName,
      row.referenceRow,
    );
    // Rows of one payment are one amount, so the base is rounded once, as the payment's own reference row is.
    const found = taken.get(key);
    if (found) found.amount += amount;
    else taken.set(key, { rowId: String(row.id), amount, rate });
  }
  if (!taken.size) return null;
  const parts = [...taken].map(([key, part]) => {
    const amount = roundTo(part.amount, docPrecision);
    return {
      rowId: part.rowId,
      key,
      amount,
      rate: part.rate,
      base: roundTo(amount * part.rate, precision),
    };
  });
  const rounded = Boolean(numberOf(header.baseRoundingAdjustment));
  const total = roundTo(
    numberOf(rounded ? header.baseRoundedTotal : header.baseGrandTotal),
    precision,
  );
  const docTotal = roundTo(
    numberOf(rounded ? header.roundedTotal : header.grandTotal),
    docPrecision,
  );
  const advanced = parts.reduce((sum, part) => sum + part.amount, 0);
  const restAmount = roundTo(docTotal - advanced, docPrecision);
  const restBase = restAmount
    ? total - roundTo(advanced * invoiceRate, precision)
    : 0;
  const difference = roundTo(
    parts.reduce((sum, part) => sum + part.base, restBase) - total,
    precision,
  );
  const shares = sharesOf(lines.items, difference, precision);
  // With no item row of any value there is nowhere to put the difference: the invoice keeps its one rate.
  if (!total || !shares.size) return null;
  return {
    parts,
    rest: { amount: restAmount, base: roundTo(restBase, precision) },
    difference,
    shares,
    exchange: 0,
  };
}

/**
 * The rate what is left of a return was booked at, from its payment ledger: refunding it at any other would leave the
 * receivable or payable with money in the company's currency and none in the invoice's.
 */
export async function bookedRateOfReturn(
  tx: DatabaseConnection,
  spec: InvoiceSpec,
  record: Row,
): Promise<number | null> {
  if (!numberOf(record.advanceRateReturned)) return null;
  const rows = await tx.query
    .selectFrom('paymentLedgerEntries')
    .select(['amount', 'amountInAccountCurrency'])
    .where('againstVoucherType', '=', spec.type)
    .where('againstVoucherNo', '=', String(record.id))
    .where('delinked', '=', false)
    .execute<Row>();
  const base = rows.reduce((sum, row) => sum + numberOf(row.amount), 0);
  const amount = rows.reduce(
    (sum, row) => sum + numberOf(row.amountInAccountCurrency),
    0,
  );
  return amount ? base / amount : null;
}

/** The same, for an invoice as stored. */
export async function advanceRateBookingOf(
  tx: DatabaseConnection,
  spec: InvoiceSpec,
  invoiceId: string,
): Promise<AdvanceRateBooking | null> {
  const header = await storedInvoice(tx, spec, invoiceId);
  if (!header) return null;
  return advanceRateBooking(
    tx,
    spec,
    header,
    await storedLines(tx, spec, invoiceId),
  );
}
