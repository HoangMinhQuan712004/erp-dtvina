import type { DatabaseConnection } from '@nocobase/db';
import { createServiceToken, type ServiceToken } from '@nocobase/service-provider';
import type { Knex } from 'knex';

import type { AuditService } from '../audit/service.js';
import { docKey } from '../documents/registry.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { lockEntries } from '../process/progress.js';
import { transactionUnder, type ReceiptCall } from '../shared/operation-receipt.js';
import { readCompany } from './company.js';
import { AccountingError } from './errors.js';
import { frozenDateError } from './frozen.js';
import { DocumentError } from '../documents/values.js';
import { today } from './journal-build.js';
import {
  openJournalLines,
  splitJournalLine,
  type OpenJournalLine,
} from './journal-advances.js';
import { JOURNAL_COLLECTION, JOURNAL_TYPE } from './journal-types.js';
import { readParty, readPartyAdvanceAccount } from './invoice-store.js';
import { specOfType } from './invoice-types.js';
import { allocateToReference, paymentAccountsOf } from './payments.js';
import { PAYMENT_TYPE } from './payment-types.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
import type { PostingService } from './posting.js';
import type { ReconciliationReason } from './reconciliation-errors.js';
import { dateText, flag, text } from './records.js';

/**
 * The reconciliation tool (Payment Reconciliation, docs/design/accounting-fields/so-va-thanh-toan.md 5.1 to 5.4,
 * `.agents/rules/accounting.md` B7b). ERPNext's doctype is a single with no stored record, so this is a service behind an API:
 *
 * - `unreconciled` reads what a party has paid and not been charged for (receipts or payments with something unallocated, journal
 *   entry lines on the party's account that name no voucher, return invoices that still hold a credit) and what it still owes
 *   (approved invoices and journal entries with an outstanding amount), with the filters of stage 1;
 * - `allocateEntries` pairs them the way `allocate_entries` does, in order, and is pure;
 * - `reconcile` applies pairs: a payment entry gets a reference row, a journal entry line is split and names the invoice, a return
 *   invoice becomes a credit or debit note, a journal entry made and approved for the pair. Every voucher it changes is locked
 *   first, in key order, and the amounts are read again under the lock; each voucher it changes gets a row in the audit trail.
 */

type Row = Record<string, unknown>;
type PartyType = 'customer' | 'supplier';

export const PAYMENT_SOURCE_TYPES = [
  'paymentEntry',
  'journalEntry',
  'salesInvoice',
  'purchaseInvoice',
] as const;
export type PaymentSourceType = (typeof PAYMENT_SOURCE_TYPES)[number];
export const INVOICE_TARGET_TYPES = [
  'salesInvoice',
  'purchaseInvoice',
  'journalEntry',
] as const;
export type InvoiceTargetType = (typeof INVOICE_TARGET_TYPES)[number];

/** The filters of 5.1; empty means no filter. Limits default to 50 as in ERPNext. */
export interface ReconcileQuery {
  readonly partyType: PartyType;
  readonly party: string;
  readonly receivablePayableAccount: string;
  /**
   * `default_advance_account`: the account advances of this party sit in when they are booked apart from the party account. Given,
   * payments paid into it (marked as booked in a separate account) are taken as well as the ones on the party account; not given, the
   * party's own or the company's advance account is used when the company books advances apart.
   */
  readonly defaultAdvanceAccount?: string | null;
  readonly bankCashAccount?: string | null;
  readonly costCenter?: string | null;
  readonly fromInvoiceDate?: string | null;
  readonly toInvoiceDate?: string | null;
  readonly minimumInvoiceAmount?: number | null;
  readonly maximumInvoiceAmount?: number | null;
  readonly invoiceLimit?: number | null;
  readonly invoiceName?: string | null;
  readonly fromPaymentDate?: string | null;
  readonly toPaymentDate?: string | null;
  readonly minimumPaymentAmount?: number | null;
  readonly maximumPaymentAmount?: number | null;
  readonly paymentLimit?: number | null;
  readonly paymentName?: string | null;
}

/** 5.2: a payment, a journal entry line or a return invoice with an amount that no invoice has been charged. */
export interface UnreconciledPayment {
  readonly referenceType: PaymentSourceType;
  /** The id of the voucher. */
  readonly referenceName: string;
  readonly referenceNumber: string | null;
  /** The id of the journal entry line; null for the others. */
  readonly referenceRow: string | null;
  readonly postingDate: string | null;
  readonly isAdvance: boolean;
  /** What is left to give. */
  readonly amount: number;
  readonly costCenter: string | null;
  readonly remarks: string | null;
}

/** 5.3: an invoice or a journal entry that is still owed. */
export interface OutstandingInvoice {
  readonly invoiceType: InvoiceTargetType;
  /** The id of the voucher. */
  readonly invoiceNumber: string;
  readonly invoiceLabel: string | null;
  readonly invoiceDate: string | null;
  readonly dueDate: string | null;
  readonly amount: number;
  readonly outstandingAmount: number;
  readonly costCenter: string | null;
}

/** 5.4: one pair, as the tool proposes it and as `reconcile` takes it. */
export interface AllocationInput {
  readonly referenceType: PaymentSourceType;
  readonly referenceName: string;
  readonly referenceRow?: string | null;
  readonly invoiceType: InvoiceTargetType;
  readonly invoiceNumber: string;
  readonly allocatedAmount: number;
  /** What the person saw as left to give on the payment; refused when it has changed since (`check_if_advance_entry_modified`). */
  readonly unreconciledAmount?: number | null;
  readonly costCenter?: string | null;
  readonly debitOrCreditNotePostingDate?: string | null;
}

export interface ReconcileInput {
  readonly partyType: PartyType;
  readonly party: string;
  readonly receivablePayableAccount: string;
  /** See {@link ReconcileQuery.defaultAdvanceAccount}. */
  readonly defaultAdvanceAccount?: string | null;
  readonly allocations: readonly AllocationInput[];
}

export interface ReconcileResult {
  readonly allocations: number;
  /** The credit or debit notes made for return invoices. */
  readonly notes: readonly { readonly id: string; readonly number: string | null }[];
  readonly vouchers: readonly {
    readonly type: string;
    readonly id: string;
    readonly number: string | null;
  }[];
}

const DEFAULT_LIMIT = 50;
/** Counting is capped (`.agents/rules/architecture.md`): at most this many are counted, read as one more. */
const TOTAL_CAP = 1000;

const pageOf = <T>(all: T[], limit: number): EntriesPage<T> => ({
  rows: all.slice(0, limit),
  total: Math.min(all.length, TOTAL_CAP),
  totalCapped: all.length > TOTAL_CAP,
  limit,
});
const TOLERANCE = 0.009;

const fail = (
  reason: ReconciliationReason,
  message: string,
  field?: string,
  metadata?: Readonly<Record<string, unknown>>,
): never => {
  throw new AccountingError(reason, message, field, metadata);
};
const cell = (index: number, name: string): string =>
  `lines.allocations.${index}.${name}`;

const tableOf = (type: string): string =>
  type === 'salesInvoice' ? 'sales_invoices' : 'purchase_invoices';

/** The party's receivable or payable account must be the one of its kind. */
async function assertAccount(
  tx: DatabaseConnection,
  partyType: PartyType,
  account: string,
): Promise<void> {
  const knex = await tx.client<Knex>();
  const row = (await knex('accounts')
    .select('account_type')
    .where('id', account)
    .first()) as Row | undefined;
  const wanted = partyType === 'customer' ? 'receivable' : 'payable';
  if (!row || text(row.account_type) !== wanted)
    fail(
      'ACCOUNTING_RECON_ACCOUNT_INVALID',
      `The account must be a ${wanted} account.`,
      'receivablePayableAccount',
    );
}

/**
 * `default_advance_account`: a leaf account that exists. ERPNext filters the box (`set_query`: receivable or payable by party type,
 * liability for a customer, asset for a supplier) but does not check the value on the server, because a chart may keep advances in
 * the receivable account itself (the Vietnamese chart: 131). So the screen filters the choices as ERPNext does and the server only
 * refuses what cannot be an account of the ledger.
 */
async function assertAdvanceAccount(
  tx: DatabaseConnection,
  _partyType: PartyType,
  account: string,
): Promise<void> {
  const knex = await tx.client<Knex>();
  const row = (await knex('accounts')
    .select('is_group')
    .where('id', account)
    .first()) as Row | undefined;
  if (!row || flag(row.is_group))
    fail(
      'ACCOUNTING_RECON_ADVANCE_ACCOUNT_INVALID',
      'The advance account must be an account of the ledger, not a group.',
      'defaultAdvanceAccount',
    );
}

/** The accounts a payment may be paid from (or to), and the advance account it may also sit in when it is booked apart. */
/**
 * What the tool puts in "Default advance account" when a party is chosen (`get_party_account` with `include_advance`, party.py:483, and
 * `get_party_advance_account`, :567): the advance account of the party's own row, else its group's, else the company's default
 * (received for a customer, paid for a supplier). Null when none is set.
 */
export async function partyAdvanceAccount(
  tx: DatabaseConnection,
  partyType: PartyType,
  party: string,
): Promise<string | null> {
  const customer = partyType === 'customer';
  const spec = specOfType(customer ? 'salesInvoice' : 'purchaseInvoice')!;
  const row = await readParty(tx, spec, party);
  const own = row
    ? await readPartyAdvanceAccount(tx, spec, party, row.groupId ?? null)
    : null;
  if (own) return own;
  const company = await readCompany(tx);
  return (
    (customer
      ? company.defaultAdvanceReceivedAccount
      : company.defaultAdvancePaidAccount) ?? null
  );
}

export async function paymentAccountFilter(
  tx: DatabaseConnection,
  partyType: PartyType,
  party: string,
  partyAccount: string,
  advanceAccount: string | null | undefined,
): Promise<{ accounts: string[]; advance: string | null }> {
  if (advanceAccount) return { accounts: [partyAccount], advance: advanceAccount };
  return {
    accounts: await paymentAccountsOf(
      tx,
      specOfType(partyType === 'customer' ? 'salesInvoice' : 'purchaseInvoice')!,
      party,
      partyAccount,
    ),
    advance: null,
  };
}

function assertParty(input: {
  readonly party?: string;
  readonly receivablePayableAccount?: string;
}): void {
  if (!input.party)
    fail('ACCOUNTING_RECON_PARTY_REQUIRED', 'Choose a customer or supplier.', 'party');
  if (!input.receivablePayableAccount)
    fail(
      'ACCOUNTING_RECON_ACCOUNT_REQUIRED',
      'The receivable or payable account is required.',
      'receivablePayableAccount',
    );
}

// ---------------------------------------------------------------------------------------------------------------------
// What is unreconciled

/** `get_unreconciled_entries` (payment_reconciliation.py:137): the payments and the invoices of a party. */
export async function unreconciled(
  tx: DatabaseConnection,
  query: ReconcileQuery,
): Promise<{
  payments: UnreconciledPayment[];
  invoices: OutstandingInvoice[];
  paymentsPage: Omit<EntriesPage<never>, 'rows'>;
  invoicesPage: Omit<EntriesPage<never>, 'rows'>;
}> {
  assertParty(query);
  await assertAccount(tx, query.partyType, query.receivablePayableAccount);
  if (query.defaultAdvanceAccount)
    await assertAdvanceAccount(tx, query.partyType, query.defaultAdvanceAccount);
  const payments = await unreconciledPaymentsPage(tx, query);
  const invoices = await outstandingInvoicesPage(tx, query);
  const { rows: paymentRows, ...paymentsPage } = payments;
  const { rows: invoiceRows, ...invoicesPage } = invoices;
  return {
    payments: paymentRows,
    invoices: invoiceRows,
    paymentsPage,
    invoicesPage,
  };
}

const byDate = <T extends { postingDate: string | null }>(a: T, b: T): number =>
  (a.postingDate ?? '9999-12-31').localeCompare(b.postingDate ?? '9999-12-31');

/** `get_nonreconciled_payment_entries` (:142): payment entries, journal entry lines, return invoices; oldest first, cut to the limit. */
export async function unreconciledPayments(
  tx: DatabaseConnection,
  query: ReconcileQuery,
): Promise<UnreconciledPayment[]> {
  return (await unreconciledPaymentsPage(tx, query)).rows;
}

/** One side of the tool: the rows cut to the limit, and how many there were (counted up to `TOTAL_CAP`, read as `TOTAL_CAP + 1`). */
export interface EntriesPage<T> {
  readonly rows: T[];
  /** What matched the filters, at most `TOTAL_CAP`; the rows shown are the first `limit` of them. */
  readonly total: number;
  /** True when more than `TOTAL_CAP` matched: the total is then "1 000+". */
  readonly totalCapped: boolean;
  readonly limit: number;
}

async function unreconciledPaymentsPage(
  tx: DatabaseConnection,
  query: ReconcileQuery,
): Promise<EntriesPage<UnreconciledPayment>> {
  const limit = query.paymentLimit ?? DEFAULT_LIMIT;
  const read = TOTAL_CAP + 1;
  const customer = query.partyType === 'customer';
  const knex = await tx.client<Knex>();
  const paid = await paymentAccountFilter(
    tx,
    query.partyType,
    query.party,
    query.receivablePayableAccount,
    query.defaultAdvanceAccount,
  );
  const entries = knex('payment_entries')
    .select(
      'id',
      'number',
      'posting_date',
      'remarks',
      'unallocated_amount',
      'cost_center',
      'book_advance_payments_in_separate_party_account',
    )
    .where('status', 'approved')
    .where('posting_status', 'posted')
    .where('party_type', query.partyType)
    .where('party', query.party)
    .where('payment_type', customer ? 'receive' : 'pay')
    .where(function () {
      const column = customer ? 'paid_from' : 'paid_to';
      this.whereIn(column, paid.accounts);
      // `get_common_query`: or paid into the default advance account while booked apart from the party's.
      if (paid.advance)
        this.orWhere(function () {
          this.where(column, paid.advance).where(
            'book_advance_payments_in_separate_party_account',
            true,
          );
        });
    })
    .where('unallocated_amount', '>', 0)
    .orderBy('posting_date')
    .orderBy('created_at')
    .orderBy('id')
    .limit(read);
  if (query.fromPaymentDate)
    void entries.where('posting_date', '>=', query.fromPaymentDate);
  if (query.toPaymentDate)
    void entries.where('posting_date', '<=', query.toPaymentDate);
  if (query.costCenter) void entries.where('cost_center', query.costCenter);
  if (query.minimumPaymentAmount)
    void entries.where('unallocated_amount', '>=', query.minimumPaymentAmount);
  if (query.maximumPaymentAmount)
    void entries.where('unallocated_amount', '<=', query.maximumPaymentAmount);
  if (query.paymentName)
    void entries.where('number', 'like', `%${query.paymentName}%`);
  const out: UnreconciledPayment[] = ((await entries) as Row[]).map((row) => ({
    referenceType: 'paymentEntry' as const,
    referenceName: String(row.id),
    referenceNumber: text(row.number),
    referenceRow: null,
    postingDate: dateText(row.posting_date),
    isAdvance: flag(row.book_advance_payments_in_separate_party_account),
    amount: numberOf(row.unallocated_amount),
    costCenter: text(row.cost_center),
    remarks: text(row.remarks),
  }));
  // Journal entry lines (`get_jv_entries`, :225).
  for (const line of await openJournalLines(tx, {
    partyType: query.partyType,
    party: query.party,
    account: query.receivablePayableAccount,
    from: query.fromPaymentDate,
    to: query.toPaymentDate,
    costCenter: query.costCenter,
    bankCashAccount: query.bankCashAccount,
    minimumTotal: query.minimumPaymentAmount,
    maximumTotal: query.maximumPaymentAmount,
    numberLike: query.paymentName,
    limit: read,
  }))
    out.push({
      referenceType: 'journalEntry',
      referenceName: line.entryId,
      referenceNumber: line.number,
      referenceRow: line.lineId,
      postingDate: line.postingDate,
      isAdvance: line.isAdvance,
      amount: line.amount,
      costCenter: line.costCenter,
      remarks: line.remarks,
    });
  // Return invoices that still hold a credit (`get_dr_or_cr_notes`, :323): the party's own, with an outstanding amount below zero.
  const spec = specOfType(customer ? 'salesInvoice' : 'purchaseInvoice');
  const returns = knex(tableOf(spec!.type))
    .select('id', 'number', 'posting_date', 'outstanding_amount', 'cost_center', 'remarks')
    .where('status', 'approved')
    .where('posting_status', 'posted')
    .where('is_return', true)
    .where(customer ? 'customer' : 'supplier', query.party)
    .where(customer ? 'debit_to' : 'credit_to', query.receivablePayableAccount)
    .where('outstanding_amount', '<', 0)
    .orderBy('posting_date')
    .orderBy('id')
    .limit(read);
  if (query.fromPaymentDate)
    void returns.where('posting_date', '>=', query.fromPaymentDate);
  if (query.toPaymentDate)
    void returns.where('posting_date', '<=', query.toPaymentDate);
  if (query.costCenter) void returns.where('cost_center', query.costCenter);
  if (query.minimumPaymentAmount)
    void returns.where('outstanding_amount', '<=', -query.minimumPaymentAmount);
  if (query.maximumPaymentAmount)
    void returns.where('outstanding_amount', '>=', -query.maximumPaymentAmount);
  if (query.paymentName)
    void returns.where('number', 'like', `%${query.paymentName}%`);
  for (const row of (await returns) as Row[])
    out.push({
      referenceType: spec!.type,
      referenceName: String(row.id),
      referenceNumber: text(row.number),
      referenceRow: null,
      postingDate: dateText(row.posting_date),
      isAdvance: false,
      amount: -numberOf(row.outstanding_amount),
      costCenter: text(row.cost_center),
      remarks: text(row.remarks),
    });
  const all = out.sort(byDate);
  return pageOf(all, limit);
}

/** `get_invoice_entries` (:374), `get_outstanding_invoices` (utils.py:1273): invoices and journal entries still owed, return invoices left out. */
export async function outstandingInvoices(
  tx: DatabaseConnection,
  query: ReconcileQuery,
): Promise<OutstandingInvoice[]> {
  return (await outstandingInvoicesPage(tx, query)).rows;
}

async function outstandingInvoicesPage(
  tx: DatabaseConnection,
  query: ReconcileQuery,
): Promise<EntriesPage<OutstandingInvoice>> {
  const limit = query.invoiceLimit ?? DEFAULT_LIMIT;
  const read = TOTAL_CAP + 1;
  const customer = query.partyType === 'customer';
  const knex = await tx.client<Knex>();
  const table = tableOf(customer ? 'salesInvoice' : 'purchaseInvoice');
  const invoices = knex(table)
    .select(
      'id',
      'number',
      'posting_date',
      'due_date',
      'grand_total',
      'rounded_total',
      'outstanding_amount',
      'cost_center',
    )
    .where('status', 'approved')
    .where('posting_status', 'posted')
    .where('is_return', false)
    .where(customer ? 'customer' : 'supplier', query.party)
    .whereIn(customer ? 'debit_to' : 'credit_to', invoiceAccounts(query))
    .where('outstanding_amount', '>', 0)
    .orderBy('posting_date')
    .orderBy('created_at')
    .orderBy('id')
    .limit(read);
  if (query.fromInvoiceDate)
    void invoices.where('posting_date', '>=', query.fromInvoiceDate);
  if (query.toInvoiceDate)
    void invoices.where('posting_date', '<=', query.toInvoiceDate);
  if (query.costCenter) void invoices.where('cost_center', query.costCenter);
  if (query.minimumInvoiceAmount)
    void invoices.where('outstanding_amount', '>=', query.minimumInvoiceAmount);
  if (query.maximumInvoiceAmount)
    void invoices.where('outstanding_amount', '<=', query.maximumInvoiceAmount);
  if (query.invoiceName)
    void invoices.where('number', 'like', `%${query.invoiceName}%`);
  const out: OutstandingInvoice[] = ((await invoices) as Row[]).map((row) => ({
    invoiceType: customer ? ('salesInvoice' as const) : ('purchaseInvoice' as const),
    invoiceNumber: String(row.id),
    invoiceLabel: text(row.number),
    invoiceDate: dateText(row.posting_date),
    dueDate: dateText(row.due_date),
    amount: numberOf(row.rounded_total) || numberOf(row.grand_total),
    outstandingAmount: numberOf(row.outstanding_amount),
    costCenter: text(row.cost_center),
  }));
  // Journal entries that owe (an opening balance): the payment ledger rows that name the entry itself, summed.
  const sums = knex('payment_ledger_entries')
    .select('against_voucher_no')
    .sum({ outstanding: 'amount_in_account_currency' })
    .where('against_voucher_type', JOURNAL_TYPE)
    .where('delinked', false)
    .where('party_type', query.partyType)
    .where('party', query.party)
    .whereIn('account', invoiceAccounts(query))
    .groupBy('against_voucher_no')
    .havingRaw('SUM(amount_in_account_currency) > 0');
  if (query.costCenter) void sums.where('cost_center', query.costCenter);
  const owed = (await sums) as Row[];
  if (owed.length) {
    const entries = (await knex('journal_entries')
      .select('id', 'number', 'posting_date', 'due_date', 'total_debit')
      .whereIn(
        'id',
        owed.map((row) => String(row.against_voucher_no)),
      )) as Row[];
    const byId = new Map(entries.map((row) => [String(row.id), row]));
    for (const row of owed) {
      const entry = byId.get(String(row.against_voucher_no));
      if (!entry) continue;
      const outstanding = numberOf(row.outstanding);
      const date = dateText(entry.posting_date);
      if (query.fromInvoiceDate && (!date || date < query.fromInvoiceDate))
        continue;
      if (query.toInvoiceDate && (!date || date > query.toInvoiceDate))
        continue;
      if (query.minimumInvoiceAmount && outstanding < query.minimumInvoiceAmount)
        continue;
      if (query.maximumInvoiceAmount && outstanding > query.maximumInvoiceAmount)
        continue;
      if (
        query.invoiceName &&
        !(text(entry.number) ?? '').includes(query.invoiceName)
      )
        continue;
      out.push({
        invoiceType: 'journalEntry',
        invoiceNumber: String(entry.id),
        invoiceLabel: text(entry.number),
        invoiceDate: date,
        dueDate: dateText(entry.due_date),
        amount: numberOf(entry.total_debit),
        outstandingAmount: outstanding,
        costCenter: null,
      });
    }
  }
  return pageOf(
    out.sort((a, b) =>
      (a.invoiceDate ?? '9999-12-31').localeCompare(b.invoiceDate ?? '9999-12-31'),
    ),
    limit,
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Allocation

/**
 * `allocate_entries` (payment_reconciliation.py:481): for each payment, in order, each invoice in order, as much as both still
 * have. Pairs of nothing are left out. Pure: what the person ticked goes in, the proposed pairs come out; the amounts of the
 * inputs are not changed.
 */
export function allocateEntries(
  payments: readonly UnreconciledPayment[],
  invoices: readonly OutstandingInvoice[],
  precision = 0,
): AllocationInput[] {
  const left = invoices.map((invoice) => invoice.outstandingAmount);
  const out: AllocationInput[] = [];
  for (const payment of payments) {
    let remaining = payment.amount;
    for (const [index, invoice] of invoices.entries()) {
      if (remaining <= 0) break;
      if (left[index] <= 0) continue;
      const amount = Math.min(remaining, left[index]);
      remaining = roundTo(remaining - amount, precision);
      left[index] = roundTo(left[index] - amount, precision);
      if (amount > 0)
        out.push({
          referenceType: payment.referenceType,
          referenceName: payment.referenceName,
          referenceRow: payment.referenceRow,
          invoiceType: invoice.invoiceType,
          invoiceNumber: invoice.invoiceNumber,
          allocatedAmount: amount,
          unreconciledAmount: payment.amount,
          costCenter: payment.costCenter,
        });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Reconcile

interface InvoiceFacts {
  readonly type: InvoiceTargetType;
  readonly id: string;
  readonly number: string | null;
  readonly total: number;
  readonly outstanding: number;
  readonly dueDate: string | null;
  readonly billNo: string | null;
  readonly postingDate: string | null;
  readonly costCenter: string | null;
  /** B17: the invoice's own currency (null for the company's) and its rate to the company's (`conversion_rate`). */
  readonly currency?: string | null;
  readonly exchangeRate?: number;
}

/** The digits of the currency the party account (and so the amounts of the tool) is in; the company's when the account names none. */
async function amountPrecision(tx: DatabaseConnection, account: string): Promise<number> {
  const found = await tx.query
    .selectFrom('accounts')
    .select(['accountCurrency'])
    .where('id', '=', account)
    .executeTakeFirst<Row>();
  const currency = text(found?.accountCurrency);
  if (currency) return precisionOf(currency);
  return precisionOf((await readCompany(tx)).defaultCurrency);
}

/**
 * The account an invoice may be on to be LISTED. `get_invoice_entries` passes `[receivable_payable_account, default_advance_account]`
 * to the payment ledger query, but an invoice's own account is its receivable or payable (`debit_to`/`credit_to` must be of that
 * account type), so the advance account only ever holds the PAYMENT side: advances booked apart. Listing an invoice that sits on the
 * advance account made a row that could not be paid (its ledger rows are on another account than the payment's, so
 * `ACCOUNTING_RECON_INVOICE_PARTY_MISMATCH`), so the invoice side reads the receivable or payable account alone.
 */
const invoiceAccounts = (
  query: Pick<ReconcileQuery, 'receivablePayableAccount'>,
): string[] => [query.receivablePayableAccount];

/** The invoice a pair pays, read as it is now. */
async function readInvoice(
  tx: DatabaseConnection,
  input: ReconcileInput,
  allocation: AllocationInput,
  index: number,
): Promise<InvoiceFacts> {
  const knex = await tx.client<Knex>();
  const field = cell(index, 'invoiceNumber');
  const spec = specOfType(allocation.invoiceType);
  if (!spec && allocation.invoiceType !== 'journalEntry')
    return fail(
      'ACCOUNTING_RECON_INVOICE_TYPE_INVALID',
      `${allocation.invoiceType} cannot be paid by the reconciliation tool.`,
      cell(index, 'invoiceType'),
    );
  if (spec) {
    const row = (await knex(tableOf(spec.type))
      .select('*')
      .where('id', allocation.invoiceNumber)
      .first()) as Row | undefined;
    if (!row)
      return fail(
        'ACCOUNTING_RECON_INVOICE_NOT_FOUND',
        `The invoice ${allocation.invoiceNumber} does not exist.`,
        field,
      );
    if (row.status !== 'approved' || row.posting_status !== 'posted')
      return fail(
        'ACCOUNTING_RECON_INVOICE_NOT_APPROVED',
        `The invoice ${text(row.number) ?? allocation.invoiceNumber} is not approved.`,
        field,
      );
    if (flag(row.is_return))
      return fail(
        'ACCOUNTING_RECON_INVOICE_IS_RETURN',
        `The return invoice ${text(row.number) ?? allocation.invoiceNumber} is on the payment side, not the invoice side.`,
        field,
      );
    const party = text(row[spec.party]);
    const account = text(row[spec.accountField === 'debitTo' ? 'debit_to' : 'credit_to']);
    if (
      spec.party !== input.partyType ||
      party !== input.party ||
      account !== input.receivablePayableAccount
    )
      return fail(
        'ACCOUNTING_RECON_INVOICE_PARTY_MISMATCH',
        `The invoice ${text(row.number) ?? allocation.invoiceNumber} is another party's or on another account.`,
        field,
      );
    return {
      type: spec.type,
      id: String(row.id),
      number: text(row.number),
      total: numberOf(row.rounded_total) || numberOf(row.grand_total),
      outstanding: numberOf(row.outstanding_amount),
      dueDate: dateText(row.due_date),
      billNo: text(row.bill_no),
      postingDate: dateText(row.posting_date),
      costCenter: text(row.cost_center),
      currency: text(row.currency),
      exchangeRate: numberOf(row.conversion_rate) || 1,
    };
  }
  const entry = (await knex('journal_entries')
    .select('id', 'number', 'status', 'posting_status', 'posting_date', 'due_date', 'total_debit', 'bill_no')
    .where('id', allocation.invoiceNumber)
    .first()) as Row | undefined;
  if (!entry)
    return fail(
      'ACCOUNTING_RECON_INVOICE_NOT_FOUND',
      `The journal entry ${allocation.invoiceNumber} does not exist.`,
      field,
    );
  if (entry.status !== 'approved' || entry.posting_status !== 'posted')
    return fail(
      'ACCOUNTING_RECON_INVOICE_NOT_APPROVED',
      `The journal entry ${text(entry.number) ?? allocation.invoiceNumber} is not approved.`,
      field,
    );
  const sum = (await knex('payment_ledger_entries')
    .sum({ outstanding: 'amount_in_account_currency' })
    .where('against_voucher_type', JOURNAL_TYPE)
    .where('against_voucher_no', String(entry.id))
    .where('delinked', false)
    .where('party_type', input.partyType)
    .where('party', input.party)
    .where('account', input.receivablePayableAccount)
    .first()) as Row | undefined;
  return {
    type: 'journalEntry',
    id: String(entry.id),
    number: text(entry.number),
    total: numberOf(entry.total_debit),
    outstanding: numberOf(sum?.outstanding),
    dueDate: dateText(entry.due_date),
    billNo: text(entry.bill_no),
    postingDate: dateText(entry.posting_date),
    costCenter: null,
  };
}

/** The checks that need no read (`validate_allocation`, :768). */
function checkShape(input: ReconcileInput): void {
  assertParty(input);
  if (!input.allocations.length)
    fail(
      'ACCOUNTING_RECON_NO_ALLOCATIONS',
      'There is nothing to reconcile: allocate a payment to an invoice first.',
      'lines.allocations',
    );
  for (const [index, row] of input.allocations.entries()) {
    if (!(PAYMENT_SOURCE_TYPES as readonly string[]).includes(row.referenceType))
      fail(
        'ACCOUNTING_RECON_PAYMENT_TYPE_INVALID',
        `${row.referenceType} cannot be reconciled.`,
        cell(index, 'referenceType'),
      );
    if (!row.referenceName)
      fail(
        'ACCOUNTING_RECON_SOURCE_NOT_FOUND',
        'Name the payment.',
        cell(index, 'referenceName'),
      );
    if (!(INVOICE_TARGET_TYPES as readonly string[]).includes(row.invoiceType))
      fail(
        'ACCOUNTING_RECON_INVOICE_TYPE_INVALID',
        `${row.invoiceType} cannot be paid by the reconciliation tool.`,
        cell(index, 'invoiceType'),
      );
    if (!row.invoiceNumber)
      fail(
        'ACCOUNTING_RECON_INVOICE_NOT_FOUND',
        'Name the invoice.',
        cell(index, 'invoiceNumber'),
      );
    if (!(numberOf(row.allocatedAmount) > 0))
      fail(
        'ACCOUNTING_RECON_ALLOCATED_REQUIRED',
        'The allocated amount must be more than zero.',
        cell(index, 'allocatedAmount'),
      );
    if (row.referenceType === 'journalEntry' && !row.referenceRow)
      fail(
        'ACCOUNTING_RECON_ROW_REQUIRED',
        'Name the line of the journal entry.',
        cell(index, 'referenceRow'),
      );
    if (
      row.referenceType === row.invoiceType &&
      row.referenceName === row.invoiceNumber
    )
      fail(
        'ACCOUNTING_RECON_SAME_VOUCHER',
        'A voucher cannot be reconciled with itself.',
        cell(index, 'invoiceNumber'),
      );
  }
}

/** The vouchers a reconciliation will change: keys for the lock, with the ones the sources already point at. */
async function lockKeys(
  tx: DatabaseConnection,
  input: ReconcileInput,
): Promise<string[]> {
  const knex = await tx.client<Knex>();
  const keys = new Set<string>();
  for (const row of input.allocations) {
    keys.add(docKey(row.invoiceType, row.invoiceNumber));
    keys.add(docKey(row.referenceType, row.referenceName));
  }
  // The vouchers a payment or an entry already points at are read again with it (the payment ledger is made again), so they are
  // locked with the rest, in the same order, or two reconciliations of one payment could wait on each other.
  const payments = [
    ...new Set(
      input.allocations
        .filter((row) => row.referenceType === PAYMENT_TYPE)
        .map((row) => row.referenceName),
    ),
  ];
  if (payments.length)
    for (const row of (await knex('payment_entry_references')
      .select('reference_doctype', 'reference_name')
      .whereIn('document_id', payments)) as Row[])
      if (text(row.reference_doctype) && text(row.reference_name))
        keys.add(docKey(String(row.reference_doctype), String(row.reference_name)));
  const entries = [
    ...new Set(
      input.allocations
        .filter((row) => row.referenceType === JOURNAL_TYPE)
        .map((row) => row.referenceName),
    ),
  ];
  if (entries.length)
    for (const row of (await knex('journal_entry_accounts')
      .select('reference_type', 'reference_name')
      .whereIn('document_id', entries)) as Row[])
      if (text(row.reference_type) && text(row.reference_name))
        keys.add(docKey(String(row.reference_type), String(row.reference_name)));
  return [...keys];
}

export interface ReconciliationDeps {
  readonly database: () => DatabaseConnection;
  readonly posting: () => PostingService;
  readonly documents: () => DocumentService;
  readonly audit: () => AuditService | undefined;
  /**
   * The company's frozen date and whether the person may write on or before it (holds the role allowed for frozen entries), for the
   * check made before a return invoice's note is applied. Left out, nothing is frozen.
   */
  readonly frozen?: (
    userId: string,
  ) => Promise<{ readonly till: string | null; readonly bypass: boolean }>;
  /** B17: books the exchange gain or loss of a payment whose allocations changed (`make_exchange_gain_loss_journal`), after the commit. */
  readonly exchangeGainLoss?: (paymentId: string, actorId: string) => Promise<void>;
}

export class ReconciliationService {
  constructor(private readonly deps: ReconciliationDeps) {}

  /** The advance account the tool starts with for a party. */
  advanceAccountOf(partyType: PartyType, party: string) {
    return partyAdvanceAccount(this.deps.database(), partyType, party);
  }

  /** The payments and invoices of a party, with the filters of stage 1. */
  unreconciled(query: ReconcileQuery) {
    return unreconciled(this.deps.database(), query);
  }

  /**
   * `reconcile` (payment_reconciliation.py:603). First everything that can be refused is refused, reading the amounts as they are;
   * then the payments and the journal entries are applied in one transaction (under the lock of every voucher, the amounts read
   * again), as `reconcile_against_document` does; then each return invoice is turned into a credit or debit note, one by one, as
   * `reconcile_dr_cr_note` does (the note is a document of its own, made and approved through the document service).
   */
  async reconcile(
    caller: DocumentCaller,
    input: ReconcileInput,
    call?: ReceiptCall,
  ): Promise<ReconcileResult> {
    checkShape(input);
    const connection = this.deps.database();
    await assertAccount(connection, input.partyType, input.receivablePayableAccount);
    if (input.defaultAdvanceAccount)
      await assertAdvanceAccount(connection, input.partyType, input.defaultAdvanceAccount);
    const sources = input.allocations.filter(
      (row) => !specOfType(row.referenceType),
    );
    const returns = input.allocations.filter((row) =>
      specOfType(row.referenceType),
    );
    // Look first: nothing is written until every pair is known to be right.
    await this.check(connection, input, input.allocations);
    // The notes the return invoices become are made after the payments are applied, in transactions of their own, so what can stop
    // them is looked for now: the payments must not be left applied with the notes refused (B8).
    await this.checkNotes(caller, input, returns);
    const vouchers = new Map<string, { type: string; id: string; number: string | null }>();
    if (sources.length) {
      const sub: ReconcileInput = { ...input, allocations: sources };
      const applied = await transactionUnder(connection, call, (tx) =>
        this.applySources(tx, sub, input.allocations, caller.userId),
      );
      for (const item of applied) vouchers.set(`${item.type}:${item.id}`, item);
    }
    const notes: { id: string; number: string | null }[] = [];
    for (const [position, row] of returns.entries()) {
      try {
        const made = await this.makeNote(caller, input, row);
        notes.push(made.note);
        for (const item of made.vouchers)
          vouchers.set(`${item.type}:${item.id}`, item);
      } catch (error) {
        // The payments and entries before this one are applied and committed: say so, the person reads the list again.
        if (error instanceof DocumentError && (sources.length || position))
          throw new DocumentError(
            error.reason,
            error.message,
            error.field,
            error.denied,
            {
              ...error.metadata,
              applied: sources.length + position,
              notes: notes.map((note) => note.id),
            },
          );
        throw error;
      }
    }
    return {
      allocations: input.allocations.length,
      notes,
      vouchers: [...vouchers.values()],
    };
  }

  /**
   * What would stop the credit or debit notes of the return invoices, read before anything is applied: the person must hold create
   * and approve on the journal entry type, and the date of each note must not fall in the frozen period the person cannot write
   * to (the posting path refuses it too, at the approval; this is the same test made early).
   */
  private async checkNotes(
    caller: DocumentCaller,
    input: ReconcileInput,
    returns: readonly AllocationInput[],
  ): Promise<void> {
    if (!returns.length) return;
    const documents = this.deps.documents();
    const type = documents.type(JOURNAL_TYPE);
    const first = input.allocations.indexOf(returns[0]);
    for (const action of ['create', 'submit'] as const)
      if ((await documents.roleScope(caller, type, action)) === false)
        fail(
          'ACCOUNTING_RECON_NOTE_FORBIDDEN',
          `A return invoice becomes a journal entry that needs ${action} on it, which you do not hold.`,
          cell(first, 'referenceName'),
          { action },
        );
    const frozen = await this.deps.frozen?.(caller.userId);
    if (!frozen?.till || frozen.bypass) return;
    for (const row of returns) {
      const date = row.debitOrCreditNotePostingDate || today();
      if (date <= frozen.till)
        throw frozenDateError(
          { cancelling: false, type: JOURNAL_TYPE },
          frozen.till,
          date,
          cell(input.allocations.indexOf(row), 'debitOrCreditNotePostingDate'),
        );
    }
  }

  /**
   * Reads every pair against the data as it is and refuses what cannot be applied: the payment must be as the person saw it
   * (`check_if_advance_entry_modified`), a payment gives no more than it holds and an invoice takes no more than it owes
   * (`validate_allocated_amount`, `validate_allocation`, tolerance 0.009 on the invoice).
   */
  private async check(
    tx: DatabaseConnection,
    input: ReconcileInput,
    rows: readonly AllocationInput[],
  ): Promise<Map<string, InvoiceFacts>> {
    const knex = await tx.client<Knex>();
    const precision = await amountPrecision(tx, input.receivablePayableAccount);
    const customer = input.partyType === 'customer';
    const invoices = new Map<string, InvoiceFacts>();
    const taken = new Map<string, number>();
    const given = new Map<string, number>();
    let journalLines: OpenJournalLine[] | undefined;
    for (const row of rows) {
      const index = input.allocations.indexOf(row);
      const amount = roundTo(numberOf(row.allocatedAmount), precision);
      // The invoice.
      const invoiceKey = `${row.invoiceType}:${row.invoiceNumber}`;
      let invoice = invoices.get(invoiceKey);
      if (!invoice) {
        invoice = await readInvoice(tx, input, row, index);
        invoices.set(invoiceKey, invoice);
      }
      const total = (taken.get(invoiceKey) ?? 0) + amount;
      taken.set(invoiceKey, total);
      if (total - invoice.outstanding > TOLERANCE)
        fail(
          'ACCOUNTING_RECON_INVOICE_EXCEEDS',
          `${invoice.number ?? invoice.id} owes ${invoice.outstanding}; ${total} is allocated to it.`,
          cell(index, 'allocatedAmount'),
          { outstanding: invoice.outstanding },
        );
      // The payment.
      const sourceKey = `${row.referenceType}:${row.referenceName}:${row.referenceRow ?? ''}`;
      const sum = (given.get(sourceKey) ?? 0) + amount;
      given.set(sourceKey, sum);
      let left: number;
      if (row.referenceType === PAYMENT_TYPE) {
        const payment = (await knex('payment_entries')
          .select('*')
          .where('id', row.referenceName)
          .first()) as Row | undefined;
        if (!payment)
          return fail(
            'ACCOUNTING_RECON_SOURCE_NOT_FOUND',
            `The payment ${row.referenceName} does not exist.`,
            cell(index, 'referenceName'),
          );
        if (payment.status !== 'approved' || payment.posting_status !== 'posted')
          return fail(
            'ACCOUNTING_RECON_SOURCE_NOT_APPROVED',
            `The payment ${text(payment.number) ?? row.referenceName} is not approved.`,
            cell(index, 'referenceName'),
          );
        if (
          text(payment.party_type) !== input.partyType ||
          text(payment.party) !== input.party
        )
          return fail(
            'ACCOUNTING_RECON_SOURCE_PARTY_MISMATCH',
            `The payment ${text(payment.number) ?? row.referenceName} is another party's.`,
            cell(index, 'referenceName'),
          );
        const paidAccount = String(customer ? payment.paid_from : payment.paid_to);
        const allowed = await paymentAccountFilter(
          tx,
          input.partyType,
          input.party,
          input.receivablePayableAccount,
          input.defaultAdvanceAccount,
        );
        if (
          text(payment.payment_type) !== (customer ? 'receive' : 'pay') ||
          !(
            allowed.accounts.includes(paidAccount) ||
            (allowed.advance === paidAccount &&
              flag(payment.book_advance_payments_in_separate_party_account))
          )
        )
          return fail(
            'ACCOUNTING_RECON_SOURCE_DIRECTION',
            `The payment ${text(payment.number) ?? row.referenceName} is not on this account or not of the kind that pays this party's invoices.`,
            cell(index, 'referenceName'),
          );
        left = numberOf(payment.unallocated_amount);
        if (
          row.unreconciledAmount != null &&
          roundTo(row.unreconciledAmount, precision) !== roundTo(left, precision)
        )
          fail(
            'ACCOUNTING_RECON_ENTRY_MODIFIED',
            'The payment was changed after you pulled it: read the list again.',
            cell(index, 'unreconciledAmount'),
            { unallocated: left },
          );
      } else if (row.referenceType === JOURNAL_TYPE) {
        journalLines ??= await openJournalLines(tx, {
          partyType: input.partyType,
          party: input.party,
          account: input.receivablePayableAccount,
        });
        const line = journalLines.find(
          (item) =>
            item.entryId === row.referenceName && item.lineId === row.referenceRow,
        );
        if (!line)
          return fail(
            'ACCOUNTING_RECON_ENTRY_MODIFIED',
            'The journal entry line was changed after you pulled it, or is not open on this account: read the list again.',
            cell(index, 'referenceRow'),
          );
        left = line.amount;
        if (
          row.unreconciledAmount != null &&
          roundTo(row.unreconciledAmount, precision) !== roundTo(left, precision)
        )
          fail(
            'ACCOUNTING_RECON_ENTRY_MODIFIED',
            'The journal entry line was changed after you pulled it: read the list again.',
            cell(index, 'unreconciledAmount'),
            { left },
          );
      } else {
        // A return invoice: what it still holds, below zero.
        const spec = specOfType(row.referenceType)!;
        const note = (await knex(tableOf(spec.type))
          .select('*')
          .where('id', row.referenceName)
          .first()) as Row | undefined;
        if (!note)
          return fail(
            'ACCOUNTING_RECON_SOURCE_NOT_FOUND',
            `The return invoice ${row.referenceName} does not exist.`,
            cell(index, 'referenceName'),
          );
        if (note.status !== 'approved' || note.posting_status !== 'posted')
          return fail(
            'ACCOUNTING_RECON_SOURCE_NOT_APPROVED',
            `The return invoice ${text(note.number) ?? row.referenceName} is not approved.`,
            cell(index, 'referenceName'),
          );
        if (!flag(note.is_return))
          return fail(
            'ACCOUNTING_RECON_RETURN_REQUIRED',
            `The invoice ${text(note.number) ?? row.referenceName} is not a return.`,
            cell(index, 'referenceName'),
          );
        if (
          spec.party !== input.partyType ||
          text(note[spec.party]) !== input.party ||
          text(note[spec.accountField === 'debitTo' ? 'debit_to' : 'credit_to']) !==
            input.receivablePayableAccount
        )
          return fail(
            'ACCOUNTING_RECON_SOURCE_PARTY_MISMATCH',
            `The return invoice ${text(note.number) ?? row.referenceName} is another party's or on another account.`,
            cell(index, 'referenceName'),
          );
        left = -numberOf(note.outstanding_amount);
        if (
          row.unreconciledAmount != null &&
          roundTo(row.unreconciledAmount, precision) !== roundTo(left, precision)
        )
          fail(
            'ACCOUNTING_RECON_ENTRY_MODIFIED',
            'The return invoice was changed after you pulled it: read the list again.',
            cell(index, 'unreconciledAmount'),
            { left },
          );
      }
      if (roundTo(sum, precision) > roundTo(left, precision))
        fail(
          'ACCOUNTING_RECON_PAYMENT_EXCEEDS',
          `Only ${left} is left to give on this payment; ${sum} is allocated.`,
          cell(index, 'allocatedAmount'),
          { left },
        );
    }
    return invoices;
  }

  /** The payments and the journal entries, in one transaction. */
  private async applySources(
    tx: DatabaseConnection,
    input: ReconcileInput,
    all: ReconcileInput['allocations'],
    actorId: string,
  ): Promise<{ type: string; id: string; number: string | null }[]> {
    const company = await readCompany(tx);
    const precision = precisionOf(company.defaultCurrency);
    const amountDigits = await amountPrecision(tx, input.receivablePayableAccount);
    const keys = await lockKeys(tx, input);
    const locked = await lockEntries(tx, keys);
    const whole: ReconcileInput = { ...input, allocations: all };
    // Read again under the lock: another reconciliation may have taken the amounts since the first look.
    const invoices = await this.check(tx, whole, input.allocations);
    const customer = input.partyType === 'customer';
    const posting = this.deps.posting();
    const consumed = new Map<string, number>();
    const booked = new Set<string>();
    const changes = new Map<
      string,
      { type: string; id: string; number: string | null; with: Row[] }
    >();
    const note = (type: string, id: string, other: Row): void => {
      const key = `${type}:${id}`;
      const entry = changes.get(key) ?? {
        type,
        id,
        number: locked.get(docKey(type, id))?.number ?? null,
        with: [],
      };
      entry.with.push(other);
      changes.set(key, entry);
    };
    for (const row of input.allocations) {
      const index = all.indexOf(row);
      const amount = roundTo(numberOf(row.allocatedAmount), amountDigits);
      const invoice = invoices.get(`${row.invoiceType}:${row.invoiceNumber}`)!;
      if (row.referenceType === PAYMENT_TYPE) {
        await allocateToReference(tx, posting, {
          paymentEntryId: row.referenceName,
          referenceType: invoice.type,
          referenceName: invoice.id,
          amount,
          precision,
          details: {
            totalAmount: invoice.total,
            outstandingAmount: invoice.outstanding,
            dueDate: invoice.dueDate,
            billNo: invoice.billNo,
            account: input.receivablePayableAccount,
            accountType: customer ? 'receivable' : 'payable',
            postingDate: invoice.postingDate,
            exchangeRate: invoice.exchangeRate ?? 1,
          },
        });
        const paymentId = row.referenceName;
        const book = this.deps.exchangeGainLoss;
        if (book && !booked.has(paymentId)) {
          booked.add(paymentId);
          tx.afterCommit(async () => {
            await book(paymentId, actorId).catch(() => undefined);
          });
        }
      } else {
        const key = `${row.referenceName}:${row.referenceRow}`;
        const before = consumed.get(key) ?? 0;
        await splitJournalLine(tx, posting, {
          entryId: row.referenceName,
          lineId: String(row.referenceRow),
          referenceType: invoice.type,
          referenceName: invoice.id,
          amount,
          precision: amountDigits,
          seen:
            row.unreconciledAmount == null
              ? null
              : roundTo(row.unreconciledAmount - before, amountDigits),
          party: { type: input.partyType, id: input.party },
          account: input.receivablePayableAccount,
          field: cell(index, 'referenceRow'),
        });
        consumed.set(key, before + amount);
      }
      const pay = locked.get(docKey(row.referenceType, row.referenceName));
      note(row.referenceType, row.referenceName, {
        type: invoice.type,
        id: invoice.id,
        number: invoice.number,
        amount,
      });
      note(invoice.type, invoice.id, {
        type: row.referenceType,
        id: row.referenceName,
        number: pay?.number ?? null,
        amount,
      });
    }
    const audit = this.deps.audit();
    for (const change of changes.values())
      await audit?.record(tx, {
        category: 'data',
        action: 'accounting.reconcile',
        objectType: change.type,
        objectId: change.id,
        ...(change.number ? { objectLabel: change.number } : {}),
        changes: { details: { reconciledWith: change.with } },
        links: change.with.map((item) => ({
          type: String(item.type),
          id: String(item.id),
        })),
      });
    return [...changes.values()].map(({ type, id, number }) => ({ type, id, number }));
  }

  /**
   * `reconcile_dr_cr_note` (:865): a return invoice that still holds a credit pays an invoice through a credit note (sales) or a
   * debit note (purchase): a journal entry of two lines on the party's account, the first naming the invoice it pays, the second
   * the return invoice, made and approved at once, marked as made by the system. The document service opens its own transactions,
   * so the note is made with the caller's own rights (create and submit on journal entries) and is not part of the transaction of
   * the payments.
   */
  private async makeNote(
    caller: DocumentCaller,
    input: ReconcileInput,
    row: AllocationInput,
  ): Promise<{
    note: { id: string; number: string | null };
    vouchers: { type: string; id: string; number: string | null }[];
  }> {
    const connection = this.deps.database();
    const company = await readCompany(connection);
    const precision = await amountPrecision(connection, input.receivablePayableAccount);
    const customer = input.partyType === 'customer';
    const amount = roundTo(numberOf(row.allocatedAmount), precision);
    // Read again, now that the payments before it have been applied.
    const one: ReconcileInput = { ...input, allocations: input.allocations };
    const invoices = await this.check(connection, one, [row]);
    const invoice = invoices.get(`${row.invoiceType}:${row.invoiceNumber}`)!;
    const returnSpec = specOfType(row.referenceType)!;
    const knex = await connection.client<Knex>();
    const returned = (await knex(tableOf(returnSpec.type))
      .select('number')
      .where('id', row.referenceName)
      .first()) as Row | undefined;
    const side = customer ? 'creditInAccountCurrency' : 'debitInAccountCurrency';
    const other = customer ? 'debitInAccountCurrency' : 'creditInAccountCurrency';
    const common = {
      account: input.receivablePayableAccount,
      partyType: input.partyType,
      party: input.party,
      costCenter: row.costCenter ?? invoice.costCenter ?? company.costCenter,
      // B17: a note on a foreign account is at the rate of the invoice it pays.
      ...(invoice.exchangeRate && invoice.exchangeRate !== 1
        ? { exchangeRate: invoice.exchangeRate }
        : {}),
    };
    const documents = this.deps.documents();
    const made = await documents.create(caller, JOURNAL_TYPE, {
      values: {
        voucherType: customer ? 'creditNote' : 'debitNote',
        postingDate: row.debitOrCreditNotePostingDate || today(),
        customRemark: true,
        remark: `${amount} ${returned ? text(returned.number) : row.referenceName} -> ${invoice.number ?? invoice.id}`,
      },
      lines: {
        accounts: [
          {
            values: {
              ...common,
              [side]: amount,
              referenceType: invoice.type,
              referenceName: invoice.id,
              userRemark: `${amount} against ${invoice.number ?? invoice.id}`,
            },
          },
          {
            values: {
              ...common,
              [other]: amount,
              referenceType: row.referenceType,
              referenceName: row.referenceName,
              userRemark: `${amount} from ${text(returned?.number) ?? row.referenceName}`,
            },
          },
        ],
      },
    });
    const id = String(made.id);
    // `is_system_generated`: the document service never takes it from a client, so it is set here, before the approval.
    await connection.query
      .updateTable(JOURNAL_COLLECTION)
      .set({ isSystemGenerated: true })
      .where('id', '=', id)
      .execute();
    try {
      await documents.transition(caller, JOURNAL_TYPE, id, 'submit');
    } catch (error) {
      // A note that was not approved is a draft nobody asked for.
      await documents.remove(caller, JOURNAL_TYPE, id).catch(() => undefined);
      throw error;
    }
    const approved = (await knex('journal_entries')
      .select('number')
      .where('id', id)
      .first()) as Row | undefined;
    const number = text(approved?.number);
    const pairs = [
      { type: invoice.type, id: invoice.id, number: invoice.number, with: row },
      {
        type: row.referenceType,
        id: row.referenceName,
        number: text(returned?.number),
        with: null,
      },
    ];
    for (const item of pairs)
      await this.deps.audit()?.recordStandalone({
        category: 'data',
        action: 'accounting.reconcile',
        objectType: item.type,
        objectId: item.id,
        ...(item.number ? { objectLabel: item.number } : {}),
        changes: {
          details: {
            reconciledWith: [
              item.with
                ? { type: row.referenceType, id: row.referenceName, amount }
                : { type: invoice.type, id: invoice.id, amount },
            ],
            note: { type: JOURNAL_TYPE, id, number },
          },
        },
        links: [{ type: JOURNAL_TYPE, id }],
      });
    return {
      note: { id, number },
      vouchers: [
        { type: invoice.type, id: invoice.id, number: invoice.number },
        { type: row.referenceType, id: row.referenceName, number: text(returned?.number) },
        { type: JOURNAL_TYPE, id, number },
      ],
    };
  }
}


export const reconciliationServiceToken: ServiceToken<ReconciliationService> =
  createServiceToken<ReconciliationService>('erp2.reconciliation');
