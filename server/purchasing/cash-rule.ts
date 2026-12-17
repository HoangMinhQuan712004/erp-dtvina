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

/** The dates on which the supplier's invoices together reach the limit. */
async function fullDays(
  tx: DatabaseConnection,
  supplier: string,
  also: ReadonlySet<string>,
): Promise<Set<string>> {
  const rows = await tx.query
    .selectFrom('purchaseInvoices')
    .select(['id', 'billDate', 'postingDate', 'baseGrandTotal', 'status'])
    .where('supplier', '=', supplier)
    .where('isReturn', '=', false)
    .execute<Row>();
  const totals = new Map<string, number>();
  for (const row of rows) {
    // Only approved invoices count, and the one being approved now.
    if (row.status !== 'approved' && !also.has(String(row.id))) continue;
    const day = invoiceDay(row);
    totals.set(day, (totals.get(day) ?? 0) + numberOf(row.baseGrandTotal));
  }
  return new Set(
    [...totals].filter(([, sum]) => sum >= CASH_LIMIT).map(([day]) => day),
  );
}

const invoiceDay = (row: Row): string =>
  dateText(row.billDate) ?? dateText(row.postingDate) ?? '';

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
  options: { readonly approving?: readonly string[] } = {},
): Promise<CashWarning | null> {
  const ids = [...new Set(planned.map((one) => one.invoiceId))];
  const found = await planCash(tx, supplier, ids, { ...options, planned });
  let lostVat = 0;
  let disallowed = 0;
  const numbers: string[] = [];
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
