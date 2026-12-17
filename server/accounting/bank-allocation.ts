import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { readCompany } from './company.js';
import { bankCurrency } from './debt-currency.js';
import { AccountingError, type AccountingErrorReason } from './errors.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
import { dateText, text } from './records.js';
import {
  BANK_ROW_DOCUMENTS,
  BANK_TRANSACTION,
  BANK_VOUCHER_TYPES,
  type BankTransactionStatus,
} from './bank-types.js';

/**
 * The allocation of a bank transaction to the vouchers it is matched with: `allocate_payment_entries`, `get_clearance_details`,
 * `get_related_bank_gl_entries`, `get_total_allocated_amount`, `update_allocated_amount`, `set_status`, `clear_linked_payment_entry`
 * and `update_linked_bank_transaction` of bank_transaction.py. The statements go through the transaction's knex with the physical
 * names (a join and a grouped sum; the same reason as `ledger-sql.ts`).
 *
 * A transaction is `approved` (ERPNext `docstatus` 1) when it is reconcilable. `bankTransactionStatus` is ERPNext's `status`; the
 * framework's own `status` is the lifecycle.
 */

export const BT = 'bank_transactions';
export const BTP = 'bank_transaction_payments';

/** The tables of the vouchers a bank transaction clears, by the document type key (hooks.py `bank_reconciliation_doctypes`). */
export const VOUCHER_TABLES: Readonly<Record<string, string>> = {
  paymentEntry: 'payment_entries',
  journalEntry: 'journal_entries',
  purchaseInvoice: 'purchase_invoices',
};

type Row = Record<string, unknown>;
export type VoucherRef = { readonly type: string; readonly id: string };
export const refKey = (type: string, id: string): string => `${type}|${id}`;

export const knexOf = (tx: DatabaseConnection): Promise<Knex> =>
  tx.client<Knex>();

const refuse = (
  reason: AccountingErrorReason,
  message: string,
  field?: string,
  metadata?: Readonly<Record<string, unknown>>,
): never => {
  throw new AccountingError(reason, message, field, metadata);
};

/** The status ERPNext's `set_status` gives: draft is Pending, cancelled is Cancelled, else by what is left to allocate. */
export function statusOf(
  lifecycle: string,
  unallocated: number,
): BankTransactionStatus {
  if (lifecycle === 'cancelled') return 'cancelled';
  if (lifecycle !== 'approved') return 'pending';
  return unallocated > 0 ? 'unreconciled' : 'reconciled';
}

/**
 * The money of one ledger account in one currency: what a bank account is, also when a dong account and a dollar account stand
 * on the same ledger account.
 */
export const moneyKey = (account: string, currency: string): string =>
  `${account}|${currency}`;

/** The `moneyKey` of a bank account. */
export async function bankMoneyKey(
  tx: DatabaseConnection,
  bankAccount: string | null,
): Promise<string> {
  const knex = await knexOf(tx);
  const ledger = await ledgerAccountOf(knex, bankAccount);
  const company = (await readCompany(tx)).defaultCurrency;
  const own = await bankCurrency(tx, String(bankAccount), company);
  return moneyKey(ledger, own?.currency ?? company);
}

/** The decimals of a bank account's money: its own currency's, else `fallback` (the company's). */
export async function bankPrecision(
  knex: Knex,
  bankAccount: string | null,
  fallback: number,
): Promise<number> {
  const row = bankAccount
    ? ((await knex('bank_accounts as a')
        .leftJoin('accounts as l', 'l.id', 'a.company_account')
        .select(
          'a.currency as currency',
          'l.account_currency as ledger_currency',
        )
        .where('a.id', bankAccount)
        .first()) as Row | undefined)
    : undefined;
  const currency = text(row?.currency) ?? text(row?.ledger_currency);
  return currency ? precisionOf(currency) : fallback;
}

/**
 * What a bill paid at once took out of its cash or bank account, in the money of that ledger line (`pi` is the invoice):
 * the currency, and the amount. A dollar bill can be paid from the dong account or from the dollar one.
 */
export function paidAtOnceMoney(knex: Knex): {
  currency: Knex.Raw;
  amount: Knex.Raw;
} {
  const line = `from gl_entries g where g.voucher_type = 'purchaseInvoice' and g.voucher_no = pi.id and g.account = pi.cash_bank_account and g.is_cancelled = ?`;
  return {
    currency: knex.raw(`(select max(g.account_currency) ${line})`, [false]),
    amount: knex.raw(
      `(select coalesce(sum(g.credit_in_account_currency - g.debit_in_account_currency), 0) ${line})`,
      [false],
    ),
  };
}

/** The ledger account of a bank account (`Bank Account.account`). */
export async function ledgerAccountOf(
  knex: Knex,
  bankAccount: string | null,
): Promise<string> {
  const row = bankAccount
    ? ((await knex('bank_accounts')
        .select('company_account')
        .where('id', bankAccount)
        .first()) as Row | undefined)
    : undefined;
  const account = text(row?.company_account);
  if (!account)
    return refuse(
      'ACCOUNTING_BANK_NO_LEDGER_ACCOUNT',
      'The bank account has no ledger account.',
      'bankAccount',
    );
  return account;
}

export interface Allocation {
  readonly total: number;
  readonly latestDate: string | null;
}

/**
 * `get_total_allocated_amount`: for each voucher, on each bank ledger account and currency (`moneyKey`), what approved transactions have taken from it and
 * the latest date of those transactions. Rows with a zero allocation are counted too (ERPNext notes it).
 */
export async function totalAllocated(
  knex: Knex,
  companyCurrency: string,
  docs: readonly VoucherRef[],
): Promise<Map<string, Map<string, Allocation>>> {
  const out = new Map<string, Map<string, Allocation>>();
  for (const type of new Set(docs.map((doc) => doc.type))) {
    const ids = docs.filter((doc) => doc.type === type).map((doc) => doc.id);
    for (let at = 0; at < ids.length; at += 500) {
      // knex answers `any[]`; the rows are read by column name below.
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion
      const rows = (await knex(`${BTP} as p`)
        .join(`${BT} as b`, 'b.id', 'p.document_id')
        .join('bank_accounts as a', 'a.id', 'b.bank_account')
        .join('accounts as l', 'l.id', 'a.company_account')
        .where('b.status', 'approved')
        .where('p.payment_document', type)
        .whereIn('p.payment_entry', ids.slice(at, at + 500))
        .groupBy(
          'a.company_account',
          'a.currency',
          'l.account_currency',
          'p.payment_document',
          'p.payment_entry',
        )
        .select(
          'a.company_account as gl_account',
          'a.currency as currency',
          'l.account_currency as ledger_currency',
          'p.payment_document as doc',
          'p.payment_entry as name',
          knex.raw('sum(p.allocated_amount) as total'),
          knex.raw('max(b.date) as latest'),
        )) as Row[];
      for (const row of rows) {
        const key = refKey(String(row.doc), String(row.name));
        const inner = out.get(key) ?? new Map<string, Allocation>();
        const money = moneyKey(
          String(row.gl_account),
          text(row.currency) ?? text(row.ledger_currency) ?? companyCurrency,
        );
        const before = inner.get(money);
        const latest = dateText(row.latest);
        inner.set(money, {
          total: (before?.total ?? 0) + numberOf(row.total),
          latestDate:
            before?.latestDate && (!latest || before.latestDate > latest)
              ? before.latestDate
              : latest,
        });
        out.set(key, inner);
      }
    }
  }
  return out;
}

/** `get_related_bank_gl_entries`: what each voucher put on each bank account and currency, cancelled lines left out. */
export async function bankLedgerOf(
  knex: Knex,
  companyCurrency: string,
  docs: readonly VoucherRef[],
): Promise<Map<string, Map<string, number>>> {
  const out = new Map<string, Map<string, number>>();
  for (const type of new Set(docs.map((doc) => doc.type))) {
    const ids = docs.filter((doc) => doc.type === type).map((doc) => doc.id);
    for (let at = 0; at < ids.length; at += 500) {
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion
      const rows = (await knex('gl_entries as g')
        .join('accounts as a', 'a.id', 'g.account')
        .where('a.account_type', 'bank')
        .where('g.is_cancelled', false)
        .where('g.voucher_type', type)
        .whereIn('g.voucher_no', ids.slice(at, at + 500))
        .groupBy(
          'g.voucher_type',
          'g.voucher_no',
          'g.account',
          'g.account_currency',
        )
        .select(
          'g.voucher_type as doc',
          'g.voucher_no as name',
          'g.account as gl_account',
          'g.account_currency as currency',
        )
        .select(
          knex.raw(
            'sum(abs(g.credit_in_account_currency - g.debit_in_account_currency)) as amount',
          ),
        )) as Row[];
      for (const row of rows) {
        const key = refKey(String(row.doc), String(row.name));
        const inner = out.get(key) ?? new Map<string, number>();
        const money = moneyKey(
          String(row.gl_account),
          text(row.currency) ?? companyCurrency,
        );
        inner.set(money, (inner.get(money) ?? 0) + numberOf(row.amount));
        out.set(key, inner);
      }
    }
  }
  return out;
}

/**
 * `get_clearance_details`: what a voucher can still give this transaction, whether the voucher is then cleared and from which day.
 * A journal entry may touch several bank accounts, so it is cleared only when each of them is taken up by transactions.
 */
export function clearanceDetails(
  transactionDate: string | null,
  row: { readonly type: string; readonly id: string },
  allocations: Map<string, Allocation>,
  ledger: Map<string, number>,
  /** The `moneyKey` of the transaction's bank account. */
  bankMoney: string,
  precision: number,
  other?: { unallocated: number; money: string | null },
): { allocable: number; shouldClear: boolean; clearanceDate: string | null } {
  const bankLedgerAccount = bankMoney.split('|')[0];
  if (row.type === BANK_TRANSACTION) {
    if (!other || other.money !== bankMoney)
      return refuse(
        'ACCOUNTING_BANK_ACCOUNT_MISMATCH',
        `Bank Account ${other?.money?.split('|')[0] ?? ''} in Bank Transaction ${row.id} is not matching with Bank Account ${bankLedgerAccount}`,
        'paymentEntry',
      );
    return {
      allocable: Math.abs(other.unallocated),
      shouldClear: true,
      clearanceDate: transactionDate,
    };
  }
  const gl = new Map(ledger);
  const taken = new Map(allocations);
  if (!gl.has(bankMoney))
    return refuse(
      'ACCOUNTING_BANK_NOT_AFFECTING',
      `${row.type} ${row.id} is not affecting bank account ${bankLedgerAccount}`,
      'paymentEntry',
      { voucher: row.id },
    );
  const amount = gl.get(bankMoney) ?? 0;
  gl.delete(bankMoney);
  if (amount <= 0)
    return refuse(
      'ACCOUNTING_BANK_INVALID_AMOUNT',
      `Invalid amount in accounting entries of ${row.type} ${row.id} for Account ${bankLedgerAccount}: ${amount}`,
      'paymentEntry',
      { voucher: row.id },
    );
  const match = taken.get(bankMoney);
  taken.delete(bankMoney);
  const allocable = roundTo(amount - (match?.total ?? 0), precision);
  let shouldClear = true;
  for (const [account, value] of gl)
    if (value !== (taken.get(account)?.total ?? 0)) shouldClear = false;
  const latest = match?.latestDate ?? null;
  const date =
    transactionDate && latest
      ? transactionDate > latest
        ? transactionDate
        : latest
      : (transactionDate ?? latest);
  return { allocable, shouldClear, clearanceDate: date };
}

/** `clear_linked_payment_entry`: the clearance date of a voucher; a bank transaction has none. */
export async function setClearance(
  knex: Knex,
  type: string,
  id: string,
  date: string | null,
): Promise<void> {
  const table = VOUCHER_TABLES[type];
  if (!table) return;
  await knex(table).where('id', id).update({ clearance_date: date });
}

/**
 * `update_allocated_amount` and `set_status`: the amounts of a transaction from its rows, and its status. Returns the new
 * unallocated amount.
 */
export async function refreshAmounts(
  knex: Knex,
  id: string,
  precision: number,
): Promise<{
  allocated: number;
  unallocated: number;
  status: BankTransactionStatus;
}> {
  const txn = (await knex(BT).where('id', id).first()) as Row | undefined;
  if (!txn) return { allocated: 0, unallocated: 0, status: 'pending' };
  const decimals = await bankPrecision(knex, text(txn.bank_account), precision);
  const rows = (await knex(BTP)
    .select('allocated_amount')
    .where('document_id', id)) as Row[];
  const allocated = roundTo(
    rows.reduce((sum, row) => sum + numberOf(row.allocated_amount), 0),
    decimals,
  );
  const unallocated = roundTo(
    Math.abs(numberOf(txn.withdrawal) - numberOf(txn.deposit)) - allocated,
    decimals,
  );
  const status = statusOf(String(txn.status), unallocated);
  await knex(BT).where('id', id).update({
    allocated_amount: allocated,
    unallocated_amount: unallocated,
    bank_transaction_status: status,
  });
  return { allocated, unallocated, status };
}

/** `update_linked_bank_transaction`: a second transaction that fixes the first (a refund) takes, or gives back, its share. */
export async function linkBankTransaction(
  knex: Knex,
  otherId: string,
  selfId: string,
  amount: number | null,
  precision: number,
  newId: () => string,
): Promise<void> {
  if (amount) {
    const last = (await knex(BTP)
      .where('document_id', otherId)
      .max('sort as last')
      .first()) as Row | undefined;
    await knex(BTP).insert({
      id: newId(),
      document_id: otherId,
      sort: numberOf(last?.last) + 1,
      payment_document: BANK_TRANSACTION,
      payment_entry: selfId,
      allocated_amount: amount,
      reconciliation_type: 'matched',
    });
  } else {
    await knex(BTP)
      .where({
        document_id: otherId,
        payment_document: BANK_TRANSACTION,
        payment_entry: selfId,
      })
      .delete();
  }
  await refreshAmounts(knex, otherId, precision);
}

/** `delink_payment_entry`: the voucher is no longer cleared by this transaction (or the other transaction gives its share back). */
export async function delinkRow(
  knex: Knex,
  selfId: string,
  row: Record<string, unknown>,
  precision: number,
  newId: () => string,
): Promise<void> {
  const type = String(row.payment_document);
  const id = String(row.payment_entry);
  if (type === BANK_TRANSACTION)
    await linkBankTransaction(knex, id, selfId, null, precision, newId);
  else if ((BANK_VOUCHER_TYPES as readonly string[]).includes(type))
    await setClearance(knex, type, id, null);
}

/**
 * `allocate_payment_entries`: gives each row that has no allocation yet what its voucher can still give, in order, until the
 * transaction has nothing unallocated; clears the voucher when its whole bank amount is then taken up. A row with nothing to give
 * (the voucher is already fully matched) is cleared if it should be and removed; a voucher over-allocated is refused.
 */
export async function allocateRows(
  tx: DatabaseConnection,
  id: string,
  precision: number,
  newId: () => string,
): Promise<void> {
  const knex = await knexOf(tx);
  const txn = (await knex(BT).where('id', id).first()) as Row | undefined;
  if (!txn) return;
  const rows = (await knex(BTP)
    .where('document_id', id)
    .orderBy('sort')) as Row[];
  if (!rows.length) return;
  const { unallocated } = await refreshAmounts(knex, id, precision);
  const decimals = await bankPrecision(knex, text(txn.bank_account), precision);
  let remaining = unallocated;
  const docs = rows.map((row) => ({
    type: String(row.payment_document),
    id: String(row.payment_entry),
  }));
  const vouchers = docs.filter((doc) => doc.type !== BANK_TRANSACTION);
  const company = (await readCompany(tx)).defaultCurrency;
  const allocations = await totalAllocated(knex, company, vouchers);
  const ledger = await bankLedgerOf(knex, company, vouchers);
  const bankMoney = await bankMoneyKey(tx, text(txn.bank_account));
  const date = dateText(txn.date);
  for (const row of rows) {
    if (numberOf(row.allocated_amount) !== 0) continue;
    const ref = {
      type: String(row.payment_document),
      id: String(row.payment_entry),
    };
    let other: { unallocated: number; money: string | null } | undefined;
    if (ref.type === BANK_TRANSACTION) {
      const found = (await knex(BT).where('id', ref.id).first()) as
        Row | undefined;
      other = {
        unallocated: numberOf(found?.unallocated_amount),
        money: found ? await bankMoneyKey(tx, text(found.bank_account)) : null,
      };
    }
    const details = clearanceDetails(
      date,
      ref,
      allocations.get(refKey(ref.type, ref.id)) ??
        new Map<string, Allocation>(),
      ledger.get(refKey(ref.type, ref.id)) ?? new Map<string, number>(),
      bankMoney,
      decimals,
      other,
    );
    if (details.allocable < 0)
      refuse(
        'ACCOUNTING_BANK_OVER_ALLOCATED',
        `Voucher ${ref.id} is over-allocated by ${-details.allocable}`,
        'paymentEntry',
        { voucher: ref.id },
      );
    if (remaining <= 0) {
      await knex(BTP).where('id', String(row.id)).delete();
      continue;
    }
    if (details.allocable === 0) {
      if (details.shouldClear)
        await setClearance(knex, ref.type, ref.id, details.clearanceDate);
      await knex(BTP).where('id', String(row.id)).delete();
      continue;
    }
    const shouldClear = details.shouldClear && details.allocable <= remaining;
    const given = Math.min(details.allocable, remaining);
    remaining = roundTo(remaining - given, decimals);
    await knex(BTP)
      .where('id', String(row.id))
      .update({
        allocated_amount: given,
        clearance_date: shouldClear ? details.clearanceDate : null,
      });
    if (ref.type === BANK_TRANSACTION)
      await linkBankTransaction(knex, ref.id, id, given, precision, newId);
    else if (shouldClear)
      await setClearance(knex, ref.type, ref.id, details.clearanceDate);
  }
  await refreshAmounts(knex, id, precision);
}

/** Whether a document type key is a row's voucher (`get_reconcilable_doctypes`). */
export const isRowDocument = (type: string): boolean =>
  (BANK_ROW_DOCUMENTS as readonly string[]).includes(type);
