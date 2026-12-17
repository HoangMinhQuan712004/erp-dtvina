import type { DatabaseConnection } from '@nocobase/db';

import { BT, knexOf, ledgerAccountOf } from './bank-allocation.js';
import { bankCurrency } from './debt-currency.js';
import { readCompany } from './company.js';
import { AccountingError } from './errors.js';
import { JOURNAL_TYPE } from './journal-types.js';
import { today } from './journal-build.js';
import { PAYMENT_TYPE } from './payment-types.js';
import { getExchangeRate, missingRate } from './fx.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
import { dateText, text } from './records.js';

/**
 * The vouchers the reconciliation tool makes from a bank transaction: `create_payment_entry_bts`, `create_journal_entry_bts`,
 * `create_internal_transfer`, `create_bank_entry_and_reconcile`, `create_payment_entry_and_reconcile` and the bulk forms. Each
 * function answers the values and rows of one document, to be saved and approved through the document service (or handed back
 * unsaved for `allow_edit`).
 *
 * The amounts of a transaction are in its bank account's currency. For an account in another currency than the company's, the
 * rate of the posting day comes from the currency exchange table and the other side is worked out from it: a journal line in the
 * company's currency takes the dong value, a transfer takes the amount in the other account's currency.
 */

type Row = Record<string, unknown>;

export interface DocumentSpec {
  readonly type: string;
  readonly values: Row;
  readonly lines: Record<string, Row[]>;
}

export interface BankFacts {
  readonly id: string;
  readonly number: string | null;
  readonly deposit: number;
  readonly withdrawal: number;
  readonly unallocated: number;
  readonly bankAccount: string;
  readonly currency: string | null;
  /** The bank account's currency, and whether it differs from the company's. */
  readonly money: string;
  readonly foreign: boolean;
  readonly date: string | null;
  readonly referenceNumber: string | null;
  readonly description: string | null;
  readonly ledgerAccount: string;
  readonly isCreditCard: boolean;
}

const refuse = (
  reason: ConstructorParameters<typeof AccountingError>[0],
  message: string,
  field?: string,
): never => {
  throw new AccountingError(reason, message, field);
};

/** The transaction as the tools read it; it must be approved. */
export async function readFacts(
  tx: DatabaseConnection,
  id: string,
): Promise<BankFacts> {
  const knex = await knexOf(tx);
  const row = (await knex(BT).where('id', id).first()) as Row | undefined;
  if (!row || row.status !== 'approved')
    return refuse(
      'ACCOUNTING_BANK_NOT_APPROVED',
      'The bank transaction is not approved.',
      'id',
    );
  const bankAccount = text(row.bank_account) ?? '';
  const ledgerAccount = await ledgerAccountOf(knex, bankAccount);
  const account = (await knex('bank_accounts')
    .select('is_credit_card')
    .where('id', bankAccount)
    .first()) as Row | undefined;
  const company = (await readCompany(tx)).defaultCurrency;
  const own = await bankCurrency(tx, bankAccount, company);
  return {
    id,
    money: own?.currency ?? company,
    foreign: Boolean(own && own.currency !== company),
    number: text(row.number),
    deposit: numberOf(row.deposit),
    withdrawal: numberOf(row.withdrawal),
    unallocated: numberOf(row.unallocated_amount),
    bankAccount,
    currency: text(row.currency),
    date: dateText(row.date),
    referenceNumber: text(row.reference_number),
    description: text(row.description),
    ledgerAccount,
    isCreditCard: Boolean(account?.is_credit_card),
  };
}

/** `(reference_number or description or "")[:140]`. */
export const referenceOf = (facts: BankFacts): string =>
  (facts.referenceNumber ?? facts.description ?? '').slice(0, 140);

const needsUnallocated = (facts: BankFacts): void => {
  if (facts.unallocated <= 0)
    refuse(
      'ACCOUNTING_BANK_FULLY_RECONCILED',
      'The bank transaction is already fully reconciled.',
      'id',
    );
};

/** The rate of a currency on the day, from the currency exchange table (1 for the company's). */
async function rateOn(
  tx: DatabaseConnection,
  currency: string,
  company: string,
  date: string,
): Promise<number> {
  if (currency === company) return 1;
  const rate = await getExchangeRate(tx, currency, company, date);
  if (!(rate > 0)) throw missingRate(currency, company, 'exchangeRate');
  return rate;
}

/** The currency a ledger account is declared in; else the company's. */
async function declaredCurrency(
  tx: DatabaseConnection,
  account: string,
  company: string,
): Promise<string> {
  const knex = await knexOf(tx);
  const row = (await knex('accounts')
    .select('account_currency')
    .where('id', account)
    .first()) as Row | undefined;
  return text(row?.account_currency) ?? company;
}

/**
 * The rows of a journal entry made from a transaction of a bank account in another currency. The amounts given are the
 * transaction's: a row in that currency keeps them and takes the day's rate, a row in the company's currency takes their value.
 * What rounding leaves over goes on the last row in the company's currency, so the entry balances to the dong.
 */
async function inForeignMoney(
  tx: DatabaseConnection,
  facts: BankFacts,
  postingDate: string,
  rows: readonly Row[],
): Promise<Row[]> {
  const company = (await readCompany(tx)).defaultCurrency;
  const rate = await rateOn(tx, facts.money, company, postingDate);
  const precision = precisionOf(company);
  const value = (amount: unknown): number =>
    roundTo(numberOf(amount) * rate, precision);
  const out: Row[] = [];
  const own: number[] = [];
  for (const row of rows) {
    const currency =
      row.account === facts.ledgerAccount
        ? facts.money
        : await declaredCurrency(tx, String(row.account), company);
    if (currency !== facts.money && currency !== company)
      refuse(
        'ACCOUNTING_BANK_VOUCHER_CURRENCY',
        'The account is in a third currency: make the voucher on its own screen.',
        'account',
      );
    const debit = value(row.debitInAccountCurrency);
    const credit = value(row.creditInAccountCurrency);
    if (currency === company) {
      own.push(out.length);
      out.push({
        ...row,
        debitInAccountCurrency: debit,
        creditInAccountCurrency: credit,
        debit,
        credit,
        exchangeRate: 1,
      });
    } else out.push({ ...row, debit, credit, exchangeRate: rate });
  }
  const last = own.at(-1);
  if (last !== undefined) {
    const over = roundTo(
      out.reduce(
        (sum, row) => sum + numberOf(row.debit) - numberOf(row.credit),
        0,
      ),
      precision,
    );
    if (over) {
      const row = out[last];
      const side = numberOf(row.debit) ? 'debit' : 'credit';
      const amount = roundTo(
        numberOf(row[side]) + (side === 'debit' ? -over : over),
        precision,
      );
      out[last] = {
        ...row,
        [side]: amount,
        [`${side}InAccountCurrency`]: amount,
      };
    }
  }
  return out;
}

/** `create_journal_entry_bts`: two lines, the other account and the bank's; the amounts are the deposit or the withdrawal. */
export async function journalFromTransaction(
  tx: DatabaseConnection,
  facts: BankFacts,
  input: {
    readonly referenceNumber?: string | null | undefined;
    readonly referenceDate?: string | null | undefined;
    readonly postingDate?: string | null | undefined;
    readonly entryType?: string | null | undefined;
    readonly secondAccount: string;
    readonly modeOfPayment?: string | null | undefined;
    readonly partyType?: string | null | undefined;
    readonly party?: string | null | undefined;
  },
): Promise<DocumentSpec> {
  needsUnallocated(facts);
  const knex = await knexOf(tx);
  const second = (await knex('accounts')
    .select('account_type')
    .where('id', input.secondAccount)
    .first()) as Row | undefined;
  if (!second)
    return refuse(
      'ACCOUNTING_BANK_RULE_ACCOUNT',
      'The account does not exist.',
      'secondAccount',
    );
  const kind = text(second.account_type);
  if (
    (kind === 'receivable' || kind === 'payable') &&
    !(input.partyType && input.party)
  )
    refuse(
      'ACCOUNTING_BANK_PARTY_REQUIRED',
      `Party Type and Party is required for Receivable / Payable account ${input.secondAccount}`,
      'party',
    );
  const company = await readCompany(tx);
  const costCenter = company.costCenter ?? null;
  const postingDate = input.postingDate ?? today();
  const rows: Row[] = [
    {
      account: input.secondAccount,
      creditInAccountCurrency: facts.deposit,
      debitInAccountCurrency: facts.withdrawal,
      credit: facts.deposit,
      debit: facts.withdrawal,
      partyType: input.partyType ?? null,
      party: input.party ?? null,
      costCenter,
    },
    {
      account: facts.ledgerAccount,
      bankAccount: facts.bankAccount,
      creditInAccountCurrency: facts.withdrawal,
      debitInAccountCurrency: facts.deposit,
      credit: facts.withdrawal,
      debit: facts.deposit,
      costCenter,
    },
  ];
  return {
    type: JOURNAL_TYPE,
    values: {
      voucherType: input.entryType ?? 'journalEntry',
      postingDate,
      chequeDate: input.referenceDate ?? null,
      chequeNo: input.referenceNumber ?? null,
      modeOfPayment: input.modeOfPayment ?? null,
      ...(facts.foreign ? { multiCurrency: true } : {}),
    },
    lines: {
      accounts: facts.foreign
        ? await inForeignMoney(tx, facts, postingDate, rows)
        : rows,
    },
  };
}

/** `create_payment_entry_bts`: a receipt (deposit) or payment of what is still unallocated, with no invoice named. */
export async function paymentFromTransaction(
  tx: DatabaseConnection,
  facts: BankFacts,
  input: {
    readonly referenceNumber?: string | null | undefined;
    readonly referenceDate?: string | null | undefined;
    readonly partyType: string;
    readonly party: string;
    readonly postingDate?: string | null | undefined;
    readonly modeOfPayment?: string | null | undefined;
    readonly project?: string | null | undefined;
    readonly costCenter?: string | null | undefined;
    readonly companyBankAccount?: string | null | undefined;
  },
): Promise<DocumentSpec> {
  needsUnallocated(facts);
  void tx;
  const receive = facts.deposit > 0;
  return {
    type: PAYMENT_TYPE,
    values: {
      paymentType: receive ? 'receive' : 'pay',
      // As `create_payment_entry_bts`: what the call sends is what is stored. ERPNext's dialog (not the method) fills the
      // transaction's reference and date and requires them; a caller that wants them sends them.
      chequeNo: input.referenceNumber ?? null,
      chequeDate: input.referenceDate ?? null,
      partyType: input.partyType,
      party: input.party,
      postingDate: input.postingDate ?? today(),
      [receive ? 'paidTo' : 'paidFrom']: facts.ledgerAccount,
      paidAmount: facts.unallocated,
      receivedAmount: facts.unallocated,
      modeOfPayment: input.modeOfPayment ?? null,
      project: input.project ?? null,
      costCenter: input.costCenter ?? null,
      // The bank account says which currency the money is in.
      bankAccount: input.companyBankAccount ?? facts.bankAccount,
    },
    lines: {},
  };
}

/** The other side of a transfer: its ledger account, and the bank account and currency of the money there. */
async function counterpart(
  tx: DatabaseConnection,
  facts: BankFacts,
  chosen: string,
  mirrorId: string | null | undefined,
  company: string,
): Promise<{
  account: string;
  bankAccount: string | null;
  money: string;
  amount: number | null;
}> {
  const knex = await knexOf(tx);
  // The bulk action names a bank account; the dialog of one transaction names a ledger account.
  const named = await bankCurrency(tx, chosen, company);
  const mirror = mirrorId
    ? ((await knex(BT)
        .select('bank_account', 'unallocated_amount')
        .where('id', mirrorId)
        .first()) as Row | undefined)
    : undefined;
  const other = mirror
    ? await bankCurrency(tx, String(mirror.bank_account), company)
    : null;
  const account = named?.ledger ?? chosen;
  let bankAccount = named ? chosen : null;
  if (!bankAccount && other?.ledger === account)
    bankAccount = String(mirror!.bank_account);
  if (!bankAccount) {
    // The bank account of that ledger account: in the transaction's currency, else the company's, else the only one.
    const rows = (await knex('bank_accounts')
      .select('id')
      .where('company_account', account)
      .where('active', true)
      .whereNot('id', facts.bankAccount)) as Row[];
    const owned: { id: string; currency: string }[] = [];
    for (const row of rows) {
      const own = await bankCurrency(tx, String(row.id), company);
      if (own) owned.push({ id: String(row.id), currency: own.currency });
    }
    bankAccount =
      (
        owned.find((row) => row.currency === facts.money) ??
        owned.find((row) => row.currency === company) ??
        owned[0]
      )?.id ?? null;
  }
  const money = bankAccount
    ? ((await bankCurrency(tx, bankAccount, company))?.currency ?? company)
    : await declaredCurrency(tx, account, company);
  return {
    account,
    bankAccount,
    money,
    // What the other bank statement says arrived or left is better than a worked-out amount.
    amount:
      mirror && other?.currency === money
        ? numberOf(mirror.unallocated_amount)
        : null,
  };
}

/**
 * `create_internal_transfer`: an Internal Transfer payment entry of what is unallocated between the bank's ledger account and the
 * other one: a withdrawal pays from the bank's account to the other, a deposit the other way. Between two currencies the other
 * amount is the other statement's (the mirror transaction), else worked out at the day's rates.
 */
export async function transferFromTransaction(
  tx: DatabaseConnection,
  facts: BankFacts,
  input: {
    readonly postingDate: string;
    readonly referenceDate: string;
    readonly referenceNo: string;
    readonly counterpartAccount: string;
    readonly mirrorTransactionId?: string | null | undefined;
    readonly remarks?: string | null | undefined;
    readonly dimensions?: Row | undefined;
  },
): Promise<DocumentSpec> {
  needsUnallocated(facts);
  const company = (await readCompany(tx)).defaultCurrency;
  const other = await counterpart(
    tx,
    facts,
    input.counterpartAccount,
    input.mirrorTransactionId,
    company,
  );
  // One ledger account may hold two bank accounts of two currencies: money between them is a transfer too.
  if (
    other.account === facts.ledgerAccount &&
    (!other.bankAccount || other.bankAccount === facts.bankAccount)
  )
    refuse(
      'ACCOUNTING_BANK_TRANSFER_ACCOUNT',
      'A transfer needs two different accounts.',
      'counterpartAccount',
    );
  let amount = other.amount ?? facts.unallocated;
  if (other.amount === null && other.money !== facts.money)
    amount = roundTo(
      (facts.unallocated *
        (await rateOn(tx, facts.money, company, input.postingDate))) /
        (await rateOn(tx, other.money, company, input.postingDate)),
      precisionOf(other.money),
    );
  const withdrawal = facts.withdrawal > 0;
  return {
    type: PAYMENT_TYPE,
    values: {
      paymentType: 'internalTransfer',
      postingDate: input.postingDate,
      chequeDate: input.referenceDate,
      chequeNo: input.referenceNo,
      paidAmount: withdrawal ? facts.unallocated : amount,
      receivedAmount: withdrawal ? amount : facts.unallocated,
      ...(input.remarks ? { customRemarks: true, remarks: input.remarks } : {}),
      ...(input.dimensions ?? {}),
      paidFrom: withdrawal ? facts.ledgerAccount : other.account,
      paidTo: withdrawal ? other.account : facts.ledgerAccount,
      paidFromBankAccount: withdrawal ? facts.bankAccount : other.bankAccount,
      paidToBankAccount: withdrawal ? other.bankAccount : facts.bankAccount,
    },
    lines: {},
  };
}

export interface EntryRow {
  readonly account: string;
  readonly debit?: number | undefined;
  readonly credit?: number | undefined;
  readonly partyType?: string | null | undefined;
  readonly party?: string | null | undefined;
  readonly costCenter?: string | null | undefined;
  readonly userRemark?: string | null | undefined;
}

/**
 * `create_bank_entry_and_reconcile`: a bank entry or credit card entry of the rows given. A row on a profit and loss account with
 * no cost centre takes the company's default cost centre.
 */
export async function journalFromEntries(
  tx: DatabaseConnection,
  input: {
    readonly chequeDate: string;
    readonly postingDate: string;
    readonly chequeNo: string;
    readonly entries: readonly EntryRow[];
    readonly userRemark?: string | null | undefined;
    readonly voucherType?: string | undefined;
    readonly dimensions?: Row | undefined;
  },
  facts?: BankFacts,
): Promise<DocumentSpec> {
  const knex = await knexOf(tx);
  const company = await readCompany(tx);
  const accounts: Row[] = [];
  for (const entry of input.entries) {
    let costCenter = text(entry.costCenter);
    if (!costCenter) {
      const found = (await knex('accounts')
        .select('report_type')
        .where('id', entry.account)
        .first()) as Row | undefined;
      if (found?.report_type === 'profitAndLoss')
        costCenter = company.costCenter ?? null;
    }
    accounts.push({
      account: entry.account,
      debitInAccountCurrency: entry.debit ?? 0,
      creditInAccountCurrency: entry.credit ?? 0,
      debit: entry.debit ?? 0,
      credit: entry.credit ?? 0,
      partyType: entry.party ? (entry.partyType ?? null) : null,
      party: entry.party ?? null,
      userRemark: entry.userRemark ?? null,
      costCenter,
      ...(entry.account === facts?.ledgerAccount
        ? { bankAccount: facts.bankAccount }
        : {}),
      ...(input.dimensions ?? {}),
    });
  }
  return {
    type: JOURNAL_TYPE,
    values: {
      voucherType: input.voucherType ?? 'bankEntry',
      chequeDate: input.chequeDate,
      postingDate: input.postingDate,
      chequeNo: input.chequeNo,
      userRemark: input.userRemark ?? null,
      ...(facts?.foreign ? { multiCurrency: true } : {}),
    },
    lines: {
      accounts: facts?.foreign
        ? await inForeignMoney(tx, facts, input.postingDate, accounts)
        : accounts,
    },
  };
}

/**
 * `create_bulk_bank_entry_and_reconcile` for one transaction: two rows, the bank's (credit for a withdrawal, debit for a deposit)
 * and the account given the other way, of what is unallocated; a credit card account makes a credit card entry.
 */
export async function bulkEntry(
  tx: DatabaseConnection,
  facts: BankFacts,
  account: string,
): Promise<DocumentSpec> {
  needsUnallocated(facts);
  const withdrawal = facts.withdrawal > 0;
  const amount = facts.unallocated;
  return journalFromEntries(
    tx,
    {
      chequeDate: facts.date ?? '',
      postingDate: facts.date ?? '',
      chequeNo: referenceOf(facts),
      userRemark: facts.description,
      voucherType: facts.isCreditCard ? 'creditCardEntry' : 'bankEntry',
      entries: withdrawal
        ? [
            { account: facts.ledgerAccount, credit: amount, debit: 0 },
            { account, debit: amount, credit: 0 },
          ]
        : [
            { account: facts.ledgerAccount, debit: amount, credit: 0 },
            { account, credit: amount, debit: 0 },
          ],
    },
    facts,
  );
}

/** `create_bulk_payment_entry_and_reconcile` for one transaction. */
export function bulkPayment(
  facts: BankFacts,
  input: {
    readonly partyType: string;
    readonly party: string;
    readonly account: string;
    readonly modeOfPayment?: string | null | undefined;
  },
): DocumentSpec {
  needsUnallocated(facts);
  const withdrawal = facts.withdrawal > 0;
  return {
    type: PAYMENT_TYPE,
    values: {
      paymentType: withdrawal ? 'pay' : 'receive',
      bankAccount: facts.bankAccount,
      modeOfPayment: input.modeOfPayment ?? null,
      partyType: input.partyType,
      party: input.party,
      paidFrom: withdrawal ? facts.ledgerAccount : input.account,
      paidTo: withdrawal ? input.account : facts.ledgerAccount,
      paidAmount: facts.unallocated,
      receivedAmount: facts.unallocated,
      chequeDate: facts.date,
      postingDate: facts.date,
      chequeNo: referenceOf(facts),
    },
    lines: {},
  };
}
