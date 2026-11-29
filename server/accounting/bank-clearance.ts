import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { BT, BTP, knexOf, VOUCHER_TABLES } from './bank-allocation.js';
import { BANK_VOUCHER_TYPES } from './bank-types.js';
import { readCompany } from './company.js';
import { AccountingError, type AccountingErrorReason } from './errors.js';
import { numberOf } from './posting-math.js';
import { dateText, text } from './records.js';

/**
 * The bank clearance tool (bank_clearance.py): the vouchers of a bank ledger account that wait for a clearance date, and the
 * rules for changing one (`validate_clearance_date`, `has_clearance_date_changed`). A voucher's `clearanceDate` is the day the
 * bank cleared it; the reconciliation tool sets it when a transaction takes the voucher's whole bank amount.
 * Point-of-sale payments of ERPNext's Sales Invoice are not made, so `include_pos_transactions` has nothing to add.
 */

type Row = Record<string, unknown>;

const refuse = (
  reason: AccountingErrorReason,
  message: string,
  field?: string,
  metadata?: Readonly<Record<string, unknown>>,
): never => {
  throw new AccountingError(reason, message, field, metadata);
};

export interface ClearanceEntry {
  readonly paymentDocument: string;
  readonly paymentEntry: string;
  readonly number: string | null;
  readonly chequeNumber: string | null;
  readonly chequeDate: string | null;
  readonly postingDate: string;
  readonly debit: number;
  readonly credit: number;
  readonly amount: number;
  readonly againstAccount: string | null;
  readonly clearanceDate: string | null;
  readonly accountCurrency: string | null;
}

export interface ClearanceQuery {
  readonly account: string;
  readonly fromDate: string;
  readonly toDate: string;
  readonly includeReconciledEntries?: boolean | undefined;
  /** Only these vouchers (the tool's check of the rows it is given). */
  readonly only?: readonly { type: string; id: string }[] | undefined;
}

const entryOf = (document: string, row: Row): ClearanceEntry => {
  const debit = numberOf(row.debit);
  const credit = numberOf(row.credit);
  return {
    paymentDocument: document,
    paymentEntry: String(row.id),
    number: text(row.number),
    chequeNumber: text(row.cheque_number),
    chequeDate: dateText(row.cheque_date),
    postingDate: dateText(row.posting_date) ?? '',
    debit,
    credit,
    amount: debit - credit,
    againstAccount: text(row.against_account),
    clearanceDate: dateText(row.clearance_date),
    accountCurrency: text(row.account_currency),
  };
};

/** `get_payment_entries_for_bank_clearance`: journal entries, payment entries and paid purchase invoices of the account. */
export async function clearanceEntries(
  knex: Knex,
  query: ClearanceQuery,
  company: { defaultCurrency: string },
): Promise<ClearanceEntry[]> {
  if (!query.fromDate || !query.toDate)
    refuse('ACCOUNTING_BANK_DATE_RANGE', 'From Date and To Date are Mandatory', 'fromDate');
  if (query.fromDate > query.toDate)
    refuse('ACCOUNTING_BANK_DATE_RANGE', 'From Date cannot be greater than To Date', 'fromDate');
  const only = (type: string): string[] | undefined =>
    query.only?.filter((item) => item.type === type).map((item) => item.id);
  const out: ClearanceEntry[] = [];

  if (!query.only || only('journalEntry')?.length) {
    const builder = knex('journal_entry_accounts as jea')
      .join('journal_entries as je', 'je.id', 'jea.document_id')
      .select(
        'je.id',
        knex.raw('max(je.number) as number'),
        knex.raw('max(je.cheque_no) as cheque_number'),
        knex.raw('max(je.cheque_date) as cheque_date'),
        knex.raw('sum(jea.debit_in_account_currency) as debit'),
        knex.raw('sum(jea.credit_in_account_currency) as credit'),
        knex.raw('max(je.posting_date) as posting_date'),
        knex.raw('max(jea.against_account) as against_account'),
        knex.raw('max(je.clearance_date) as clearance_date'),
        knex.raw('max(jea.account_currency) as account_currency'),
      )
      .where('jea.account', query.account)
      .where('je.status', 'approved')
      .where('je.posting_date', '>=', query.fromDate)
      .where('je.posting_date', '<=', query.toDate)
      .where((inner) => {
      inner.where('je.is_opening', false).orWhereNull('je.is_opening');
    })
      .groupBy('jea.account', 'je.id');
    if (query.only) builder.whereIn('je.id', only('journalEntry') ?? []);
    if (!query.includeReconciledEntries) builder.whereNull('je.clearance_date');
    for (const row of (await builder) as Row[]) out.push(entryOf('journalEntry', row));
  }

  if (!query.only || only('paymentEntry')?.length) {
    const builder = knex('payment_entries as pe')
      .select(
        'pe.id',
        'pe.number',
        'pe.cheque_no as cheque_number',
        'pe.cheque_date',
        knex.raw('case when pe.paid_from = ? then pe.paid_amount_after_tax else 0 end as credit', [
          query.account,
        ]),
        knex.raw('case when pe.paid_from = ? then 0 else pe.received_amount_after_tax end as debit', [
          query.account,
        ]),
        'pe.posting_date',
        knex.raw(
          'coalesce(pe.party, case when pe.paid_from = ? then pe.paid_to else pe.paid_from end) as against_account',
          [query.account],
        ),
        'pe.clearance_date',
        knex.raw(
          'case when pe.paid_to = ? then pe.paid_to_account_currency else pe.paid_from_account_currency end as account_currency',
          [query.account],
        ),
      )
      .where('pe.status', 'approved')
      .where((inner) => {
      inner.where('pe.paid_from', query.account).orWhere('pe.paid_to', query.account);
    })
      .where('pe.posting_date', '>=', query.fromDate)
      .where('pe.posting_date', '<=', query.toDate);
    if (query.only) builder.whereIn('pe.id', only('paymentEntry') ?? []);
    if (!query.includeReconciledEntries) builder.whereNull('pe.clearance_date');
    for (const row of (await builder) as Row[]) out.push(entryOf('paymentEntry', row));
  }

  if (!query.only || only('purchaseInvoice')?.length) {
    const account = (await knex('accounts')
      .select('account_currency')
      .where('id', query.account)
      .first()) as Row | undefined;
    const inCompany = text(account?.account_currency) === company.defaultCurrency;
    const builder = knex('purchase_invoices as pi')
      .select(
        'pi.id',
        'pi.number',
        knex.raw(`${inCompany ? 'pi.base_paid_amount' : 'pi.paid_amount'} as credit`),
        'pi.posting_date',
        'pi.supplier as against_account',
        'pi.bill_no as cheque_number',
        'pi.clearance_date',
        knex.raw('? as account_currency', [text(account?.account_currency)]),
        knex.raw('0 as debit'),
      )
      .where('pi.status', 'approved')
      .where('pi.is_paid', true)
      .where('pi.cash_bank_account', query.account)
      .where('pi.posting_date', '>=', query.fromDate)
      .where('pi.posting_date', '<=', query.toDate);
    if (query.only) builder.whereIn('pi.id', only('purchaseInvoice') ?? []);
    if (!query.includeReconciledEntries) builder.whereNull('pi.clearance_date');
    for (const row of (await builder) as Row[]) out.push(entryOf('purchaseInvoice', row));
  }

  return out.sort(
    (a, b) =>
      a.postingDate.localeCompare(b.postingDate) ||
      b.paymentEntry.localeCompare(a.paymentEntry),
  );
}

/** `get_payment_entries`: the list the tool shows, paged. */
export async function listClearance(
  tx: DatabaseConnection,
  query: ClearanceQuery & { readonly limit: number; readonly offset: number },
): Promise<{ rows: ClearanceEntry[]; hasMore: boolean }> {
  const knex = await knexOf(tx);
  const company = await readCompany(tx);
  const all = await clearanceEntries(knex, query, { defaultCurrency: company.defaultCurrency });
  return {
    rows: all.slice(query.offset, query.offset + query.limit),
    hasMore: all.length > query.offset + query.limit,
  };
}

interface VoucherFacts {
  readonly type: string;
  readonly id: string;
  readonly number: string | null;
  readonly status: string;
  readonly postingDate: string | null;
  readonly chequeDate: string | null;
  readonly clearanceDate: string | null;
}

async function voucherFacts(knex: Knex, type: string, id: string): Promise<VoucherFacts> {
  const table = VOUCHER_TABLES[type];
  if (!table || !(BANK_VOUCHER_TYPES as readonly string[]).includes(type))
    return refuse(
      'ACCOUNTING_BANK_CLEARANCE_TYPE',
      `${type} is not a voucher this tool can clear`,
      'paymentDocument',
    );
  const row = (await knex(table).where('id', id).first()) as Row | undefined;
  if (!row)
    return refuse(
      'ACCOUNTING_BANK_VOUCHER_NOT_FOUND',
      `${type} ${id} does not exist.`,
      'paymentEntry',
    );
  return {
    type,
    id,
    number: text(row.number),
    status: String(row.status),
    postingDate: dateText(row.posting_date),
    chequeDate: dateText(row.cheque_date),
    clearanceDate: dateText(row.clearance_date),
  };
}

/**
 * `validate_clearance_date`: only an approved voucher is cleared; the day is not before its posting date or its cheque date; a
 * voucher a bank transaction holds is unreconciled first.
 */
export async function validateClearanceDate(
  knex: Knex,
  voucher: VoucherFacts,
  clearanceDate: string | null,
  label: string,
  chequeDate?: string | null,
): Promise<void> {
  if (voucher.status !== 'approved')
    refuse(
      'ACCOUNTING_BANK_VOUCHER_NOT_APPROVED',
      `${label}: Only submitted vouchers can be cleared.`,
      'paymentEntry',
    );
  if ((voucher.clearanceDate ?? null) === (clearanceDate ?? null)) return;
  if (clearanceDate) {
    if (voucher.postingDate && clearanceDate < voucher.postingDate)
      refuse(
        'ACCOUNTING_BANK_CLEARANCE_BEFORE_POSTING',
        `${label}: Clearance date cannot be before posting date.`,
        'clearanceDate',
      );
    const cheque = chequeDate ?? voucher.chequeDate;
    if (cheque && clearanceDate < cheque)
      refuse(
        'ACCOUNTING_BANK_CLEARANCE_DATES',
        `${label}: Clearance date cannot be before cheque date.`,
        'clearanceDate',
      );
  }
  // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- knex answers `any`
  const held = await knex(`${BTP} as p`)
    .join(`${BT} as b`, 'b.id', 'p.document_id')
    .select('b.id')
    .where('b.status', 'approved')
    .where({ 'p.payment_document': voucher.type, 'p.payment_entry': voucher.id })
    .whereNot('p.allocated_amount', 0)
    .first();
  if (held)
    refuse(
      'ACCOUNTING_BANK_CLEARANCE_RECONCILED',
      `${label}: Unreconcile the voucher from its Bank Transaction before changing the clearance date.`,
      'paymentEntry',
    );
}

export interface ClearanceChange {
  readonly paymentDocument: string;
  readonly paymentEntry: string;
  readonly clearanceDate: string | null;
}

export interface ClearanceDone {
  readonly type: string;
  readonly id: string;
  readonly number: string | null;
  readonly from: string | null;
  readonly to: string | null;
}

/**
 * `update_clearance_date` of the bank clearance tool: for each row that has a date (or any row when reconciled entries are
 * included) the voucher must be one the filters list; the change is checked and then written. Returns what changed, with the old
 * date, for the audit trail.
 */
export async function updateClearanceDates(
  tx: DatabaseConnection,
  query: Omit<ClearanceQuery, 'only'>,
  rows: readonly ClearanceChange[],
): Promise<ClearanceDone[]> {
  const knex = await knexOf(tx);
  const company = await readCompany(tx);
  const wanted = rows.filter((row) => row.clearanceDate || query.includeReconciledEntries);
  const available = new Map(
    (
      await clearanceEntries(
        knex,
        {
          ...query,
          only: wanted.map((row) => ({ type: row.paymentDocument, id: row.paymentEntry })),
        },
        { defaultCurrency: company.defaultCurrency },
      )
    ).map((entry) => [`${entry.paymentDocument}|${entry.paymentEntry}`, entry]),
  );
  const changes: { facts: VoucherFacts; to: string | null }[] = [];
  for (const [index, row] of wanted.entries()) {
    const entry = available.get(`${row.paymentDocument}|${row.paymentEntry}`);
    if (!entry)
      refuse(
        'ACCOUNTING_BANK_CLEARANCE_NOT_BANK',
        `Row ${index + 1}: Voucher is not eligible for clearance with the selected filters.`,
        'rows',
        { row: index + 1 },
      );
    const facts = await voucherFacts(knex, row.paymentDocument, row.paymentEntry);
    const to = row.clearanceDate || null;
    if ((facts.clearanceDate ?? null) === to) continue;
    await validateClearanceDate(knex, facts, to, `Row ${index + 1}`, entry?.chequeDate ?? null);
    changes.push({ facts, to });
  }
  const done: ClearanceDone[] = [];
  for (const { facts, to } of changes) {
    await knex(VOUCHER_TABLES[facts.type]).where('id', facts.id).update({ clearance_date: to });
    done.push({ type: facts.type, id: facts.id, number: facts.number, from: facts.clearanceDate, to });
  }
  return done;
}

/** `update_clearance_date` and `clear_clearing_date` of the reconciliation tool: one voucher, a date or none. */
export async function setVoucherClearance(
  tx: DatabaseConnection,
  type: string,
  id: string,
  clearanceDate: string | null,
): Promise<ClearanceDone | null> {
  const knex = await knexOf(tx);
  const facts = await voucherFacts(knex, type, id);
  await validateClearanceDate(knex, facts, clearanceDate, `${type} ${facts.number ?? id}`);
  if ((facts.clearanceDate ?? null) === (clearanceDate ?? null)) return null;
  await knex(VOUCHER_TABLES[type]).where('id', id).update({ clearance_date: clearanceDate });
  return { type, id, number: facts.number, from: facts.clearanceDate, to: clearanceDate };
}
