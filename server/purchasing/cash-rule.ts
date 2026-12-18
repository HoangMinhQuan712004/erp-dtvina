import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { readCompany } from '../accounting/company.js';
import { numberOf, precisionOf, roundTo } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import { inChunks } from './payables.js';
import type { Row } from './shared.js';

/**
 * Paying a purchase of 5,000,000 or more in cash (docs/design/mua-hang.md 3.7 and the case table at the end of
 * docs/design/mua-hang-fields/dot-2-hoa-don-va-tra-tien.md): the VAT of the part paid in cash may no longer be deducted and
 * that part is not a deductible expense. Invoices of one supplier with the same invoice date count together. This file
 * only reads and works out; `cash-loss.ts` writes.
 */

export const CASH_LIMIT = 5_000_000;

/** Money that would leave the cash now, before it is written: the warning asks about it. */
export interface PlannedCash {
  readonly invoiceId: string;
  /** In the currency of the debt, discount left out. */
  readonly amount: number;
  readonly date: string;
}

/** A cost still owed that cash would pay now: no invoice, so no VAT, only the expense. */
export interface PlannedCost {
  readonly number: string;
  readonly amount: number;
  /** What was booked as owed on it. */
  readonly total: number;
  readonly date: string;
}

export interface CashLoss {
  readonly invoiceId: string;
  /** Empty for an invoice paid at once; `planned` for money not written yet. */
  readonly paymentId: string;
  readonly date: string;
  /** Company currency: the expense that is no longer deductible. */
  readonly amount: number;
  readonly lostVat: number;
}

export interface InvoiceCash {
  readonly invoice: Row;
  /** The deductible VAT of each row of the invoice, company currency. */
  readonly vatByRow: ReadonlyMap<string, number>;
  /** The tax accounts that VAT stands on, with what each holds. */
  readonly vatAccounts: readonly {
    readonly account: string;
    readonly costCenter: string | null;
    readonly amount: number;
  }[];
  readonly losses: readonly CashLoss[];
}

/** The invoices of the supplier that a cash payment could take something from, or already did. */
export async function cashCandidates(
  tx: DatabaseConnection,
  supplier: string,
): Promise<string[]> {
  const knex = await tx.client<Knex>();
  const paid: Row[] = await knex('payment_entry_references as r')
    .join('payment_entries as p', 'p.id', 'r.document_id')
    .join('purchase_invoices as i', 'i.id', 'r.reference_name')
    .where('r.reference_doctype', 'purchaseInvoice')
    .where('i.supplier', supplier)
    .where('p.status', 'approved')
    .where('p.payment_type', 'pay')
    .where('p.paid_from_account_type', 'cash')
    .distinct('i.id as id');
  const atOnce: Row[] = await knex('purchase_invoices as i')
    .join('accounts as a', 'a.id', 'i.cash_bank_account')
    .where('i.supplier', supplier)
    .where('i.status', 'approved')
    .where('i.is_paid', true)
    .where('a.account_type', 'cash')
    .select('i.id as id');
  const written: Row[] = await knex('purchase_cash_losses')
    .where({ supplier, status: 'posted' })
    .distinct('purchase_invoice as id');
  return [
    ...new Set([...paid, ...atOnce, ...written].map((row) => String(row.id))),
  ].sort();
}

const invoiceDay = (row: Row): string =>
  dateText(row.billDate) ?? dateText(row.postingDate) ?? '';

/** Who is paid: a supplier, or else the name written for the payee of a cost. */
export interface Seller {
  readonly supplier: string | null;
  readonly payeeName?: string | null;
  /**
   * A buying list names the seller by identity number too: two suppliers made for one person are one seller
   * (docs/design/mua-hang-fields/dot-4-tra-hang-va-chi-phi.md 3.2).
   */
  readonly idNumber?: string | null;
}

/** What one day with one seller holds, company currency. */
export interface SellerDay {
  /** Their invoices of that invoice date. */
  bought: number;
  /** Costs paid in cash on confirmed buying cost vouchers and receipts (they carry no invoice). */
  costs: number;
  /** Cash handed over that day: invoices paid at once and cash payment entries. */
  paid: number;
}

const emptyDay = (): SellerDay => ({ bought: 0, costs: 0, paid: 0 });

/** What was bought from the seller that day: what makes an invoice of the day need a payment other than cash. */
export const purchasesOf = (day: SellerDay): number => day.bought + day.costs;

/** What the day weighs when cash is handed over: a payment and the invoice it pays count once. */
export const cashWeightOf = (day: SellerDay): number =>
  day.costs + Math.max(day.bought, day.paid);

/**
 * The one place the figures of a day with a seller are read, for the invoice and payment side and for the costs paid at
 * once. With `date` only that day; without, every day that has an invoice or a cost. `paid` is read for one day only.
 */
export async function sellerDays(
  tx: DatabaseConnection,
  seller: Seller,
  options: {
    readonly date?: string;
    /** Invoices being approved in this step count too. */
    readonly approving?: ReadonlySet<string>;
    /** The buying cost voucher or receipt being confirmed, counted apart by the caller. */
    readonly except?: string | null;
    /** An invoice left out of what was bought: the one the caller is adding by itself. */
    readonly exceptInvoice?: string | null;
  } = {},
): Promise<Map<string, SellerDay>> {
  const out = new Map<string, SellerDay>();
  const at = (date: string): SellerDay => {
    const found = out.get(date) ?? emptyDay();
    out.set(date, found);
    return found;
  };
  const { supplier, payeeName, idNumber } = seller;
  if (!supplier && !payeeName && !idNumber) return out;
  const knex = await tx.client<Knex>();
  const { date, approving, except, exceptInvoice } = options;
  for (const [charges, heads] of [
    ['landed_cost_charges', 'landed_cost_vouchers'],
    ['purchase_receipt_charges', 'purchase_receipts'],
  ]) {
    const query = knex(`${charges} as c`)
      .join(`${heads} as h`, 'h.id', 'c.document_id')
      .where('c.payment_source', 'cash')
      .where('h.status', 'approved')
      .groupBy('h.posting_date')
      .select('h.posting_date as date')
      .sum({ amount: 'c.amount' });
    if (supplier) void query.where('c.supplier', supplier);
    else if (payeeName)
      void query.whereNull('c.supplier').where('c.payee_name', payeeName);
    else continue;
    if (date) void query.where('h.posting_date', date);
    if (except) void query.whereNot('h.id', except);
    for (const row of (await query) as Row[])
      at(dateText(row.date) ?? '').costs += numberOf(row.amount);
  }
  // The other sheets of the same person, whatever supplier they name.
  const counted = new Set<string>();
  if (idNumber) {
    const sheets = knex('purchase_invoices as i')
      .where('i.seller_id_number', idNumber)
      .where('i.purchase_kind', 'buyingList')
      .where('i.is_return', false)
      .select(
        'i.id as id',
        'i.status as status',
        'i.posting_date as postingDate',
        'i.base_grand_total as baseGrandTotal',
      );
    if (date) void sheets.where('i.posting_date', date);
    for (const row of (await sheets) as Row[]) {
      const id = String(row.id);
      if (id === exceptInvoice) continue;
      if (row.status !== 'approved' && !approving?.has(id)) continue;
      counted.add(id);
      at(dateText(row.postingDate) ?? '').bought += numberOf(
        row.baseGrandTotal,
      );
    }
  }
  if (!supplier) return out;
  const bought = tx.query
    .selectFrom('purchaseInvoices')
    .select(['id', 'billDate', 'postingDate', 'baseGrandTotal', 'status'])
    .where('supplier', '=', supplier)
    .where('isReturn', '=', false);
  for (const row of await bought.execute<Row>()) {
    // Only approved invoices count, and the one being approved now.
    if (row.id === exceptInvoice || counted.has(String(row.id))) continue;
    if (row.status !== 'approved' && !approving?.has(String(row.id))) continue;
    const day = invoiceDay(row);
    if (date && day !== date) continue;
    at(day).bought += numberOf(row.baseGrandTotal);
  }
  if (!date) return out;
  const atOnce: Row[] = await knex('purchase_invoices as i')
    .join('accounts as a', 'a.id', 'i.cash_bank_account')
    .where('i.supplier', supplier)
    .where('i.status', 'approved')
    .where('i.is_paid', true)
    .where('i.posting_date', date)
    .where('a.account_type', 'cash')
    .sum({ amount: 'i.paid_amount' });
  const payments: Row[] = await knex('payment_entries as p')
    .where('p.party', supplier)
    .where('p.status', 'approved')
    .where('p.payment_type', 'pay')
    .where('p.paid_from_account_type', 'cash')
    .where('p.posting_date', date)
    .sum({ amount: 'p.base_paid_amount' });
  const paid = numberOf(atOnce[0]?.amount) + numberOf(payments[0]?.amount);
  if (paid) at(date).paid += paid;
  return out;
}

/** The dates on which what was bought from the supplier reaches the limit. */
async function fullDays(
  tx: DatabaseConnection,
  supplier: string,
  approving: ReadonlySet<string>,
): Promise<Set<string>> {
  const days = await sellerDays(tx, { supplier }, { approving });
  return new Set(
    [...days]
      .filter(([, day]) => purchasesOf(day) >= CASH_LIMIT)
      .map(([date]) => date),
  );
}

/**
 * What cash takes from these invoices, payment by payment in date order; the parts add up to the share of the whole that
 * was paid in cash, to the unit.
 */
export async function planCash(
  tx: DatabaseConnection,
  supplier: string,
  invoiceIds: readonly string[],
  options: {
    readonly planned?: readonly PlannedCash[];
    /** Invoices being approved in this step. */
    readonly approving?: readonly string[];
  } = {},
): Promise<InvoiceCash[]> {
  if (!invoiceIds.length) return [];
  const knex = await tx.client<Knex>();
  const company = await readCompany(tx);
  const places = precisionOf(company.defaultCurrency);
  const approving = new Set(options.approving ?? []);
  const days = await fullDays(tx, supplier, approving);
  const out: InvoiceCash[] = [];
  for (const part of inChunks(invoiceIds)) {
    const invoices = await tx.query
      .selectFrom('purchaseInvoices')
      .selectAll()
      .where('id', 'in', part)
      .orderBy('id')
      .execute<Row>();
    const refs: Row[] = await knex('payment_entry_references as r')
      .join('payment_entries as p', 'p.id', 'r.document_id')
      .whereIn('r.reference_name', part)
      .where('r.reference_doctype', 'purchaseInvoice')
      .where('p.status', 'approved')
      .where('p.payment_type', 'pay')
      .where('p.paid_from_account_type', 'cash')
      .orderBy('p.posting_date')
      .orderBy('p.created_at')
      .orderBy('p.id')
      .select(
        'r.reference_name as invoice',
        'r.allocated_amount as amount',
        'p.id as payment',
        'p.posting_date as date',
        'p.purchase_discount as discount',
        'p.received_amount as received',
      );
    const cashAccounts = await tx.query
      .selectFrom('accounts')
      .select(['id'])
      .where('accountType', '=', 'cash')
      .execute<Row>();
    const isCash = new Set(cashAccounts.map((row) => String(row.id)));
    const taxRows: Row[] = await knex(
      'purchase_invoice_item_wise_tax_details as k',
    )
      .join('purchase_invoice_taxes as x', function () {
        void this.on('x.document_id', 'k.document_id').andOn(
          knex.raw('x.sort + 1 = CAST(k.tax_row AS INTEGER)'),
        );
      })
      .join('purchase_invoice_items as l', function () {
        void this.on('l.document_id', 'k.document_id').andOn(
          knex.raw('l.sort + 1 = CAST(k.item_row AS INTEGER)'),
        );
      })
      .join('accounts as a', 'a.id', 'x.account_head')
      .whereIn('k.document_id', part)
      .where('x.vat_deductible', true)
      .where('a.account_number', 'like', '133%')
      .select(
        'k.document_id as invoice',
        'l.id as row',
        'x.account_head as account',
        'x.cost_center as costCenter',
        'k.amount as amount',
      );
    for (const invoice of invoices) {
      const id = String(invoice.id);
      if (flag(invoice.isReturn)) continue;
      // A buying list has no tax to lose; cash is only a reminder there (`buying-list.ts`).
      if (text(invoice.purchaseKind) === 'buyingList') continue;
      if (invoice.status !== 'approved' && !approving.has(id)) continue;
      const base =
        numberOf(invoice.baseRoundedTotal) || numberOf(invoice.baseGrandTotal);
      const day = invoiceDay(invoice);
      if (!(base >= CASH_LIMIT || days.has(day)) || !(base > 0)) continue;
      const currency =
        text(invoice.partyAccountCurrency) ?? text(invoice.currency);
      const total =
        !currency || currency === company.defaultCurrency
          ? base
          : numberOf(invoice.roundedTotal) || numberOf(invoice.grandTotal);
      const posted = dateText(invoice.postingDate) ?? '';
      const own = taxRows.filter((row) => row.invoice === id);
      // Under direct VAT nothing is deducted; an opening debt is not declared again; import VAT is paid to customs.
      const taxed = !flag(invoice.vatDirect) && !flag(invoice.isOpening);
      const vatByRow = new Map<string, number>();
      const accounts = new Map<
        string,
        { account: string; costCenter: string | null; amount: number }
      >();
      if (taxed)
        for (const row of own) {
          const amount = numberOf(row.amount);
          vatByRow.set(
            String(row.row),
            (vatByRow.get(String(row.row)) ?? 0) + amount,
          );
          const account = String(row.account);
          const centre = text(row.costCenter);
          const key = `${account}|${centre}`;
          const at = accounts.get(key) ?? {
            account,
            costCenter: centre,
            amount: 0,
          };
          at.amount = roundTo(at.amount + amount, places);
          accounts.set(key, at);
        }
      const vat = roundTo(
        [...vatByRow.values()].reduce((sum, value) => sum + value, 0),
        places,
      );
      const paid: { payment: string; date: string; amount: number }[] = [];
      if (flag(invoice.isPaid) && isCash.has(String(invoice.cashBankAccount)))
        paid.push({
          payment: '',
          date: posted,
          amount: numberOf(invoice.paidAmount),
        });
      for (const ref of refs.filter((row) => row.invoice === id)) {
        const discount = numberOf(ref.discount);
        const share = discount
          ? numberOf(ref.received) / (numberOf(ref.received) + discount)
          : 1;
        paid.push({
          payment: String(ref.payment),
          date: dateText(ref.date) ?? posted,
          amount: numberOf(ref.amount) * share,
        });
      }
      for (const one of options.planned ?? [])
        if (one.invoiceId === id)
          paid.push({
            payment: 'planned',
            date: one.date,
            amount: one.amount,
          });
      const losses = new Map<string, CashLoss>();
      let cash = 0;
      let amountBefore = 0;
      let vatBefore = 0;
      for (const one of paid) {
        cash += one.amount;
        const ratio = total ? Math.min(1, Math.max(0, cash / total)) : 0;
        const amount = roundTo(base * ratio, places);
        const lost = roundTo(vat * ratio, places);
        // Money paid ahead of the invoice counts from the invoice's day.
        const date = one.date > posted ? one.date : posted;
        const old = losses.get(one.payment);
        losses.set(one.payment, {
          invoiceId: id,
          paymentId: one.payment,
          date: old && old.date > date ? old.date : date,
          amount: roundTo((old?.amount ?? 0) + amount - amountBefore, places),
          lostVat: roundTo((old?.lostVat ?? 0) + lost - vatBefore, places),
        });
        amountBefore = amount;
        vatBefore = lost;
      }
      out.push({
        invoice,
        vatByRow,
        vatAccounts: [...accounts.values()],
        losses: [...losses.values()].filter(
          (loss) => loss.amount > 0 || loss.lostVat > 0,
        ),
      });
    }
  }
  return out;
}

export interface CashWarning {
  /** Company currency. */
  readonly lostVat: number;
  readonly disallowed: number;
  readonly invoices: readonly string[];
}

/** What paying these amounts in cash would newly take away; null when nothing. */
export async function cashWarning(
  tx: DatabaseConnection,
  supplier: string,
  planned: readonly PlannedCash[],
  options: {
    readonly approving?: readonly string[];
    /** Costs still owed (they carry no invoice) that this cash would pay. */
    readonly costs?: readonly PlannedCost[];
  } = {},
): Promise<CashWarning | null> {
  const ids = [...new Set(planned.map((one) => one.invoiceId))];
  const found = await planCash(tx, supplier, ids, { ...options, planned });
  let lostVat = 0;
  let disallowed = 0;
  const numbers: string[] = [];
  const costs = options.costs ?? [];
  for (const date of new Set(costs.map((one) => one.date))) {
    const own = costs.filter((one) => one.date === date);
    const sum = own.reduce((total, one) => total + one.amount, 0);
    const day = (await sellerDays(tx, { supplier }, { date })).get(date);
    const full = (day ? cashWeightOf(day) : 0) + sum >= CASH_LIMIT;
    for (const one of own)
      if (full || one.total >= CASH_LIMIT) {
        disallowed += one.amount;
        numbers.push(one.number);
      }
  }
  for (const one of found) {
    const own = one.losses.filter((loss) => loss.paymentId === 'planned');
    if (!own.length) continue;
    lostVat += own.reduce((sum, loss) => sum + loss.lostVat, 0);
    disallowed += own.reduce((sum, loss) => sum + loss.amount, 0);
    numbers.push(
      text(one.invoice.billNo) ??
        text(one.invoice.number) ??
        String(one.invoice.id),
    );
  }
  return numbers.length ? { lostVat, disallowed, invoices: numbers } : null;
}
