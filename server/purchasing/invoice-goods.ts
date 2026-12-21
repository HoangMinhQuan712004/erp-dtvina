import type { DatabaseConnection } from '@nocobase/db';

import type { CompanyView } from '../accounting/company.js';
import { importCostOfRow } from '../accounting/import-purchase.js';
import { numberOf, precisionOf, roundTo } from '../accounting/posting-math.js';
import type { PostingLine } from '../accounting/posting-types.js';
import { flag, text } from '../accounting/records.js';
import type { Row } from './shared.js';

/**
 * What a purchase invoice that joins the goods posts (docs/design/mua-hang-fields/dot-2-hoa-don-va-tra-tien.md 4 and the
 * coordinator's decisions). Everything is read from the columns captured at approval (`capture.ts`), so a ledger built
 * again is the same. For each item row, `N` its net amount, `V` the VAT that is cost (decision 11), `I` the import taxes
 * that are cost, `m` the part billed and not received:
 *
 * - received before (a receipt line): Nợ stock and cost accounts of `N(1-m) - provisional` (from `spreadValueChange`);
 * - on its way (`await`): nothing now; the debt is in the payment ledger alone, import taxes wait on 151;
 * - the supplier will correct the invoice: no debt for the goods of `m`;
 * - cause unknown: Nợ 1381 for `m`;
 * - received with the invoice (`updateStock`) and everything else: the row's own account.
 *
 * The payable of the general ledger is the debt less what is on its way and less what the receipt already entered.
 */

export const MISSING_HANDLINGS = [
  'await',
  'supplierAdjusts',
  'unknown',
] as const;
export type MissingHandling = (typeof MISSING_HANDLINGS)[number];

/** One tax of one item row, in the company's currency, signed (a deducted tax is negative). */
export interface TaxShare {
  readonly account: string;
  readonly costCenter: string | null;
  readonly amount: number;
  readonly vat: boolean;
  /** Entered when the goods arrive, not by the invoice. */
  readonly deferred: number;
}

export interface SpreadPart {
  readonly account: string;
  readonly costCenter: string | null;
  readonly amount: number;
}

export function parseList<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];
  if (typeof value !== 'string' || !value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

export interface RowGoods {
  /** Debit (positive) or credit lines that replace the row's one goods line, in the company's currency. */
  readonly goods: readonly SpreadPart[];
  /** The part of the row that waits for its goods, as a share of its quantity: its import taxes wait on 151. */
  readonly awaiting: number;
  /** The row's goods were entered by a receipt: the import taxes that are cost are in `goods`. */
  readonly matched: boolean;
  /** Left out of the debt (`S`), and out of the general ledger's payable only (`W`, `A`), company and invoice currency. */
  readonly notOwed: number;
  readonly notOwedDoc: number;
  readonly onItsWay: number;
  readonly onItsWayDoc: number;
  readonly received: number;
  readonly receivedDoc: number;
  readonly receipt: string | null;
  /** VAT moved out of the tax lines into the cost of the goods, or waiting for the goods: per account. */
  readonly taxAway: readonly SpreadPart[];
}

export interface InvoiceMoney {
  readonly company: CompanyView['defaultCurrency'];
  readonly currency: string;
  readonly rate: number;
  readonly vatDirect: boolean;
  /** 1381 and 151 of the chart. */
  readonly unknownAccount: string | null;
  readonly transitAccount: string | null;
}

export async function accountByNumber(
  tx: DatabaseConnection,
  number: string,
): Promise<string | null> {
  const row = await tx.query
    .selectFrom('accounts')
    .select(['id'])
    .where('accountNumber', '=', number)
    .where('isGroup', '=', false)
    .executeTakeFirst<Row>();
  return row ? String(row.id) : null;
}

/** What one stored item row means for the books. `goodsAccount` and `net` are those the row would post on its own. */
export function rowGoods(
  money: InvoiceMoney,
  header: Row,
  row: Row,
  goodsAccount: string,
  net: number,
): RowGoods {
  const places = precisionOf(money.company);
  const docPlaces = precisionOf(money.currency);
  const round = (value: number) => roundTo(value, places);
  const doc = (value: number) => roundTo(value, docPlaces);
  const shares = parseList<TaxShare>(row.taxShares);
  const qty = numberOf(row.qty);
  const missing = numberOf(row.missingQty);
  const m = qty ? missing / qty : 0;
  const handling = text(row.missingHandling);
  const receipt = text(row.purchaseReceiptItem)
    ? text(row.purchaseReceipt)
    : null;
  const vat = money.vatDirect
    ? round(shares.reduce((sum, one) => sum + (one.vat ? one.amount : 0), 0))
    : 0;
  // Import duty, excise and VAT that may not be deducted: cost of the goods, wherever they are.
  const imported = flag(header.isImport) ? round(importCostOfRow(row)) : 0;
  const netDoc = numberOf(row.netAmount);
  const vatDoc = doc(vat / (money.rate || 1));
  const stocked = flag(header.updateStock) && Boolean(text(row.warehouse));
  const taxAway: SpreadPart[] = [];
  // K57d: the VAT of a fixed asset a receipt took in goes to 1332 with the goods (`capture.ts`), so it leaves the tax lines of 1331.
  // Also an asset row no receipt took in, when `capture.ts` put its VAT in `stockSpread` (deduction method).
  const toAsset =
    flag(row.isFixedAsset) &&
    (Boolean(text(row.purchaseReceiptItem)) ||
      (!money.vatDirect && Boolean(text(row.stockSpread))));
  for (const one of shares) {
    const moved = (money.vatDirect || toAsset) && one.vat ? one.amount : one.deferred;
    if (moved)
      taxAway.push({
        account: one.account,
        costCenter: one.costCenter,
        amount: moved,
      });
  }
  const zero = {
    notOwed: 0,
    notOwedDoc: 0,
    onItsWay: 0,
    onItsWayDoc: 0,
    received: 0,
    receivedDoc: 0,
    awaiting: 0,
    matched: false,
    receipt: null,
    taxAway,
  };
  const centre = text(row.costCenter);
  const own = (account: string, amount: number): SpreadPart[] =>
    round(amount)
      ? [{ account, costCenter: centre, amount: round(amount) }]
      : [];
  // Stocked with the invoice, a service, or anything with nothing to wait for: the row's own account.
  if (stocked || (!receipt && !missing))
    return {
      ...zero,
      goods: [
        ...own(goodsAccount, net + vat + imported),
        ...(toAsset && !receipt ? parseList<SpreadPart>(row.stockSpread) : []),
      ],
    };

  const missingNet = round(net * m);
  const missingVat = round(vat * m);
  const missingImported = round(imported * m);
  const goods: SpreadPart[] = [];
  const out = { ...zero, goods, matched: Boolean(receipt), receipt };
  if (receipt) {
    out.received = numberOf(row.provisionalAmount);
    out.receivedDoc = numberOf(row.provisionalDocAmount);
    // What `spreadValueChange` answered for the difference and the taxes of the received part.
    goods.push(...parseList<SpreadPart>(row.stockSpread));
  }
  if (!missing) return out;
  if (handling === 'await') {
    const tax = money.vatDirect
      ? 0
      : round(shares.reduce((sum, one) => sum + one.deferred, 0));
    out.awaiting = m;
    out.onItsWay = round(missingNet + missingVat + tax);
    out.onItsWayDoc = doc(netDoc * m + vatDoc * m + tax / (money.rate || 1));
    goods.push(...own(money.transitAccount ?? goodsAccount, missingImported));
  } else if (handling === 'supplierAdjusts') {
    out.notOwed = round(missingNet + missingVat);
    out.notOwedDoc = doc(netDoc * m + vatDoc * m);
    // The State was paid on the whole declaration: that stays in the cost.
    if (!receipt) goods.push(...own(goodsAccount, missingImported));
  } else {
    goods.push(
      ...own(
        money.unknownAccount ?? goodsAccount,
        missingNet + missingVat + missingImported,
      ),
    );
  }
  return out;
}

/** Takes the VAT that is cost, or that waits for the goods, out of the tax lines of its account. */
export function reduceTaxLines(
  lines: PostingLine[],
  away: readonly SpreadPart[],
  places: number,
  rate: number,
  docPlaces: number,
): void {
  const left = new Map<string, number>();
  for (const part of away)
    left.set(
      part.account,
      roundTo((left.get(part.account) ?? 0) + part.amount, places),
    );
  // An account may stand on several tax lines: each gives what it holds, and a line left with nothing goes.
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const amount = left.get(line.account) ?? 0;
    if (!amount) continue;
    const held = roundTo((line.debit ?? 0) - (line.credit ?? 0), places);
    const later = lines
      .slice(index + 1)
      .some((other) => other.account === line.account);
    const taken = later && Math.abs(held) < Math.abs(amount) ? held : amount;
    left.set(line.account, roundTo(amount - taken, places));
    const net = roundTo(held - taken, places);
    if (!net) {
      lines.splice(index, 1);
      index -= 1;
      continue;
    }
    const inDoc = roundTo(net / (rate || 1), docPlaces);
    lines[index] = {
      ...line,
      debit: net,
      credit: 0,
      debitInTransactionCurrency: inDoc,
      creditInTransactionCurrency: 0,
    };
  }
}

export async function goodsMoney(
  tx: DatabaseConnection,
  company: CompanyView,
  header: Row,
): Promise<InvoiceMoney> {
  return {
    company: company.defaultCurrency,
    currency: text(header.currency) ?? company.defaultCurrency,
    rate: numberOf(header.conversionRate) || 1,
    vatDirect: flag(header.vatDirect),
    unknownAccount: await accountByNumber(tx, '1381'),
    transitAccount: await accountByNumber(tx, '151'),
  };
}

/**
 * Splits the debt of the invoice between the two books. The payment ledger keeps the whole debt the supplier counts
 * (less what they will correct), moving what a receipt already entered from the receipt to the invoice; the general ledger
 * takes one line for what is left, without what is on its way. Nothing changes when the invoice has neither.
 */
export function splitDebt(
  out: PostingLine[],
  partyLines: readonly PostingLine[],
  rows: readonly RowGoods[],
  partyInDocument: boolean,
  places: number,
): void {
  const sum = (pick: (row: RowGoods) => number) =>
    roundTo(
      rows.reduce((total, row) => total + pick(row), 0),
      places,
    );
  const notOwed = sum((row) => row.notOwed);
  const onItsWay = sum((row) => row.onItsWay);
  const received = sum((row) => row.received);
  const first = partyLines[0];
  if (!first || !(notOwed || onItsWay || received)) return;
  const base = {
    account: first.account,
    partyType: first.partyType,
    party: first.party,
    costCenter: first.costCenter,
    project: first.project,
    dimensions: first.dimensions,
    remarks: first.remarks,
  };
  // The payable is a credit; a debit takes from it.
  const taken = (amount: number, inDoc: number) => ({
    debit: amount,
    debitInTransactionCurrency: inDoc,
    ...(partyInDocument ? { debitInAccountCurrency: inDoc } : {}),
  });
  let total = 0;
  let totalDoc = 0;
  for (const line of partyLines) {
    total += (line.credit ?? 0) - (line.debit ?? 0);
    totalDoc +=
      (line.creditInTransactionCurrency ?? 0) -
      (line.debitInTransactionCurrency ?? 0);
    out[out.indexOf(line)] = { ...line, only: 'subledger' };
  }
  if (notOwed)
    out.push({
      ...base,
      ...taken(
        notOwed,
        sum((row) => row.notOwedDoc),
      ),
      againstVoucherType: first.againstVoucherType,
      againstVoucher: first.againstVoucher,
      only: 'subledger',
    });
  const receipts = new Map<string, { amount: number; inDoc: number }>();
  for (const row of rows) {
    if (!row.receipt) continue;
    const at = receipts.get(row.receipt) ?? { amount: 0, inDoc: 0 };
    at.amount = roundTo(at.amount + row.received, places);
    at.inDoc = roundTo(at.inDoc + row.receivedDoc, 9);
    receipts.set(row.receipt, at);
  }
  for (const [receipt, at] of receipts)
    out.push({
      ...base,
      ...taken(at.amount, at.inDoc),
      againstVoucherType: 'purchaseReceipt',
      againstVoucher: receipt,
      only: 'subledger',
    });
  const owed = roundTo(total - notOwed - onItsWay - received, places);
  const owedDoc = roundTo(
    totalDoc -
      sum((row) => row.notOwedDoc) -
      sum((row) => row.onItsWayDoc) -
      sum((row) => row.receivedDoc),
    9,
  );
  if (owed || owedDoc)
    out.push({
      ...base,
      credit: owed,
      creditInTransactionCurrency: owedDoc,
      ...(partyInDocument ? { creditInAccountCurrency: owedDoc } : {}),
      only: 'gl',
    });
}

/** The goods lines of one row, on the debit side. */
export function goodsLines(
  goods: readonly SpreadPart[],
  money: InvoiceMoney,
  shared: Omit<PostingLine, 'account'>,
): PostingLine[] {
  const docPlaces = precisionOf(money.currency);
  return goods
    .filter((part) => part.amount)
    .map((part) => ({
      ...shared,
      account: part.account,
      debit: part.amount,
      debitInTransactionCurrency: roundTo(
        part.amount / (money.rate || 1),
        docPlaces,
      ),
      costCenter: part.costCenter ?? shared.costCenter,
    }));
}
