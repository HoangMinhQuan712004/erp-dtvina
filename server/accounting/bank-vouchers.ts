import type { DatabaseConnection } from '@nocobase/db';

import { BT, knexOf, ledgerAccountOf } from './bank-allocation.js';
import { readCompany } from './company.js';
import { AccountingError } from './errors.js';
import { JOURNAL_TYPE } from './journal-types.js';
import { today } from './journal-build.js';
import { PAYMENT_TYPE } from './payment-types.js';
import { numberOf } from './posting-math.js';
import { dateText, text } from './records.js';

/**
 * The vouchers the reconciliation tool makes from a bank transaction: `create_payment_entry_bts`, `create_journal_entry_bts`,
 * `create_internal_transfer`, `create_bank_entry_and_reconcile`, `create_payment_entry_and_reconcile` and the bulk forms. Each
 * function answers the values and rows of one document, to be saved and approved through the document service (or handed back
 * unsaved for `allow_edit`). A sheet of amounts: one company currency, so the multi-currency branches are not made (B17).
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
export async function readFacts(tx: DatabaseConnection, id: string): Promise<BankFacts> {
  const knex = await knexOf(tx);
  const row = (await knex(BT).where('id', id).first()) as Row | undefined;
  if (!row || row.status !== 'approved')
    return refuse('ACCOUNTING_BANK_NOT_APPROVED', 'The bank transaction is not approved.', 'id');
  const bankAccount = text(row.bank_account) ?? '';
  const ledgerAccount = await ledgerAccountOf(knex, bankAccount);
  const account = (await knex('bank_accounts')
    .select('is_credit_card')
    .where('id', bankAccount)
    .first()) as Row | undefined;
  return {
    id,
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
    return refuse('ACCOUNTING_BANK_RULE_ACCOUNT', 'The account does not exist.', 'secondAccount');
  const kind = text(second.account_type);
  if ((kind === 'receivable' || kind === 'payable') && !(input.partyType && input.party))
    refuse(
      'ACCOUNTING_BANK_PARTY_REQUIRED',
      `Party Type and Party is required for Receivable / Payable account ${input.secondAccount}`,
      'party',
    );
  const company = await readCompany(tx);
  const costCenter = company.costCenter ?? null;
  return {
    type: JOURNAL_TYPE,
    values: {
      voucherType: input.entryType ?? 'journalEntry',
      postingDate: input.postingDate ?? today(),
      chequeDate: input.referenceDate ?? null,
      chequeNo: input.referenceNumber ?? null,
      modeOfPayment: input.modeOfPayment ?? null,
    },
    lines: {
      accounts: [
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
      ],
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
      ...(input.companyBankAccount ? { bankAccount: input.companyBankAccount } : {}),
    },
    lines: {},
  };
}

/**
 * `create_internal_transfer`: an Internal Transfer payment entry of what is unallocated between the bank's ledger account and the
 * other one: a withdrawal pays from the bank's account to the other, a deposit the other way.
 */
export function transferFromTransaction(
  facts: BankFacts,
  input: {
    readonly postingDate: string;
    readonly referenceDate: string;
    readonly referenceNo: string;
    readonly counterpartAccount: string;
    readonly remarks?: string | null | undefined;
    readonly dimensions?: Row | undefined;
  },
): DocumentSpec {
  needsUnallocated(facts);
  if (input.counterpartAccount === facts.ledgerAccount)
    refuse(
      'ACCOUNTING_BANK_TRANSFER_ACCOUNT',
      'A transfer needs two different accounts.',
      'counterpartAccount',
    );
  const withdrawal = facts.withdrawal > 0;
  return {
    type: PAYMENT_TYPE,
    values: {
      paymentType: 'internalTransfer',
      postingDate: input.postingDate,
      chequeDate: input.referenceDate,
      chequeNo: input.referenceNo,
      paidAmount: facts.unallocated,
      receivedAmount: facts.unallocated,
      ...(input.remarks ? { customRemarks: true, remarks: input.remarks } : {}),
      ...(input.dimensions ?? {}),
      paidFrom: withdrawal ? facts.ledgerAccount : input.counterpartAccount,
      paidTo: withdrawal ? input.counterpartAccount : facts.ledgerAccount,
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
      if (found?.report_type === 'profitAndLoss') costCenter = company.costCenter ?? null;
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
    },
    lines: { accounts },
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
  return journalFromEntries(tx, {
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
  });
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
