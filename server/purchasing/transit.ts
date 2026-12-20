import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { companyToday } from '../accounting/company-today.js';
import { readCompany } from '../accounting/company.js';
import { withTransaction } from '../accounting/fx-lines.js';
import { numberOf, precisionOf, roundTo } from '../accounting/posting-math.js';
import type { PostingService } from '../accounting/posting.js';
import type { PostingLine } from '../accounting/posting-types.js';
import { dateText, flag, text } from '../accounting/records.js';
import { docKey } from '../documents/registry.js';
import { lockEntries } from '../process/progress.js';
import { accountByNumber, parseList, type TaxShare } from './invoice-goods.js';
import type { Row } from './shared.js';

/**
 * Goods an invoice bills that are not here at the end of a month are entered on 151 (docs/design/mua-hang-fields/
 * dot-2-hoa-don-va-tra-tien.md 4.3): Nợ 151, Nợ 133 / Có 331, dated that month end, in the ledger of the invoice. The
 * general ledger alone takes the debt, which the payment ledger already holds. Every change locks the invoice first and
 * reads what waits again, so two processes never enter a part twice.
 */

const EPSILON = 1e-9;

/** The last day of the month `day` (`YYYY-MM-DD`) is in. */
export function monthEndOf(day: string): string {
  const [year, month] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

/** The last day of the latest month that is over. */
export function lastMonthEnd(today: string = companyToday(new Date())): string {
  const [year, month] = today.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, 0)).toISOString().slice(0, 10);
}

const liveItems = async (
  tx: DatabaseConnection,
  invoiceId: string,
): Promise<Row[]> => {
  const knex = await tx.client<Knex>();
  return await knex('goods_in_transit_items as i')
    .join('goods_in_transit_entries as e', 'e.id', 'i.entry')
    .where('i.purchase_invoice', invoiceId)
    .where('e.status', 'posted')
    .orderBy('e.period_end')
    .orderBy('i.id')
    .select<Row[]>(
      'i.id',
      'i.entry',
      'i.invoice_item as invoiceItem',
      'i.qty',
      'i.consumed_qty as consumedQty',
      'i.amount',
      'i.consumed_amount as consumedAmount',
      'i.tax_amount as taxAmount',
      'i.tax_shares as taxShares',
      'e.period_end as periodEnd',
    );
};

/** What the receipt of a row from an invoice keeps of its approval, in `taxShares` of that row. */
export interface ArrivalRecord {
  /** Tax entered by the receipt: of the goods no month end had entered. */
  readonly taxes: TaxShare[];
  readonly used: TransitUse[];
  /** In the invoice row's unit: all that arrived, and the part that was not on 151. */
  readonly qty: number;
  readonly uncovered: number;
  /** Value of the goods without import taxes, and the import taxes. */
  readonly goods: number;
  readonly imported: number;
}

export interface ArrivalSums {
  readonly goods: number;
  readonly imported: number;
  readonly uncovered: number;
  readonly taxes: readonly TaxShare[];
}

/**
 * What approved receipts took so far of each invoice row. Every part is worked out from what is left, never on its own:
 * parts rounded one by one would leave a đồng on 151, 133 and 331.
 */
export async function arrivedSoFar(
  tx: DatabaseConnection,
  invoiceItems: readonly string[],
  except: string | null,
): Promise<Map<string, ArrivalSums>> {
  const out = new Map<string, ArrivalSums>();
  if (!invoiceItems.length) return out;
  const rows = await tx.query
    .selectFrom('purchaseReceiptItems')
    .select(['documentId', 'purchaseInvoiceItem', 'taxShares', 'invoicedQty'])
    .where('purchaseInvoiceItem', 'in', [...invoiceItems])
    .where('taxShares', 'is not', null)
    .execute<Row>();
  for (const row of rows) {
    // Cancelling a receipt sets its invoiced quantity back to zero.
    if (String(row.documentId) === except || !(numberOf(row.invoicedQty) > 0))
      continue;
    const kept = JSON.parse(String(row.taxShares)) as ArrivalRecord;
    const key = String(row.purchaseInvoiceItem);
    const at = out.get(key);
    out.set(key, {
      goods: (at?.goods ?? 0) + numberOf(kept.goods),
      imported: (at?.imported ?? 0) + numberOf(kept.imported),
      uncovered: (at?.uncovered ?? 0) + numberOf(kept.uncovered),
      taxes: [...(at?.taxes ?? []), ...kept.taxes],
    });
  }
  return out;
}

/** The next `qty` of `total`, after `done` of `whole` took `taken`: the last part takes exactly the rest. */
export function nextPart(
  total: number,
  whole: number,
  done: number,
  qty: number,
  taken: number,
  places: number,
): number {
  if (!(whole > 0)) return 0;
  const upTo = Math.min((done + qty) / whole, 1);
  const part = roundTo(roundTo(total * upTo, places) - taken, places);
  return part * total > 0 ? part : 0;
}

/** The tax of the next `qty` of a row whose goods are partly entered, account by account. */
export function nextTaxes(
  deferred: readonly TaxShare[],
  booked: readonly TaxShare[],
  whole: number,
  done: number,
  qty: number,
  places: number,
): TaxShare[] {
  const same = (a: TaxShare, b: TaxShare) =>
    a.account === b.account && a.costCenter === b.costCenter;
  const totals: TaxShare[] = [];
  for (const one of deferred) {
    const at = totals.findIndex((other) => same(other, one));
    if (at < 0) totals.push({ ...one, amount: one.deferred });
    else
      totals[at] = {
        ...totals[at],
        amount: roundTo(totals[at].amount + one.deferred, places),
      };
  }
  return totals
    .map((one) => ({
      ...one,
      amount: nextPart(
        one.amount,
        whole,
        done,
        qty,
        booked
          .filter((other) => same(other, one))
          .reduce((sum, other) => sum + other.amount, 0),
        places,
      ),
    }))
    .filter((one) => one.amount);
}

/** The tax of a row that a receipt or a month end already entered, and the quantity it is of. */
export async function bookedTax(
  tx: DatabaseConnection,
  invoiceId: string,
  invoiceItem: string,
  arrived: ArrivalSums | undefined,
): Promise<{ qty: number; taxes: TaxShare[] }> {
  const own = (await liveItems(tx, invoiceId)).filter(
    (item) => String(item.invoiceItem) === invoiceItem,
  );
  return {
    qty: own.reduce(
      (sum, item) => sum + numberOf(item.qty),
      arrived?.uncovered ?? 0,
    ),
    taxes: [
      ...(arrived?.taxes ?? []),
      ...own.flatMap((item) => parseList<TaxShare>(item.taxShares)),
    ],
  };
}

/** Nợ 151, Nợ tax / Có 331 of the invoice's supplier; `sign` -1 takes it back. */
async function transitLines(
  tx: DatabaseConnection,
  invoice: Row,
  goods: number,
  taxes: readonly TaxShare[],
  entry: string,
  sign: 1 | -1,
): Promise<PostingLine[]> {
  const company = await readCompany(tx);
  const places = precisionOf(company.defaultCurrency);
  const currency = text(invoice.currency) ?? company.defaultCurrency;
  const rate = numberOf(invoice.conversionRate) || 1;
  const transit = await accountByNumber(tx, '151');
  if (!transit) return [];
  const detail = `hdd:${entry}`;
  const centre = text(invoice.costCenter) ?? company.costCenter;
  const remarks = text(invoice.remarks);
  const out: PostingLine[] = [];
  const debit = (
    account: string,
    amount: number,
    costCenter: string | null,
  ) => {
    if (!amount) return;
    out.push({
      account,
      debit: sign * amount,
      debitInTransactionCurrency: roundTo(
        (sign * amount) / rate,
        precisionOf(currency),
      ),
      costCenter: costCenter ?? centre,
      voucherDetailNo: detail,
      remarks,
    });
  };
  debit(transit, goods, centre);
  for (const one of taxes) debit(one.account, one.amount, one.costCenter);
  const total = roundTo(
    goods + taxes.reduce((sum, one) => sum + one.amount, 0),
    places,
  );
  if (!total) return [];
  const inDoc = roundTo((sign * total) / rate, precisionOf(currency));
  const partyCurrency = text(invoice.partyAccountCurrency) ?? currency;
  out.push({
    account: String(invoice.creditTo),
    credit: sign * total,
    creditInTransactionCurrency: inDoc,
    ...(partyCurrency === currency ? { creditInAccountCurrency: inDoc } : {}),
    accountCurrency: partyCurrency,
    partyType: 'supplier',
    party: String(invoice.supplier),
    againstVoucherType: 'purchaseInvoice',
    againstVoucher: String(invoice.id),
    costCenter: centre,
    voucherDetailNo: detail,
    remarks,
    only: 'gl',
  });
  return out.map((line) =>
    withTransaction(line, currency, rate, precisionOf(currency)),
  );
}

async function nextNumber(
  tx: DatabaseConnection,
  year: number,
): Promise<string> {
  const knex = await tx.client<Knex>();
  // Two processes may both be the first of a year.
  await knex('goods_in_transit_counters')
    .insert({ year, last: 0 })
    .onConflict('year')
    .ignore();
  await knex('goods_in_transit_counters')
    .where({ year })
    .update({ last: knex.raw('?? + 1', ['last']) });
  const row = await knex('goods_in_transit_counters')
    .where({ year })
    .first<Row | undefined>('last');
  return `HDD-${year}-${String(row?.last).padStart(5, '0')}`;
}

/**
 * Enters on 151 what of an invoice still waits at `periodEnd` and no record covers yet. Answers the number of the record
 * it wrote into, or `null` when there was nothing to enter. The closed-period and frozen-date refusals are the posting's.
 */
export async function createTransit(
  tx: DatabaseConnection,
  posting: PostingService,
  invoiceId: string,
  periodEnd: string,
  actorId: string | null,
): Promise<string | null> {
  await lockEntries(tx, [docKey('purchaseInvoice', invoiceId)]);
  const invoice = await tx.query
    .selectFrom('purchaseInvoices')
    .selectAll()
    .where('id', '=', invoiceId)
    .executeTakeFirst<Row>();
  if (!invoice || invoice.status !== 'approved') return null;
  if ((dateText(invoice.postingDate) ?? '') > periodEnd) return null;
  const rows = await tx.query
    .selectFrom('purchaseInvoiceItems')
    .selectAll()
    .where('documentId', '=', invoiceId)
    .orderBy('sort')
    .execute<Row>();
  const places = precisionOf((await readCompany(tx)).defaultCurrency);
  const items = await liveItems(tx, invoiceId);
  const arrived = await arrivedSoFar(
    tx,
    rows
      .filter((row) => numberOf(row.missingQty) > 0)
      .map((row) => String(row.id)),
    null,
  );
  const fresh: {
    row: Row;
    qty: number;
    amount: number;
    taxes: TaxShare[];
  }[] = [];
  for (const row of rows) {
    // Goods received from the order after the invoice joined to it (`order-arrivals.ts`) already took their quantity off.
    const waiting = numberOf(row.awaitingQty);
    const missing = numberOf(row.missingQty);
    if (!(waiting > EPSILON) || !(missing > 0)) continue;
    const own = items.filter(
      (item) => String(item.invoiceItem) === String(row.id),
    );
    const covered = own.reduce(
      (sum, item) => sum + numberOf(item.qty) - numberOf(item.consumedQty),
      0,
    );
    const qty = roundTo(waiting - covered, 9);
    if (!(qty > EPSILON)) continue;
    const before = arrived.get(String(row.id));
    const booked = await bookedTax(tx, invoiceId, String(row.id), before);
    // All that waits is entered, so this is what is left of the row. Under direct VAT the tax is part of the goods;
    // `waitingAmount` holds goods and that part.
    fresh.push({
      row,
      qty,
      amount: roundTo(
        numberOf(row.waitingAmount) -
          (before?.goods ?? 0) -
          own.reduce(
            (sum, item) =>
              sum + numberOf(item.amount) - numberOf(item.consumedAmount),
            0,
          ),
        places,
      ),
      taxes: nextTaxes(
        parseList<TaxShare>(row.taxShares),
        booked.taxes,
        missing,
        missing - qty,
        qty,
        places,
      ),
    });
  }
  if (!fresh.length) return null;
  const knex = await tx.client<Knex>();
  const existing = await knex('goods_in_transit_entries')
    .where({ purchase_invoice: invoiceId, status: 'posted' })
    .whereRaw('?? = ?', ['period_end', periodEnd])
    .first<Row | undefined>('id', 'number');
  const entry = text(existing?.id) ?? randomUUID();
  const number =
    text(existing?.number) ??
    (await nextNumber(tx, Number(periodEnd.slice(0, 4))));
  if (!existing)
    await knex('goods_in_transit_entries').insert({
      id: entry,
      number,
      purchase_invoice: invoiceId,
      period_end: periodEnd,
      status: 'posted',
      cancel_key: '',
      created_at: new Date(),
    });
  await knex('goods_in_transit_items').insert(
    fresh.map((one) => ({
      id: randomUUID(),
      entry,
      purchase_invoice: invoiceId,
      invoice_item: String(one.row.id),
      qty: one.qty,
      consumed_qty: 0,
      amount: one.amount,
      consumed_amount: 0,
      tax_amount: roundTo(
        one.taxes.reduce((sum, tax) => sum + tax.amount, 0),
        places,
      ),
      tax_shares: JSON.stringify(one.taxes),
    })),
  );
  const lines = await transitLines(
    tx,
    invoice,
    roundTo(
      fresh.reduce((sum, one) => sum + one.amount, 0),
      places,
    ),
    fresh.flatMap((one) => one.taxes),
    entry,
    1,
  );
  if (lines.length)
    await posting.postDeferredEntries(tx, {
      type: 'purchaseInvoice',
      id: invoiceId,
      bookingDate: periodEnd,
      lines,
      actorId,
    });
  return number;
}

/**
 * A receipt dated inside a month already entered on 151 ("nhập muộn"): what that month still shows as on its way is taken
 * back, dated the month end, and the receipt is entered as if nothing had been written. The job or the caller enters again
 * whatever still waits.
 */
export async function takeBackTransit(
  tx: DatabaseConnection,
  posting: PostingService,
  invoice: Row,
  receiptDate: string,
  actorId: string | null,
): Promise<string[]> {
  const places = precisionOf((await readCompany(tx)).defaultCurrency);
  const invoiceId = String(invoice.id);
  const items = (await liveItems(tx, invoiceId)).filter(
    (item) =>
      (dateText(item.periodEnd) ?? '') >= receiptDate &&
      numberOf(item.qty) - numberOf(item.consumedQty) > EPSILON,
  );
  const entries = new Map<string, Row[]>();
  for (const item of items)
    entries.set(String(item.entry), [
      ...(entries.get(String(item.entry)) ?? []),
      item,
    ]);
  const knex = await tx.client<Knex>();
  const periods: string[] = [];
  for (const [entry, own] of entries) {
    let goods = 0;
    const taxes: TaxShare[] = [];
    for (const item of own) {
      goods += numberOf(item.amount) - numberOf(item.consumedAmount);
      // The tax of what already came out of 151 stays entered; the rest goes back.
      const stays: TaxShare[] = [];
      for (const one of parseList<TaxShare>(item.taxShares)) {
        const amount = roundTo(
          (one.amount * numberOf(item.consumedQty)) / numberOf(item.qty),
          places,
        );
        if (amount) stays.push({ ...one, amount });
        const back = roundTo(one.amount - amount, places);
        if (back) taxes.push({ ...one, amount: back });
      }
      await knex('goods_in_transit_items')
        .where({ id: String(item.id) })
        .update({
          qty: numberOf(item.consumedQty),
          amount: numberOf(item.consumedAmount),
          tax_shares: JSON.stringify(stays),
          tax_amount: roundTo(
            stays.reduce((sum, one) => sum + one.amount, 0),
            places,
          ),
        });
    }
    const periodEnd = dateText(own[0].periodEnd) ?? '';
    periods.push(periodEnd);
    const lines = await transitLines(
      tx,
      invoice,
      roundTo(goods, places),
      taxes,
      entry,
      -1,
    );
    if (lines.length)
      await posting.postDeferredEntries(tx, {
        type: 'purchaseInvoice',
        id: invoiceId,
        bookingDate: periodEnd,
        lines,
        actorId,
      });
    const rest = await knex('goods_in_transit_items')
      .where({ entry })
      .where('qty', '>', 0)
      .first<Row | undefined>('id');
    if (!rest)
      await knex('goods_in_transit_entries')
        .where({ id: entry })
        .update({ status: 'cancelled', cancel_key: entry });
  }
  return periods;
}

export interface TransitUse {
  readonly item: string;
  readonly qty: number;
  readonly amount: number;
}

/** Takes up to `qty` (in the invoice row's unit) out of what is on 151 for a row: what a receipt credits 151 with. */
export async function consumeTransit(
  tx: DatabaseConnection,
  invoiceId: string,
  invoiceItem: string,
  qty: number,
): Promise<{ qty: number; amount: number; used: TransitUse[] }> {
  const places = precisionOf((await readCompany(tx)).defaultCurrency);
  const knex = await tx.client<Knex>();
  let left = qty;
  let amount = 0;
  const used: TransitUse[] = [];
  for (const item of await liveItems(tx, invoiceId)) {
    if (String(item.invoiceItem) !== invoiceItem || !(left > EPSILON)) continue;
    const free = numberOf(item.qty) - numberOf(item.consumedQty);
    if (!(free > EPSILON)) continue;
    const take = Math.min(left, free);
    const value =
      take >= free - EPSILON
        ? roundTo(numberOf(item.amount) - numberOf(item.consumedAmount), places)
        : nextPart(
            numberOf(item.amount),
            numberOf(item.qty),
            numberOf(item.consumedQty),
            take,
            numberOf(item.consumedAmount),
            places,
          );
    await knex('goods_in_transit_items')
      .where({ id: String(item.id) })
      .update({
        consumed_qty: roundTo(numberOf(item.consumedQty) + take, 9),
        consumed_amount: roundTo(numberOf(item.consumedAmount) + value, places),
      });
    left -= take;
    amount += value;
    used.push({ item: String(item.id), qty: take, amount: value });
  }
  return { qty: roundTo(qty - left, 9), amount: roundTo(amount, places), used };
}

/** The receipt that consumed is cancelled. */
export async function giveBackTransit(
  tx: DatabaseConnection,
  used: readonly TransitUse[],
): Promise<void> {
  const knex = await tx.client<Knex>();
  for (const one of used) {
    const row = await knex('goods_in_transit_items')
      .where({ id: one.item })
      .first<Row | undefined>('consumed_qty', 'consumed_amount');
    if (!row) continue;
    await knex('goods_in_transit_items')
      .where({ id: one.item })
      .update({
        consumed_qty: roundTo(numberOf(row.consumed_qty) - one.qty, 9),
        consumed_amount: roundTo(numberOf(row.consumed_amount) - one.amount, 9),
      });
  }
}

/** The invoice is cancelled: its entries are reversed with it; its records close. */
export async function closeTransit(
  tx: DatabaseConnection,
  invoiceId: string,
): Promise<void> {
  const knex = await tx.client<Knex>();
  const rows = await knex('goods_in_transit_entries')
    .where({ purchase_invoice: invoiceId, status: 'posted' })
    .select<Row[]>('id');
  for (const row of rows)
    await knex('goods_in_transit_entries')
      .where({ id: row.id })
      .update({ status: 'cancelled', cancel_key: row.id });
}

/** Invoices with goods still on their way at the latest month end. */
export async function waitingInvoices(
  connection: DatabaseConnection,
  periodEnd: string,
): Promise<string[]> {
  const rows = await connection.query
    .selectFrom('purchaseInvoiceItems')
    .innerJoin(
      'purchaseInvoices',
      'purchaseInvoices.id',
      'purchaseInvoiceItems.documentId',
    )
    .select([
      'purchaseInvoices.id as id',
      'purchaseInvoices.isReturn as isReturn',
    ])
    .where('purchaseInvoiceItems.awaitingQty', '>', 0)
    .where('purchaseInvoices.status', '=', 'approved')
    .where('purchaseInvoices.postingDate', '<=', periodEnd)
    .execute<Row>();
  return [
    ...new Set(
      rows.filter((row) => !flag(row.isReturn)).map((row) => String(row.id)),
    ),
  ];
}

/**
 * The daily job: each invoice in its own transaction. A refusal (a closed period, the frozen date) is collected for the
 * caller to tell someone; no date is moved.
 */
export async function runTransit(
  connection: DatabaseConnection,
  posting: PostingService,
  periodEnd: string = lastMonthEnd(),
): Promise<{
  readonly made: string[];
  readonly refused: { invoice: string; error: unknown }[];
}> {
  const made: string[] = [];
  const refused: { invoice: string; error: unknown }[] = [];
  for (const invoice of await waitingInvoices(connection, periodEnd)) {
    try {
      const number = await connection.transaction((tx: DatabaseConnection) =>
        createTransit(tx, posting, invoice, periodEnd, null),
      );
      if (number) made.push(number);
    } catch (error) {
      refused.push({ invoice, error });
    }
  }
  return { made, refused };
}
