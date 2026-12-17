import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { knexOf, paidAtOnceMoney } from '../bank-allocation.js';
import { readCompany } from '../company.js';
import { bankCurrency } from '../debt-currency.js';
import { numberOf } from '../posting-math.js';
import { dateText, text } from '../records.js';

/**
 * The Bank Reconciliation Statement (accounts/report/bank_reconciliation_statement): the vouchers of a bank ledger account that the
 * bank has not cleared by the report date (no clearance date, or one after it), the balance of the ledger on that date, and from them
 * the balance the bank statement should show. Also `get_account_balance` and `get_account_opening_balance` of the reconciliation
 * tool. ERPNext has no finance book on a journal entry in erp2 and no point-of-sale payment, so those two filters have nothing to do.
 *
 *   calculated bank balance = ledger balance - debits not cleared + credits not cleared + amounts cleared that the ledger does not yet show
 */

type Row = Record<string, unknown>;

export interface BankReconciliationRow {
  readonly postingDate: string;
  readonly paymentDocument: string;
  readonly paymentEntry: string;
  readonly number: string | null;
  readonly debit: number;
  readonly credit: number;
  readonly againstAccount: string | null;
  readonly referenceNo: string | null;
  readonly refDate: string | null;
  readonly clearanceDate: string | null;
  readonly accountCurrency: string | null;
}

export interface BankReconciliationStatement {
  readonly account: string;
  readonly accountCurrency: string | null;
  /** The currency is not the company's: the screen and the file name it. */
  readonly foreign: boolean;
  readonly reportDate: string;
  readonly rows: BankReconciliationRow[];
  readonly hasMore: boolean;
  /** `get_balance_on`: the ledger's balance on the date (debit less credit). */
  readonly balanceAsPerSystem: number;
  /** The sums of the rows not cleared (all of them, not only the page). */
  readonly totalDebit: number;
  readonly totalCredit: number;
  /** `get_amounts_not_reflected_in_system`: cleared by the date, posted after it. */
  readonly amountsNotReflectedInSystem: number;
  /** `bank_bal`. */
  readonly calculatedBankBalance: number;
}

/**
 * A dong ledger account may carry bank accounts of other currencies (112 and a dollar account): a statement is of one currency,
 * so only its rows are summed.
 */
interface Money {
  readonly currency: string;
  readonly company: string;
}

const inMoney =
  (column: string, money: Money | undefined) =>
  (builder: Knex.QueryBuilder): void => {
    if (!money) return;
    void builder.where(column, money.currency);
    if (money.currency === money.company) void builder.orWhereNull(column);
  };

/** `get_balance_on(account, date)` in the account's currency: the sum of debit less credit up to the date. */
export async function balanceOn(
  knex: Knex,
  account: string,
  date: string,
  money?: Money,
): Promise<number> {
  const row = await knex('gl_entries')
    .where(inMoney('account_currency', money))
    .where('account', account)
    .where('is_cancelled', false)
    .where('posting_date', '<=', date)
    .sum({
      debit: 'debit_in_account_currency',
      credit: 'credit_in_account_currency',
    })
    .first();
  return numberOf(row?.debit) - numberOf(row?.credit);
}

/** The three sources of the statement, as one query each with the same columns. */
function sources(knex: Knex, account: string, reportDate: string) {
  const notCleared = (column: string) => (inner: Knex.QueryBuilder) => {
    inner.whereNull(column).orWhere(column, '>', reportDate);
  };
  const journal = knex('journal_entry_accounts as jea')
    .join('journal_entries as je', 'je.id', 'jea.document_id')
    .select(
      knex.raw("'journalEntry' as payment_document"),
      'je.id as payment_entry',
      'je.number',
      'je.posting_date',
      'jea.debit_in_account_currency as debit',
      'jea.credit_in_account_currency as credit',
      'jea.against_account',
      'je.cheque_no as reference_no',
      'je.cheque_date as ref_date',
      'je.clearance_date',
      'jea.account_currency',
      knex.raw('1 as source'),
    )
    .where('je.status', 'approved')
    .where('jea.account', account)
    .where('je.posting_date', '<=', reportDate)
    .where(notCleared('je.clearance_date'))
    .where((inner) => {
      inner.whereNull('je.is_opening').orWhere('je.is_opening', false);
    });
  // Each side of a payment is a row of its own: a transfer between two bank accounts of one ledger account (a dong one and
  // a dollar one) has both, each in its own money.
  const payment = (side: 'paid_to' | 'paid_from') => {
    const amount =
      side === 'paid_to'
        ? 'pe.received_amount_after_tax'
        : 'pe.paid_amount_after_tax';
    return knex('payment_entries as pe')
      .select(
        knex.raw("'paymentEntry' as payment_document"),
        'pe.id as payment_entry',
        'pe.number',
        'pe.posting_date',
        knex.raw(`${side === 'paid_to' ? amount : '0'} as debit`),
        knex.raw(`${side === 'paid_from' ? amount : '0'} as credit`),
        knex.raw(
          `coalesce(pe.party, pe.${side === 'paid_to' ? 'paid_from' : 'paid_to'}) as against_account`,
        ),
        'pe.cheque_no as reference_no',
        'pe.cheque_date as ref_date',
        'pe.clearance_date',
        `pe.${side}_account_currency as account_currency`,
        knex.raw('2 as source'),
      )
      .where('pe.status', 'approved')
      .where(`pe.${side}`, account)
      .where('pe.posting_date', '<=', reportDate)
      .where(notCleared('pe.clearance_date'));
  };
  const money = paidAtOnceMoney(knex);
  // Money out is a credit; a return paid back at once is a debit.
  const out = knex.raw('?', [money.amount]);
  const purchase = knex('purchase_invoices as pi')
    .select(
      knex.raw("'purchaseInvoice' as payment_document"),
      'pi.id as payment_entry',
      'pi.number',
      'pi.posting_date',
      knex.raw('case when ? < 0 then -? else 0 end as debit', [out, out]),
      knex.raw('case when ? > 0 then ? else 0 end as credit', [out, out]),
      'pi.supplier as against_account',
      'pi.bill_no as reference_no',
      'pi.posting_date as ref_date',
      'pi.clearance_date',
      knex.raw('? as account_currency', [money.currency]),
      knex.raw('3 as source'),
    )
    .where('pi.status', 'approved')
    .where('pi.is_paid', true)
    .where('pi.cash_bank_account', account)
    .where('pi.posting_date', '<=', reportDate)
    .where(notCleared('pi.clearance_date'));
  return [journal, payment('paid_to'), payment('paid_from'), purchase];
}

/** `get_amounts_not_reflected_in_system_for_bank_reconciliation_statement`: cleared by the date but posted after it. */
async function notReflected(
  knex: Knex,
  account: string,
  reportDate: string,
  money: Money,
): Promise<number> {
  const journal = await knex('journal_entry_accounts as jea')
    .join('journal_entries as je', 'je.id', 'jea.document_id')
    .where(inMoney('jea.account_currency', money))
    .where('je.status', 'approved')
    .where('jea.account', account)
    .where('je.posting_date', '>', reportDate)
    .where('je.clearance_date', '<=', reportDate)
    .where((inner) => {
      inner.whereNull('je.is_opening').orWhere('je.is_opening', false);
    })
    .sum({
      debit: 'jea.debit_in_account_currency',
      credit: 'jea.credit_in_account_currency',
    })
    .first();
  let payment = 0;
  for (const side of ['paid_to', 'paid_from'] as const) {
    const row = await knex('payment_entries as pe')
      .where(inMoney(`pe.${side}_account_currency`, money))
      .where('pe.status', 'approved')
      .where(`pe.${side}`, account)
      .where('pe.posting_date', '>', reportDate)
      .where('pe.clearance_date', '<=', reportDate)
      .sum({
        amount:
          side === 'paid_to'
            ? 'pe.received_amount_after_tax'
            : 'pe.paid_amount_after_tax',
      })
      .first();
    payment += (side === 'paid_to' ? 1 : -1) * numberOf(row?.amount);
  }
  const invoiced = paidAtOnceMoney(knex);
  const purchase = (await knex('purchase_invoices as pi')
    .where(inMoney(invoiced.currency as unknown as string, money))
    .where('pi.status', 'approved')
    .where('pi.is_paid', true)
    .where('pi.cash_bank_account', account)
    .where('pi.posting_date', '>', reportDate)
    .where('pi.clearance_date', '<=', reportDate)
    .select(knex.raw('sum(-?) as amount', [invoiced.amount]))
    .first()) as Row | undefined;
  return (
    numberOf(journal?.debit) -
    numberOf(journal?.credit) +
    payment +
    numberOf(purchase?.amount)
  );
}

export interface StatementQuery {
  /** A bank account (its own currency and its ledger account's vouchers in it), or a bank ledger account. */
  readonly account: string;
  readonly reportDate: string;
  readonly limit: number;
  readonly offset: number;
}

/** What `account` names: the ledger account read, and the currency of the bank account when a bank account was asked. */
async function asked(
  tx: DatabaseConnection,
  knex: Knex,
  id: string,
  companyCurrency: string,
): Promise<{ ledger: string; currency: string | null }> {
  const bank = (await knex('bank_accounts')
    .select('company_account')
    .where('id', id)
    .first()) as Row | undefined;
  const ledger = text(bank?.company_account);
  if (!ledger) return { ledger: id, currency: null };
  const own = await bankCurrency(tx, id, companyCurrency);
  return { ledger, currency: own?.currency ?? null };
}

/** `execute` of the report; the rows are paged, the figures come from the whole. */
export async function bankReconciliationStatement(
  tx: DatabaseConnection,
  query: StatementQuery,
): Promise<BankReconciliationStatement> {
  const knex = await knexOf(tx);
  const company = await readCompany(tx);
  const { ledger, currency } = await asked(
    tx,
    knex,
    query.account,
    company.defaultCurrency,
  );
  const account = (await knex('accounts')
    .select('account_currency')
    .where('id', ledger)
    .first()) as Row | undefined;
  const accountCurrency = currency ?? text(account?.account_currency);
  const money: Money = {
    currency: accountCurrency ?? company.defaultCurrency,
    company: company.defaultCurrency,
  };
  const parts = sources(knex, ledger, query.reportDate);
  const union = knex
    .select('*')
    .from(knex.unionAll(parts as never, false).as('all_rows'))
    .where(inMoney('all_rows.account_currency', money))
    .as('u');
  const totals = (await knex
    .select(
      knex.raw('coalesce(sum(u.debit), 0) as debit'),
      knex.raw('coalesce(sum(u.credit), 0) as credit'),
    )
    .from(union)
    .first()) as Row | undefined;
  const rows = (await knex
    .select('u.*')
    .from(
      knex
        .select('*')
        .from(knex.unionAll(parts as never, false).as('all_rows'))
        .where(inMoney('all_rows.account_currency', money))
        .as('u'),
    )
    .orderBy('u.posting_date')
    .orderBy('u.source')
    .orderBy('u.payment_entry', 'desc')
    .orderBy('u.credit')
    .limit(query.limit + 1)
    .offset(query.offset)) as Row[];
  const balanceAsPerSystem = await balanceOn(
    knex,
    ledger,
    query.reportDate,
    money,
  );
  const totalDebit = numberOf(totals?.debit);
  const totalCredit = numberOf(totals?.credit);
  const reflected = await notReflected(knex, ledger, query.reportDate, money);
  return {
    account: ledger,
    accountCurrency,
    foreign: money.currency !== money.company,
    reportDate: query.reportDate,
    rows: rows.slice(0, query.limit).map((row) => ({
      postingDate: dateText(row.posting_date) ?? '',
      paymentDocument: String(row.payment_document),
      paymentEntry: String(row.payment_entry),
      number: text(row.number),
      debit: numberOf(row.debit),
      credit: numberOf(row.credit),
      againstAccount: text(row.against_account),
      referenceNo: text(row.reference_no),
      refDate: dateText(row.ref_date),
      clearanceDate: dateText(row.clearance_date),
      accountCurrency: text(row.account_currency),
    })),
    hasMore: rows.length > query.limit,
    balanceAsPerSystem,
    totalDebit,
    totalCredit,
    amountsNotReflectedInSystem: reflected,
    calculatedBankBalance:
      balanceAsPerSystem - totalDebit + totalCredit + reflected,
  };
}

/**
 * `get_account_balance`: the balance of the ledger on the date less the debits not cleared plus the credits not cleared, plus the
 * amounts cleared and not yet posted; the tool shows it as the balance the statement should give.
 */
export async function bankBalance(
  tx: DatabaseConnection,
  bankAccount: string,
  tillDate: string,
): Promise<{ account: string; balance: number; ledgerBalance: number }> {
  const knex = await knexOf(tx);
  const found = (await knex('bank_accounts')
    .select('company_account')
    .where('id', bankAccount)
    .first()) as Row | undefined;
  const account = text(found?.company_account);
  if (!account) return { account: '', balance: 0, ledgerBalance: 0 };
  const report = await bankReconciliationStatement(tx, {
    account: bankAccount,
    reportDate: tillDate,
    limit: 1,
    offset: 0,
  });
  return {
    account,
    balance: report.calculatedBankBalance,
    ledgerBalance: report.balanceAsPerSystem,
  };
}
