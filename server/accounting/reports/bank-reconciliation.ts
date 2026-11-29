import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { knexOf } from '../bank-allocation.js';
import { readCompany } from '../company.js';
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

/** `get_balance_on(account, date)` in the account's currency: the sum of debit less credit up to the date. */
export async function balanceOn(
  knex: Knex,
  account: string,
  date: string,
): Promise<number> {
  const row = (await knex('gl_entries')
    .where('account', account)
    .where('is_cancelled', false)
    .where('posting_date', '<=', date)
    .sum({ debit: 'debit_in_account_currency', credit: 'credit_in_account_currency' })
    .first()) as Row | undefined;
  return numberOf(row?.debit) - numberOf(row?.credit);
}

/** The three sources of the statement, as one query each with the same columns. */
function sources(knex: Knex, account: string, reportDate: string, bankInCompanyCurrency: boolean) {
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
  const payment = knex('payment_entries as pe')
    .select(
      knex.raw("'paymentEntry' as payment_document"),
      'pe.id as payment_entry',
      'pe.number',
      'pe.posting_date',
      knex.raw('case when pe.paid_to = ? then pe.received_amount_after_tax else 0 end as debit', [account]),
      knex.raw('case when pe.paid_from = ? then pe.paid_amount_after_tax else 0 end as credit', [account]),
      knex.raw('coalesce(pe.party, case when pe.paid_from = ? then pe.paid_to else pe.paid_from end) as against_account', [
        account,
      ]),
      'pe.cheque_no as reference_no',
      'pe.cheque_date as ref_date',
      'pe.clearance_date',
      knex.raw('case when pe.paid_to = ? then pe.paid_to_account_currency else pe.paid_from_account_currency end as account_currency', [
        account,
      ]),
      knex.raw('2 as source'),
    )
    .where('pe.status', 'approved')
    .where((inner) => {
      inner.where('pe.paid_from', account).orWhere('pe.paid_to', account);
    })
    .where('pe.posting_date', '<=', reportDate)
    .where(notCleared('pe.clearance_date'));
  const paid = bankInCompanyCurrency ? 'pi.base_paid_amount' : 'pi.paid_amount';
  const purchase = knex('purchase_invoices as pi')
    .join('accounts as acc', 'acc.id', 'pi.cash_bank_account')
    .select(
      knex.raw("'purchaseInvoice' as payment_document"),
      'pi.id as payment_entry',
      'pi.number',
      'pi.posting_date',
      knex.raw(`case when ${paid} < 0 then -${paid} else 0 end as debit`),
      knex.raw(`case when ${paid} > 0 then ${paid} else 0 end as credit`),
      'pi.supplier as against_account',
      'pi.bill_no as reference_no',
      'pi.posting_date as ref_date',
      'pi.clearance_date',
      'acc.account_currency',
      knex.raw('3 as source'),
    )
    .where('pi.status', 'approved')
    .where('pi.is_paid', true)
    .where('pi.cash_bank_account', account)
    .where('pi.posting_date', '<=', reportDate)
    .where(notCleared('pi.clearance_date'));
  return [journal, payment, purchase];
}

/** `get_amounts_not_reflected_in_system_for_bank_reconciliation_statement`: cleared by the date but posted after it. */
async function notReflected(
  knex: Knex,
  account: string,
  reportDate: string,
  bankInCompanyCurrency: boolean,
): Promise<number> {
  const journal = (await knex('journal_entry_accounts as jea')
    .join('journal_entries as je', 'je.id', 'jea.document_id')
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
    .first()) as Row | undefined;
  const payment = (await knex('payment_entries as pe')
    .where('pe.status', 'approved')
    .where((inner) => {
      inner.where('pe.paid_from', account).orWhere('pe.paid_to', account);
    })
    .where('pe.posting_date', '>', reportDate)
    .where('pe.clearance_date', '<=', reportDate)
    .select(
      knex.raw(
        'sum(case when pe.paid_to = ? then pe.received_amount_after_tax else -pe.paid_amount_after_tax end) as amount',
        [account],
      ),
    )
    .first()) as Row | undefined;
  const paid = bankInCompanyCurrency ? 'base_paid_amount' : 'paid_amount';
  const purchase = (await knex('purchase_invoices')
    .where('status', 'approved')
    .where('is_paid', true)
    .where('cash_bank_account', account)
    .where('posting_date', '>', reportDate)
    .where('clearance_date', '<=', reportDate)
    .select(knex.raw(`sum(-${paid}) as amount`))
    .first()) as Row | undefined;
  return (
    numberOf(journal?.debit) -
    numberOf(journal?.credit) +
    numberOf(payment?.amount) +
    numberOf(purchase?.amount)
  );
}

export interface StatementQuery {
  readonly account: string;
  readonly reportDate: string;
  readonly limit: number;
  readonly offset: number;
}

/** `execute` of the report; the rows are paged, the figures come from the whole. */
export async function bankReconciliationStatement(
  tx: DatabaseConnection,
  query: StatementQuery,
): Promise<BankReconciliationStatement> {
  const knex = await knexOf(tx);
  const company = await readCompany(tx);
  const account = (await knex('accounts')
    .select('account_currency')
    .where('id', query.account)
    .first()) as Row | undefined;
  const accountCurrency = text(account?.account_currency);
  const inCompany = accountCurrency === company.defaultCurrency;
  const parts = sources(knex, query.account, query.reportDate, inCompany);
  const union = knex.unionAll(parts as never, false).as('u');
  const totals = (await knex
    .select(
      knex.raw('coalesce(sum(u.debit), 0) as debit'),
      knex.raw('coalesce(sum(u.credit), 0) as credit'),
    )
    .from(union)
    .first()) as Row | undefined;
  const rows = (await knex
    .select('u.*')
    .from(knex.unionAll(parts as never, false).as('u'))
    .orderBy('u.posting_date')
    .orderBy('u.source')
    .orderBy('u.payment_entry', 'desc')
    .limit(query.limit + 1)
    .offset(query.offset)) as Row[];
  const balanceAsPerSystem = await balanceOn(knex, query.account, query.reportDate);
  const totalDebit = numberOf(totals?.debit);
  const totalCredit = numberOf(totals?.credit);
  const reflected = await notReflected(knex, query.account, query.reportDate, inCompany);
  return {
    account: query.account,
    accountCurrency,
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
    calculatedBankBalance: balanceAsPerSystem - totalDebit + totalCredit + reflected,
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
    account,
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
