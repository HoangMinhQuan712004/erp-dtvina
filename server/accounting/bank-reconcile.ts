import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import {
  allocateRows,
  BT,
  BTP,
  delinkRow,
  knexOf,
  ledgerAccountOf,
  moneyKey,
  paidAtOnceMoney,
  refKey,
  refreshAmounts,
  setClearance,
  totalAllocated,
  VOUCHER_TABLES,
} from './bank-allocation.js';
import {
  BANK_ROW_DOCUMENTS,
  BANK_TRANSACTION,
  BANK_VOUCHER_TYPES,
  type BankRowDocument,
} from './bank-types.js';
import { bankCurrency } from './debt-currency.js';
import { readCompany } from './company.js';
import { AccountingError, type AccountingErrorReason } from './errors.js';
import { numberOf, precisionOf } from './posting-math.js';
import { dateText, flag, text } from './records.js';

/**
 * The reconciliation tool's functions (bank_reconciliation_tool.py): the list of transactions, the suggestions
 * (`get_linked_payments` and its ranking), the match of one transaction with vouchers (`reconcile_vouchers`), taking a match away
 * (`unreconcile_transaction`, `unreconcile_transaction_entry`, `remove_from_bank_transaction`), the transfer candidate
 * (`search_for_transfer_transaction`) and the older transactions (`get_older_unreconciled_transactions`). Every function that
 * writes takes the transaction `tx` of the call; the service (`bank-service.ts`) opens it, with the receipt of the request.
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

export const precisionOfCompany = async (
  tx: DatabaseConnection,
): Promise<number> => precisionOf((await readCompany(tx)).defaultCurrency);

/** `validate_date_range`: from is not after to (the dates of the reference filter when it is on). */
export function validateDateRange(input: {
  readonly fromDate?: string | null | undefined;
  readonly toDate?: string | null | undefined;
  readonly filterByReferenceDate?: boolean | undefined;
  readonly fromReferenceDate?: string | null | undefined;
  readonly toReferenceDate?: string | null | undefined;
}): void {
  const reference = Boolean(input.filterByReferenceDate);
  const from = reference ? input.fromReferenceDate : input.fromDate;
  const to = reference ? input.toReferenceDate : input.toDate;
  if (from && to && from > to)
    refuse(
      'ACCOUNTING_BANK_DATE_RANGE',
      reference
        ? 'From Reference Date cannot be greater than To Reference Date'
        : 'From Date cannot be greater than To Date',
      reference ? 'fromReferenceDate' : 'fromDate',
    );
}

// ---------------------------------------------------------------------------------------------------------------------
// get_bank_transactions

export interface TransactionQuery {
  readonly bankAccount: string;
  readonly fromDate?: string | undefined;
  readonly toDate?: string | undefined;
  readonly allTransactions?: boolean | undefined;
  readonly limit: number;
  readonly offset: number;
}

const TRANSACTION_COLUMNS = [
  'id',
  'number',
  'date',
  'deposit',
  'withdrawal',
  'currency',
  'description',
  'transaction_type',
  'bank_account',
  'allocated_amount',
  'unallocated_amount',
  'reference_number',
  'party_type',
  'party',
  'bank_transaction_status',
  'matched_transaction_rule',
];

export function transactionView(row: Row): Row {
  return {
    id: String(row.id),
    number: text(row.number),
    date: dateText(row.date),
    deposit: numberOf(row.deposit),
    withdrawal: numberOf(row.withdrawal),
    currency: text(row.currency),
    description: text(row.description),
    transactionType: text(row.transaction_type),
    bankAccount: text(row.bank_account),
    allocatedAmount: numberOf(row.allocated_amount),
    unallocatedAmount: numberOf(row.unallocated_amount),
    referenceNumber: text(row.reference_number),
    partyType: text(row.party_type),
    party: text(row.party),
    status: text(row.bank_transaction_status),
    matchedTransactionRule: text(row.matched_transaction_rule),
  };
}

/** `get_bank_transactions`: the approved transactions of the account, those with something unallocated unless all are asked for. */
export async function listTransactions(
  tx: DatabaseConnection,
  query: TransactionQuery,
): Promise<{ rows: Row[]; hasMore: boolean }> {
  validateDateRange(query);
  const knex = await knexOf(tx);
  const builder = knex(BT)
    .select(TRANSACTION_COLUMNS)
    .where('bank_account', query.bankAccount)
    .where('status', 'approved');
  if (!query.allTransactions) builder.where('unallocated_amount', '>', 0);
  if (query.toDate) builder.where('date', '<=', query.toDate);
  if (query.fromDate) builder.where('date', '>=', query.fromDate);
  const rows = (await builder
    .orderBy('date')
    .orderBy('id')
    .limit(query.limit + 1)
    .offset(query.offset)) as Row[];
  return {
    rows: rows.slice(0, query.limit).map(transactionView),
    hasMore: rows.length > query.limit,
  };
}

/** `get_older_unreconciled_transactions`: how many approved transactions before the date still have something unallocated. */
export async function olderUnreconciled(
  tx: DatabaseConnection,
  bankAccount: string,
  fromDate: string,
): Promise<{ count: number; oldestDate: string | null }> {
  const knex = await knexOf(tx);
  const counted = await knex(BT)
    .where({ bank_account: bankAccount, status: 'approved' })
    .where('date', '<', fromDate)
    .where('unallocated_amount', '>', 0)
    .count({ count: '*' })
    .min({ oldest: 'date' })
    .first();
  const count = numberOf(counted?.count);
  return { count, oldestDate: count ? dateText(counted?.oldest) : null };
}

/**
 * `update_bank_transaction`: the reference number and the party of an approved transaction (a save of the approved document).
 * The party type and party go together.
 */
export async function updateTransaction(
  tx: DatabaseConnection,
  id: string,
  input: {
    readonly referenceNumber: string | null;
    readonly partyType: string | null;
    readonly party: string | null;
  },
): Promise<Row> {
  const knex = await knexOf(tx);
  const row = (await knex(BT).where('id', id).forUpdate().first()) as
    Row | undefined;
  if (!row || row.status === 'cancelled')
    refuse(
      'ACCOUNTING_BANK_NOT_APPROVED',
      'The bank transaction is cancelled.',
      'id',
    );
  if (Boolean(input.partyType) !== Boolean(input.party))
    refuse(
      'ACCOUNTING_BANK_PARTY_REQUIRED',
      'Party Type and Party go together.',
      input.partyType ? 'party' : 'partyType',
    );
  if (input.partyType && input.party) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- knex answers `any`
    const found = await knex(
      input.partyType === 'supplier' ? 'suppliers' : 'customers',
    )
      .select('id')
      .where('id', input.party)
      .first();
    if (!found)
      refuse(
        'ACCOUNTING_BANK_PARTY_REQUIRED',
        'The party does not exist.',
        'party',
      );
  }
  await knex(BT).where('id', id).update({
    reference_number: input.referenceNumber,
    party_type: input.partyType,
    party: input.party,
  });
  return transactionView((await knex(BT).where('id', id).first()) as Row);
}

// ---------------------------------------------------------------------------------------------------------------------
// get_linked_payments

export interface SuggestionOptions {
  readonly documentTypes: readonly string[];
  readonly fromDate?: string | null | undefined;
  readonly toDate?: string | null | undefined;
  readonly filterByReferenceDate?: boolean | undefined;
  readonly fromReferenceDate?: string | null | undefined;
  readonly toReferenceDate?: string | null | undefined;
  /** `frappe.flags.auto_reconcile_vouchers`: only a voucher with the same reference counts. */
  readonly autoReconcile?: boolean | undefined;
}

export interface Suggestion {
  readonly rank: number;
  readonly paymentDocument: string;
  readonly id: string;
  readonly number: string | null;
  readonly paidAmount: number;
  readonly referenceNo: string | null;
  readonly referenceDate: string | null;
  readonly party: string | null;
  readonly partyType: string | null;
  /** The party's name (the screen shows it; ERPNext's dialog shows the party's name column). */
  readonly partyName: string | null;
  readonly postingDate: string | null;
  readonly currency: string | null;
}

const suggestionOf = (document: string, row: Row): Suggestion => ({
  rank: numberOf(row.rank),
  paymentDocument: document,
  id: String(row.id),
  number: text(row.number),
  paidAmount: numberOf(row.paid_amount),
  referenceNo: text(row.reference_no),
  referenceDate: dateText(row.reference_date),
  party: text(row.party),
  partyType: text(row.party_type),
  partyName: null,
  postingDate: dateText(row.posting_date),
  currency: text(row.currency),
});

/** The names of the customers and suppliers the vouchers name (one query for each kind). */
async function partyNames(
  knex: Knex,
  items: readonly Suggestion[],
): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  for (const [type, table] of [
    ['customer', 'customers'],
    ['supplier', 'suppliers'],
  ] as const) {
    const ids = [
      ...new Set(
        items
          .filter((item) => item.partyType === type && item.party)
          .map((item) => item.party!),
      ),
    ];
    if (!ids.length) continue;
    for (const row of (await knex(table)
      .select('id', 'name')
      .whereIn('id', ids)) as Row[])
      names.set(`${type}:${String(row.id)}`, String(row.name));
  }
  return names;
}

/** SQL for `case when <column> = ? and ? is not null then 1 else 0 end`: a null value never ranks (ERPNext compares with NULL). */
const equalRank = (knex: Knex, column: string, value: unknown): Knex.Raw =>
  value === null || value === undefined || value === ''
    ? knex.raw('0')
    : knex.raw(`case when ${column} = ? then 1 else 0 end`, [
        value as string | number,
      ]);

const dateFilter = (
  builder: Knex.QueryBuilder,
  column: string,
  from: string | null | undefined,
  to: string | null | undefined,
): void => {
  if (from) builder.where(column, '>=', from);
  if (to) builder.where(column, '<=', to);
};

/**
 * `get_linked_payments` for an approved transaction: the vouchers that could be its match, best first (`rank` is 1 plus one point
 * for the same reference, for the same amount and for the same party), each with what it still has to give once the transactions
 * that already hold it are subtracted (`subtract_allocations`).
 */
export async function linkedPayments(
  tx: DatabaseConnection,
  id: string,
  options: SuggestionOptions,
): Promise<Suggestion[]> {
  validateDateRange(options);
  const knex = await knexOf(tx);
  const txn = (await knex(BT).where('id', id).first()) as Row | undefined;
  if (!txn || txn.status === 'cancelled')
    return refuse(
      'ACCOUNTING_BANK_NOT_APPROVED',
      'The bank transaction is not approved.',
      'id',
    );
  const ledger = await ledgerAccountOf(knex, text(txn.bank_account));
  const companyCurrency = (await readCompany(tx)).defaultCurrency;
  // Vouchers of another currency are another bank account's, also when both stand on one ledger account.
  const accountCurrency =
    (await bankCurrency(tx, String(txn.bank_account), companyCurrency))
      ?.currency ?? companyCurrency;
  const inCurrency =
    (column: string) =>
    (builder: Knex.QueryBuilder): void => {
      void builder.where(column, accountCurrency);
      if (accountCurrency === companyCurrency) void builder.orWhereNull(column);
    };
  const types = options.documentTypes;
  const exact = types.includes('exactMatch');
  const deposit = numberOf(txn.deposit) > 0;
  const withdrawal = numberOf(txn.withdrawal) > 0;
  const unallocated = numberOf(txn.unallocated_amount);
  const reference = text(txn.reference_number);
  const partyType = text(txn.party_type);
  const party = text(txn.party);
  const byReference = Boolean(options.filterByReferenceDate);
  const out: Suggestion[] = [];

  if (types.includes('paymentEntry')) {
    const kind = deposit ? 'receive' : 'pay';
    const side = deposit ? 'paid_to' : 'paid_from';
    const amount = deposit
      ? 'received_amount_after_tax'
      : 'paid_amount_after_tax';
    const currency = deposit
      ? 'paid_to_account_currency'
      : 'paid_from_account_currency';
    const builder = knex('payment_entries as pe')
      .select(
        'pe.id',
        'pe.number',
        knex.raw(`${amount} as paid_amount`),
        'pe.cheque_no as reference_no',
        'pe.cheque_date as reference_date',
        'pe.party',
        'pe.party_type',
        'pe.posting_date',
        knex.raw(`${currency} as currency`),
        knex.raw('(? + ? + ? + 1) as rank', [
          equalRank(knex, 'pe.cheque_no', reference),
          exact
            ? knex.raw('1')
            : knex.raw(`case when ${amount} = ? then 1 else 0 end`, [
                unallocated,
              ]),
          partyType && party
            ? knex.raw(
                'case when pe.party_type = ? and pe.party = ? then 1 else 0 end',
                [partyType, party],
              )
            : knex.raw('0'),
        ] as never),
      )
      .where('pe.status', 'approved')
      .whereIn('pe.payment_type', [kind, 'internalTransfer'])
      .whereNull('pe.clearance_date')
      .where(`pe.${side}`, ledger)
      .where(inCurrency(`pe.${currency}`));
    if (exact) builder.where(knex.raw(`${amount} = ?`, [unallocated]));
    else builder.where(knex.raw(`${amount} > 0`));
    dateFilter(
      builder,
      byReference ? 'pe.cheque_date' : 'pe.posting_date',
      byReference ? options.fromReferenceDate : options.fromDate,
      byReference ? options.toReferenceDate : options.toDate,
    );
    if (options.autoReconcile && reference)
      builder.where('pe.cheque_no', reference);
    else if (options.autoReconcile) builder.whereRaw('1 = 0');
    builder
      .orderBy(byReference ? 'pe.cheque_date' : 'pe.posting_date')
      .orderBy('pe.id');
    for (const row of (await builder) as Row[])
      out.push(suggestionOf('paymentEntry', row));
  }

  if (types.includes('journalEntry')) {
    const side = withdrawal
      ? 'credit_in_account_currency'
      : 'debit_in_account_currency';
    const inner = knex('journal_entry_accounts as jea')
      .join('journal_entries as je', 'je.id', 'jea.document_id')
      .select(
        'je.id',
        knex.raw('max(je.number) as number'),
        knex.raw(`sum(jea.${side}) as paid_amount`),
        knex.raw('max(je.cheque_no) as reference_no'),
        knex.raw('max(je.cheque_date) as reference_date'),
        knex.raw('max(je.pay_to_recd_from) as party'),
        knex.raw('max(jea.party_type) as party_type'),
        knex.raw('max(je.posting_date) as posting_date'),
        knex.raw('max(jea.account_currency) as currency'),
      )
      .where('je.status', 'approved')
      .whereNot('je.voucher_type', 'openingEntry')
      .whereNull('je.clearance_date')
      .where('jea.account', ledger)
      .where(inCurrency('jea.account_currency'))
      .groupBy('je.id');
    dateFilter(
      inner,
      byReference ? 'je.cheque_date' : 'je.posting_date',
      byReference ? options.fromReferenceDate : options.fromDate,
      byReference ? options.toReferenceDate : options.toDate,
    );
    if (options.autoReconcile && reference)
      inner.where('je.cheque_no', reference);
    else if (options.autoReconcile) inner.whereRaw('1 = 0');
    const builder = knex
      .select(
        'u.*',
        knex.raw('(? + ? + 1) as rank', [
          reference
            ? knex.raw('case when u.reference_no = ? then 1 else 0 end', [
                reference,
              ])
            : knex.raw('0'),
          knex.raw('case when u.paid_amount = ? then 1 else 0 end', [
            unallocated,
          ]),
        ] as never),
      )
      .from(inner.as('u'));
    if (exact) builder.where('u.paid_amount', unallocated);
    else builder.where('u.paid_amount', '>', 0);
    builder
      .orderBy(byReference ? 'u.reference_date' : 'u.posting_date')
      .orderBy('u.id');
    for (const row of (await builder) as Row[])
      out.push(suggestionOf('journalEntry', row));
  }

  if (withdrawal && types.includes('purchaseInvoice')) {
    const money = paidAtOnceMoney(knex);
    const builder = knex('purchase_invoices as pi')
      .select(
        'pi.id',
        'pi.number',
        knex.raw('? as paid_amount', [money.amount]),
        knex.raw("'' as reference_no"),
        knex.raw("'' as reference_date"),
        'pi.supplier as party',
        knex.raw("'supplier' as party_type"),
        'pi.posting_date',
        knex.raw('? as currency', [money.currency]),
        knex.raw('(? + ? + 1) as rank', [
          party
            ? knex.raw('case when pi.supplier = ? then 1 else 0 end', [party])
            : knex.raw('0'),
          knex.raw('case when ? = ? then 1 else 0 end', [
            money.amount,
            unallocated,
          ]),
        ] as never),
      )
      .where('pi.status', 'approved')
      .where('pi.is_paid', true)
      .whereNull('pi.clearance_date')
      .where('pi.cash_bank_account', ledger);
    if (exact) builder.whereRaw('? = ?', [money.amount, unallocated]);
    else builder.whereRaw('? > 0', [money.amount]);
    builder.where(inCurrency(money.currency as unknown as string));
    if (options.autoReconcile) builder.whereRaw('1 = 0');
    for (const row of (await builder) as Row[])
      out.push(suggestionOf('purchaseInvoice', row));
  }

  if (types.includes('bankTransaction')) {
    const field = withdrawal ? 'deposit' : 'withdrawal';
    const builder = knex(`${BT} as bt`)
      .select(
        'bt.id',
        'bt.number',
        'bt.unallocated_amount as paid_amount',
        'bt.reference_number as reference_no',
        'bt.date as reference_date',
        'bt.party',
        'bt.party_type',
        'bt.date as posting_date',
        'bt.currency',
        knex.raw('(? + ? + ? + ? + 1) as rank', [
          equalRank(knex, 'bt.reference_number', reference),
          knex.raw(`case when bt.${field} = ? then 1 else 0 end`, [
            unallocated,
          ]),
          partyType && party
            ? knex.raw(
                'case when bt.party_type = ? and bt.party = ? then 1 else 0 end',
                [partyType, party],
              )
            : knex.raw('0'),
          knex.raw('case when bt.unallocated_amount = ? then 1 else 0 end', [
            unallocated,
          ]),
        ] as never),
      )
      .whereNot('bt.bank_transaction_status', 'reconciled')
      .whereNot('bt.id', id)
      .where('bt.bank_account', String(txn.bank_account))
      .where('bt.status', 'approved');
    if (exact) builder.where(`bt.${field}`, unallocated);
    else builder.where(`bt.${field}`, '>', 0);
    if (options.autoReconcile) builder.whereRaw('1 = 0');
    for (const row of (await builder) as Row[])
      out.push(suggestionOf('bankTransaction', row));
  }

  // `sorted(..., key=rank, reverse=True)`: best first, equal ranks in the order the queries gave them.
  const ordered = out
    .map((item, index) => ({ item, index }))
    .sort((a, b) => b.item.rank - a.item.rank || a.index - b.index)
    .map(({ item }) => item);
  // `subtract_allocations`: what other transactions already took from the voucher.
  const taken = await totalAllocated(
    knex,
    companyCurrency,
    ordered
      .filter((item) => item.paymentDocument !== BANK_TRANSACTION)
      .map((item) => ({ type: item.paymentDocument, id: item.id })),
  );
  const names = await partyNames(knex, ordered);
  return ordered.map((item) => {
    const amount = taken
      .get(refKey(item.paymentDocument, item.id))
      ?.get(moneyKey(ledger, accountCurrency))?.total;
    const named = {
      ...item,
      partyName: item.partyType
        ? (names.get(`${item.partyType}:${item.party}`) ?? null)
        : item.party,
    };
    return amount ? { ...named, paidAmount: item.paidAmount - amount } : named;
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// reconcile_vouchers

export interface VoucherInput {
  readonly paymentDocument: string;
  readonly paymentName: string;
}

export interface ReconcileOutcome {
  readonly id: string;
  readonly status: string;
  readonly allocatedAmount: number;
  readonly unallocatedAmount: number;
  readonly rows: {
    readonly paymentDocument: string;
    readonly paymentEntry: string;
    readonly allocatedAmount: number;
    readonly clearanceDate: string | null;
    readonly reconciliationType: string;
  }[];
  /** The vouchers of the match that are cleared now (their clearance date was set). */
  readonly changed: { readonly type: string; readonly id: string }[];
}

export async function outcomeOf(
  tx: DatabaseConnection,
  id: string,
): Promise<ReconcileOutcome> {
  const knex = await knexOf(tx);
  const txn = (await knex(BT).where('id', id).first()) as Row;
  const rows = (await knex(BTP)
    .where('document_id', id)
    .orderBy('sort')) as Row[];
  return {
    id,
    status: String(txn.bank_transaction_status),
    allocatedAmount: numberOf(txn.allocated_amount),
    unallocatedAmount: numberOf(txn.unallocated_amount),
    rows: rows.map((row) => ({
      paymentDocument: String(row.payment_document),
      paymentEntry: String(row.payment_entry),
      allocatedAmount: numberOf(row.allocated_amount),
      clearanceDate: dateText(row.clearance_date),
      reconciliationType: String(row.reconciliation_type),
    })),
    changed: rows.map((row) => ({
      type: String(row.payment_document),
      id: String(row.payment_entry),
    })),
  };
}

/**
 * `reconcile_vouchers`, `add_payment_entries` and `_reconcile_vouchers`: the vouchers become rows of the transaction with a zero
 * allocation, then `allocate_payment_entries` gives each what it can (and clears it). A voucher that is not approved is refused, as
 * is one the transaction already holds; a transaction with nothing unallocated takes no more.
 */
export async function reconcileVouchers(
  tx: DatabaseConnection,
  id: string,
  vouchers: readonly VoucherInput[],
  isNewVoucher: boolean,
  newId: () => string = randomUUID,
): Promise<ReconcileOutcome> {
  const knex = await knexOf(tx);
  const precision = await precisionOfCompany(tx);
  const txn = (await knex(BT).where('id', id).forUpdate().first()) as
    Row | undefined;
  if (!txn)
    return refuse(
      'ACCOUNTING_BANK_VOUCHER_NOT_FOUND',
      'The bank transaction does not exist.',
      'id',
    );
  if (txn.status !== 'approved')
    refuse(
      'ACCOUNTING_BANK_NOT_APPROVED',
      'The bank transaction is not approved.',
      'id',
    );
  const before = await refreshAmounts(knex, id, precision);
  if (before.unallocated <= 0)
    refuse(
      'ACCOUNTING_BANK_FULLY_RECONCILED',
      `Bank Transaction ${text(txn.number) ?? id} is already fully reconciled`,
      'id',
    );
  // The same voucher once, and not one that is already a row.
  const existing = (await knex(BTP).where('document_id', id)) as Row[];
  const seen = new Set(
    existing.map((row) =>
      refKey(String(row.payment_document), String(row.payment_entry)),
    ),
  );
  const sorted = [...vouchers].sort((a, b) =>
    `${a.paymentDocument}|${a.paymentName}`.localeCompare(
      `${b.paymentDocument}|${b.paymentName}`,
    ),
  );
  for (const voucher of sorted) {
    if (
      !(BANK_ROW_DOCUMENTS as readonly string[]).includes(
        voucher.paymentDocument,
      )
    )
      refuse(
        'ACCOUNTING_BANK_VOUCHER_TYPE',
        `${voucher.paymentDocument} cannot be reconciled against a bank transaction`,
        'vouchers',
      );
    const key = refKey(voucher.paymentDocument, voucher.paymentName);
    if (seen.has(key))
      refuse(
        'ACCOUNTING_BANK_DUPLICATE_VOUCHER',
        `${voucher.paymentDocument} ${voucher.paymentName} is allocated twice in this Bank Transaction`,
        'vouchers',
      );
    seen.add(key);
    const table =
      voucher.paymentDocument === BANK_TRANSACTION
        ? BT
        : VOUCHER_TABLES[voucher.paymentDocument];
    const found = (await knex(table)
      .select('id', 'status')
      .where('id', voucher.paymentName)
      .forUpdate()
      .first()) as Row | undefined;
    if (!found)
      refuse(
        'ACCOUNTING_BANK_VOUCHER_NOT_FOUND',
        `${voucher.paymentDocument} ${voucher.paymentName} does not exist.`,
        'vouchers',
      );
    if (String(found?.status) !== 'approved')
      refuse(
        'ACCOUNTING_BANK_VOUCHER_NOT_APPROVED',
        `${voucher.paymentDocument} ${voucher.paymentName} is not approved.`,
        'vouchers',
      );
  }
  let sort = existing.reduce(
    (max, row) => Math.max(max, numberOf(row.sort)),
    0,
  );
  for (const voucher of vouchers) {
    sort += 1;
    await knex(BTP).insert({
      id: newId(),
      document_id: id,
      sort,
      payment_document: voucher.paymentDocument,
      payment_entry: voucher.paymentName,
      allocated_amount: 0,
      reconciliation_type: isNewVoucher ? 'voucherCreated' : 'matched',
    });
  }
  await allocateRows(tx, id, precision, newId);
  return outcomeOf(tx, id);
}

// ---------------------------------------------------------------------------------------------------------------------
// Unreconcile

/**
 * `remove_payment_entries` (the match is taken away, the vouchers lose their clearance date, the transactions that fixed this one
 * give their share back); returns the vouchers the tool had made, which `unreconcile_transaction` then cancels.
 */
export async function removeAllRows(
  tx: DatabaseConnection,
  id: string,
  newId: () => string = randomUUID,
): Promise<{
  made: { type: string; id: string }[];
  outcome: ReconcileOutcome;
}> {
  const knex = await knexOf(tx);
  const precision = await precisionOfCompany(tx);
  const txn = (await knex(BT).where('id', id).forUpdate().first()) as
    Row | undefined;
  if (!txn || txn.status !== 'approved')
    return refuse(
      'ACCOUNTING_BANK_NOT_APPROVED',
      'The bank transaction is not approved.',
      'id',
    );
  const rows = (await knex(BTP)
    .where('document_id', id)
    .orderBy('sort')) as Row[];
  const made = rows
    .filter((row) => row.reconciliation_type === 'voucherCreated')
    .map((row) => ({
      type: String(row.payment_document),
      id: String(row.payment_entry),
    }));
  for (const row of rows) {
    await delinkRow(knex, id, row, precision, newId);
    await knex(BTP).where('id', String(row.id)).delete();
  }
  await refreshAmounts(knex, id, precision);
  return { made, outcome: await outcomeOf(tx, id) };
}

/**
 * `unreconcile_transaction_entry`: one voucher of the match. A voucher the tool made is to be cancelled (`cancel` is true and
 * nothing is removed here: cancelling it removes the row); a voucher that was only matched is removed from the transaction.
 */
export async function removeOneRow(
  tx: DatabaseConnection,
  id: string,
  type: string,
  voucherId: string,
  newId: () => string = randomUUID,
): Promise<{ cancel: boolean; outcome: ReconcileOutcome }> {
  const knex = await knexOf(tx);
  const precision = await precisionOfCompany(tx);
  const txn = (await knex(BT).where('id', id).forUpdate().first()) as
    Row | undefined;
  if (!txn || txn.status !== 'approved')
    return refuse(
      'ACCOUNTING_BANK_NOT_APPROVED',
      'The bank transaction is not approved.',
      'id',
    );
  const row = (await knex(BTP)
    .where({
      document_id: id,
      payment_document: type,
      payment_entry: voucherId,
    })
    .first()) as Row | undefined;
  if (!row)
    return refuse(
      'ACCOUNTING_BANK_ENTRY_NOT_FOUND',
      `${type} ${voucherId} is not matched with this bank transaction.`,
      'voucherId',
    );
  if (row.reconciliation_type === 'voucherCreated')
    return { cancel: true, outcome: await outcomeOf(tx, id) };
  await delinkRow(knex, id, row, precision, newId);
  await knex(BTP).where('id', String(row.id)).delete();
  await refreshAmounts(knex, id, precision);
  return { cancel: false, outcome: await outcomeOf(tx, id) };
}

/**
 * `remove_from_bank_transaction` (on_cancel of a payment entry, a journal entry and a purchase invoice): the cancelled voucher leaves
 * every approved transaction that holds it, and its clearance date is cleared. Runs in the transaction of the cancelling step.
 */
export async function removeFromBankTransactions(
  tx: DatabaseConnection,
  type: string,
  voucherId: string,
  newId: () => string = randomUUID,
): Promise<void> {
  if (!(BANK_VOUCHER_TYPES as readonly string[]).includes(type)) return;
  const knex = await knexOf(tx);
  const rows = (await knex(`${BTP} as p`)
    .join(`${BT} as b`, 'b.id', 'p.document_id')
    .select('p.id as row_id', 'p.document_id as txn')
    .where({ 'p.payment_document': type, 'p.payment_entry': voucherId })
    .whereNot('b.status', 'cancelled')) as Row[];
  if (!rows.length) return;
  const precision = await precisionOfCompany(tx);
  for (const row of rows)
    await knex(BTP).where('id', String(row.row_id)).delete();
  await setClearance(knex, type, voucherId, null);
  for (const txn of new Set(rows.map((row) => String(row.txn))))
    await refreshAmounts(knex, txn, precision);
  void newId;
}

// ---------------------------------------------------------------------------------------------------------------------
// search_for_transfer_transaction

/** The one approved, unreconciled transaction on another bank account that is this one's mirror (same amount, opposite way). */
export async function transferCandidate(
  tx: DatabaseConnection,
  id: string,
  days: number,
): Promise<Row | null> {
  const knex = await knexOf(tx);
  const txn = (await knex(BT).where('id', id).first()) as Row | undefined;
  if (!txn) return null;
  const date = dateText(txn.date);
  if (!date) return null;
  const shift = (offset: number): string => {
    const value = new Date(`${date}T00:00:00Z`);
    value.setUTCDate(value.getUTCDate() + offset);
    return value.toISOString().slice(0, 10);
  };
  const found = (await knex(BT)
    .select(TRANSACTION_COLUMNS)
    .whereBetween('date', [shift(-days), shift(days)])
    .where('withdrawal', numberOf(txn.deposit))
    .where('deposit', numberOf(txn.withdrawal))
    .whereNot('bank_account', String(txn.bank_account))
    .where('status', 'approved')
    .where('bank_transaction_status', 'unreconciled')) as Row[];
  if (found.length !== 1) return null;
  const mirror = found[0];
  const account = (await knex('bank_accounts')
    .select('company_account')
    .where('id', String(mirror.bank_account))
    .first()) as Row | undefined;
  return {
    ...transactionView(mirror),
    account: text(account?.company_account),
  };
}

export { flag };
export type { BankRowDocument };
