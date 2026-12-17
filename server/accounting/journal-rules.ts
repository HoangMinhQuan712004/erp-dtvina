import type { DatabaseConnection } from '@nocobase/db';

import {
  bankCurrency,
  bookShare,
  debtFigures,
  orderMoney,
} from './debt-currency.js';
import { AccountingError, type AccountingErrorReason } from './errors.js';
import { getExchangeRate } from './fx.js';
import { JOURNAL_LINES, JOURNAL_LINES_COLLECTION } from './journal-types.js';
import type {
  JournalReferences,
  ReferencedInvoice,
  ReferencedOrder,
} from './journal-references.js';
import { moneyInWords } from './money-words.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
import { dateText, flag, text } from './records.js';

/**
 * The checks and derived fields of a journal entry (journal_entry.py `validate`, :142, and `journal_entry/services/
 * reference_validator.py`), written once and run twice: when the entry is saved (so the person sees the refusal at the form) and
 * again when it is posted (`build` of the type: a reference may have been paid since, a party blocked, an account changed). The
 * second run is the one that counts; the first only spares a round trip.
 *
 * Every refusal is an `AccountingError` with a reason of its own (`ACCOUNTING_JE_*`), which the client translates.
 */

type Row = Record<string, unknown>;

export interface JournalContext {
  readonly tx: DatabaseConnection;
  readonly currency: string;
  readonly references: JournalReferences;
  /** `YYYY-MM-DD` of today, for a hold that ends on a date. */
  readonly today: string;
  /** The saved entry's id; absent while it is being created. */
  readonly id: string | null;
}

export interface JournalHeader {
  readonly voucherType: string;
  readonly postingDate: string | null;
  readonly chequeNo: string | null;
  readonly chequeDate: string | null;
  readonly isOpening: boolean;
  readonly multiCurrency: boolean;
  readonly customRemark: boolean;
  readonly remark: string | null;
  readonly billNo: string | null;
  readonly billDate: string | null;
  readonly payToRecdFrom: string | null;
  readonly reversalOf?: string | null;
}

export type JournalMode = 'save' | 'post';

/** What the check derives for the header (written back as values) and the cautions that refuse nothing. */
export interface JournalOutcome {
  readonly values: Record<string, unknown>;
  readonly warnings: readonly JournalWarning[];
}

/** `msgprint(alert=True)` and `msgprint` of ERPNext: said, not refused. */
export interface JournalWarning {
  readonly reason: 'ADVANCE_NOT_MARKED' | 'ADVANCE_ACCOUNT';
  /** The 1-based line it is about. */
  readonly line?: number;
  readonly account?: string;
  readonly accounts?: readonly string[];
}

/** The header columns of a stored or incoming record, read as the rules need them. */
export function journalHeaderOf(record: Row): JournalHeader {
  return {
    voucherType: text(record.voucherType) ?? 'journalEntry',
    postingDate: dateText(record.postingDate),
    chequeNo: text(record.chequeNo),
    chequeDate: dateText(record.chequeDate),
    isOpening: flag(record.isOpening),
    multiCurrency: flag(record.multiCurrency),
    customRemark: flag(record.customRemark),
    remark: text(record.remark),
    billNo: text(record.billNo),
    billDate: dateText(record.billDate),
    payToRecdFrom: text(record.payToRecdFrom),
    reversalOf: text(record.reversalOf),
  };
}

const RECEIVABLE = 'receivable';
const PAYABLE = 'payable';
/** The type an account type of a party belongs to: a customer owes on a receivable account, a supplier on a payable one. */
const PARTY_ACCOUNT: Readonly<Record<string, string>> = {
  customer: RECEIVABLE,
  supplier: PAYABLE,
};
/** `reference_type`s the reference validator reads the party and account of (`REFERENCE_PARTY_ACCOUNT_FIELDS`). */
const PARTY_REFERENCES = new Set([
  'salesInvoice',
  'purchaseInvoice',
  'salesOrder',
  'purchaseOrder',
]);
const ORDERS = new Set(['salesOrder', 'purchaseOrder']);
const INVOICES = new Set(['salesInvoice', 'purchaseInvoice']);
const REFERENCE_TYPES_OF_OPEN_ROWS = new Set([
  '',
  'salesOrder',
  'purchaseOrder',
]);

const fail = (
  reason: AccountingErrorReason,
  message: string,
  index: number | null,
  field: string,
  metadata?: Record<string, unknown>,
): never => {
  throw new AccountingError(
    reason,
    index === null ? message : `Row ${index + 1}: ${message}`,
    index === null ? field : `lines.${JOURNAL_LINES}.${index}.${field}`,
    index === null ? metadata : { line: index + 1, ...metadata },
  );
};

const isExchangeGainLoss = (header: JournalHeader): boolean =>
  header.voucherType === 'exchangeGainOrLoss' && header.multiCurrency;

const isRevaluationOnly = (header: JournalHeader, row: Row): boolean =>
  header.voucherType === 'exchangeRateRevaluation' &&
  !numberOf(row.debitInAccountCurrency) &&
  !numberOf(row.creditInAccountCurrency);

interface AccountFacts {
  readonly id: string;
  readonly number: string | null;
  readonly name: string;
  readonly accountType: string | null;
  readonly rootType: string | null;
  readonly accountCurrency: string | null;
}

async function readAccounts(
  tx: DatabaseConnection,
  ids: readonly string[],
): Promise<Map<string, AccountFacts>> {
  const found = new Map<string, AccountFacts>();
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return found;
  const rows = await tx.query
    .selectFrom('accounts')
    .select([
      'id',
      'accountNumber',
      'name',
      'accountType',
      'rootType',
      'accountCurrency',
    ])
    .where('id', 'in', unique)
    .execute<Row>();
  for (const row of rows)
    found.set(String(row.id), {
      id: String(row.id),
      number: text(row.accountNumber),
      name: text(row.name) ?? '',
      accountType: text(row.accountType),
      rootType: text(row.rootType),
      accountCurrency: text(row.accountCurrency),
    });
  return found;
}

interface PartyFacts {
  readonly name: string;
  readonly onHold: boolean;
  readonly holdType: string | null;
  readonly releaseDate: string | null;
}

async function readParties(
  tx: DatabaseConnection,
  type: 'customer' | 'supplier',
  ids: readonly string[],
): Promise<Map<string, PartyFacts>> {
  const found = new Map<string, PartyFacts>();
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return found;
  const rows =
    type === 'supplier'
      ? await tx.query
          .selectFrom('suppliers')
          .select(['id', 'name', 'onHold', 'holdType', 'releaseDate'])
          .where('id', 'in', unique)
          .execute<Row>()
      : await tx.query
          .selectFrom('customers')
          .select(['id', 'name'])
          .where('id', 'in', unique)
          .execute<Row>();
  for (const row of rows)
    found.set(String(row.id), {
      name: text(row.name) ?? '',
      onHold: flag(row.onHold),
      holdType: text(row.holdType),
      releaseDate: dateText(row.releaseDate),
    });
  return found;
}

/** The label of an account in a sentence: "112 Tiền gửi". */
const labelOf = (account: AccountFacts | undefined, id: string): string =>
  account ? [account.number, account.name].filter(Boolean).join(' ') : id;

/** The currency of the debt a row names: the invoice's party currency, or the other entry's line. */
async function referencedCurrency(
  context: JournalContext,
  row: Row,
): Promise<string | null> {
  const { tx, currency } = context;
  const type = text(row.referenceType);
  const name = text(row.referenceName);
  if (!type || !name) return null;
  if (type === 'salesInvoice' || type === 'purchaseInvoice') {
    const found = await tx.query
      .selectFrom(
        type === 'salesInvoice' ? 'salesInvoices' : 'purchaseInvoices',
      )
      .select(['partyAccountCurrency', 'currency'])
      .where('id', '=', name)
      .executeTakeFirst<Row>();
    return found
      ? (text(found.partyAccountCurrency) ?? text(found.currency) ?? currency)
      : null;
  }
  if (type === 'journalEntry') {
    const line = await tx.query
      .selectFrom(JOURNAL_LINES_COLLECTION)
      .select(['accountCurrency'])
      .where('documentId', '=', name)
      .where('account', '=', text(row.account) ?? '')
      .where('party', '=', text(row.party) ?? '')
      .executeTakeFirst<Row>();
    return line ? (text(line.accountCurrency) ?? currency) : null;
  }
  const order = await orderMoney(tx, type, name, currency);
  return order?.currency ?? null;
}

/**
 * The currency of a row (docs/design/ngoai-te.md, decisions 1 and 5): the account's when it is kept in a foreign one.
 * On an account kept in the company's currency, a party row takes the currency of the debt it names, else the one chosen;
 * a bank row that names a bank account takes the deposit's. A debt in another currency is refused.
 */
async function rowCurrency(
  context: JournalContext,
  row: Row,
  account: AccountFacts | undefined,
  index: number,
): Promise<string> {
  const { tx, currency } = context;
  const declared = account?.accountCurrency || currency;
  const party =
    text(row.party) !== null &&
    (account?.accountType === RECEIVABLE || account?.accountType === PAYABLE);
  const owed = party ? await referencedCurrency(context, row) : null;
  const chosen = text(row.accountCurrency);
  const refused = (other: string): never =>
    fail(
      'ACCOUNTING_JE_REFERENCE_CURRENCY',
      `The voucher named is in ${other}, the row is in another currency.`,
      index,
      'referenceName',
      { currency: other },
    );
  if (declared !== currency) {
    if (owed && owed !== declared) refused(owed);
    return declared;
  }
  if (party) {
    if (owed) {
      if (chosen && chosen !== currency && chosen !== owed) refused(owed);
      return owed;
    }
    return chosen ?? currency;
  }
  if (account?.accountType === 'bank' && text(row.bankAccount)) {
    const bank = await bankCurrency(tx, String(row.bankAccount), currency);
    if (bank) return bank.currency;
  }
  return currency;
}

/**
 * TT99 1.2.2.a, TT133 1.3: what takes a debt off leaves the books at the value it is carried at, revaluations included;
 * the last part takes all that is left, so both currencies come to nil.
 */
async function atBookValue(
  context: JournalContext,
  row: Row,
  taken: Map<string, number>,
): Promise<void> {
  const type = text(row.referenceType);
  const name = text(row.referenceName);
  if (
    !type ||
    !name ||
    (type !== 'salesInvoice' &&
      type !== 'purchaseInvoice' &&
      type !== 'journalEntry')
  )
    return;
  // The side that takes off what is owed; the other one for a return, which is carried the other way round.
  const settling =
    row.accountType === RECEIVABLE
      ? 'credit'
      : row.accountType === PAYABLE
        ? 'debit'
        : null;
  if (!settling) return;
  const key = {
    type,
    id: name,
    account: text(row.account),
    party: text(row.party),
    currency: String(row.accountCurrency),
  };
  const figures = await debtFigures(context.tx, key);
  const sign = figures.amount < 0 ? -1 : 1;
  const side = sign > 0 ? settling : settling === 'credit' ? 'debit' : 'credit';
  const amount = numberOf(row[`${side}InAccountCurrency`]);
  if (!(amount > 0)) return;
  const at = Object.values(key).join('|');
  const before = taken.get(at) ?? 0;
  const upTo = bookShare(figures, sign * (before + amount), context.currency);
  if (upTo === null) return;
  taken.set(at, before + amount);
  const share = roundTo(
    sign *
      (upTo -
        (before
          ? (bookShare(figures, sign * before, context.currency) ?? 0)
          : 0)),
    precisionOf(context.currency),
  );
  row[side] = share;
  row.exchangeRate = roundTo(share / amount, 9);
}

/**
 * `validate` of the journal entry. Rewrites the derived columns of `rows` in place (the lines are the ones being saved, or the
 * stored ones read for a re-check) and answers the derived header values.
 */
export async function checkJournal(
  context: JournalContext,
  header: JournalHeader,
  rows: Row[],
  mode: JournalMode,
): Promise<JournalOutcome> {
  const { tx, currency } = context;
  const precision = precisionOf(currency);
  const exempt = isExchangeGainLoss(header);
  // `validate_empty_accounts_table` (:1038).
  if (!rows.length)
    fail(
      'ACCOUNTING_JE_NO_ACCOUNTS',
      'Accounts table cannot be blank.',
      null,
      `lines.${JOURNAL_LINES}`,
    );
  const accounts = await readAccounts(
    tx,
    rows.map((row) => text(row.account) ?? ''),
  );
  const customers = await readParties(
    tx,
    'customer',
    rows
      .filter((row) => row.partyType === 'customer')
      .map((row) => text(row.party) ?? ''),
  );
  const suppliers = await readParties(
    tx,
    'supplier',
    rows
      .filter((row) => row.partyType === 'supplier')
      .map((row) => text(row.party) ?? ''),
  );
  const partyOf = (row: Row): PartyFacts | undefined =>
    row.partyType === 'customer'
      ? customers.get(text(row.party) ?? '')
      : row.partyType === 'supplier'
        ? suppliers.get(text(row.party) ?? '')
        : undefined;

  // `validate_party` (:502): a receivable or payable account needs a party of the matching kind.
  rows.forEach((row, index) => {
    const account = accounts.get(text(row.account) ?? '');
    const kind = account?.accountType;
    const partyType = text(row.partyType);
    const party = text(row.party);
    if (kind === RECEIVABLE || kind === PAYABLE) {
      if (!partyType || !party)
        fail(
          'ACCOUNTING_GL_PARTY_REQUIRED',
          `Party Type and Party is required for the receivable / payable account ${labelOf(account, String(row.account))}.`,
          index,
          'party',
        );
      else if (PARTY_ACCOUNT[partyType] !== kind)
        fail(
          'ACCOUNTING_JE_PARTY_TYPE_MISMATCH',
          `Account ${labelOf(account, String(row.account))} and the party type ${partyType} have different account types.`,
          index,
          'partyType',
        );
    } else if (partyType || party) {
      fail(
        'ACCOUNTING_GL_PARTY_ACCOUNT_TYPE',
        'Only a receivable or payable account takes a party.',
        index,
        'party',
      );
    }
  });

  // `validate_depr_account_and_depr_entry_voucher_type` (journal_entry/services/asset_service.py:25, B20-2): a line on a depreciation
  // account needs the type Depreciation Entry and an expense account.
  rows.forEach((row, index) => {
    const account = accounts.get(text(row.account) ?? '');
    if (account?.accountType !== 'depreciation') return;
    if (header.voucherType !== 'depreciationEntry')
      fail(
        'ACCOUNTING_ASSET_DEPR_ENTRY_TYPE',
        'Journal Entry type should be set as Depreciation Entry for asset depreciation.',
        null,
        'voucherType',
      );
    if (account.rootType !== 'expense')
      fail(
        'ACCOUNTING_ASSET_DEPR_ENTRY_EXPENSE',
        `Account ${labelOf(account, String(row.account))} should be of type Expense.`,
        index,
        'account',
      );
  });

  // `ensure_supplier_is_not_blocked` (accounts_controller.py:164 to 195): paying out of cash or a bank to a supplier on hold.
  const paysOut = rows.some((row) => {
    const kind = accounts.get(text(row.account) ?? '')?.accountType;
    return (
      (kind === 'bank' || kind === 'cash') &&
      numberOf(row.creditInAccountCurrency) -
        numberOf(row.debitInAccountCurrency) >
        0
    );
  });
  if (paysOut)
    rows.forEach((row, index) => {
      if (
        row.partyType !== 'supplier' ||
        numberOf(row.debitInAccountCurrency) -
          numberOf(row.creditInAccountCurrency) <=
          0
      )
        return;
      const supplier = suppliers.get(text(row.party) ?? '');
      if (
        supplier?.onHold &&
        (supplier.holdType === 'all' || supplier.holdType === 'payments') &&
        (!supplier.releaseDate || context.today < supplier.releaseDate)
      )
        fail(
          'ACCOUNTING_JE_SUPPLIER_BLOCKED',
          `${supplier.name} is blocked so this transaction cannot proceed.`,
          index,
          'party',
        );
    });

  // `validate_entries_for_advance` (:559): the refusals; the reminder is `journalWarnings`.
  rows.forEach((row, index) => {
    const referenceType = text(row.referenceType);
    const advance = text(row.isAdvance) ?? 'no';
    const debit = numberOf(row.debitInAccountCurrency);
    const credit = numberOf(row.creditInAccountCurrency);
    if (
      referenceType !== 'salesInvoice' &&
      referenceType !== 'purchaseInvoice' &&
      referenceType !== 'journalEntry'
    ) {
      const advanceSide =
        (row.partyType === 'customer' && credit > 0) ||
        (row.partyType === 'supplier' && debit > 0);
      // ERPNext only says it (`msgprint`) while the line is marked No; the design asks for a refusal: a payment against an
      // order is an advance, and `Là khoản trả trước` must say so.
      if (advanceSide && ORDERS.has(referenceType ?? '') && advance !== 'yes')
        fail(
          'ACCOUNTING_JE_ADVANCE_ORDER',
          'Payment against a sales or purchase order should always be marked as advance.',
          index,
          'isAdvance',
        );
      if (advance === 'yes') {
        if (row.partyType === 'customer' && debit > 0)
          fail(
            'ACCOUNTING_JE_ADVANCE_CUSTOMER_DEBIT',
            'An advance against a customer must be a credit.',
            index,
            'isAdvance',
          );
        else if (row.partyType === 'supplier' && credit > 0)
          fail(
            'ACCOUNTING_JE_ADVANCE_SUPPLIER_CREDIT',
            'An advance against a supplier must be a debit.',
            index,
            'isAdvance',
          );
      }
    }
  });

  // `validate_multi_currency` (:714), `set_exchange_rate` (:749), `set_amounts_in_company_currency` (:736): a line on an account in
  // another currency takes its rate from the invoice it refers to, else the rate of the day (`get_exchange_rate`), unless one was typed.
  let foreign = false;
  // How much of each debt the rows above already took, for the book value of the next (two rows may pay one invoice).
  const taken = new Map<string, number>();
  for (const [index, row] of rows.entries()) {
    const account = accounts.get(text(row.account) ?? '');
    row.accountType = account?.accountType ?? null;
    const accountCurrency = await rowCurrency(context, row, account, index);
    row.accountCurrency = accountCurrency;
    // A revaluation row on a debt or a deposit carries the company's currency only: its own amount does not change.
    if (accountCurrency !== currency && isRevaluationOnly(header, row)) {
      foreign = true;
      row.exchangeRate = 0;
      row.debit = roundTo(numberOf(row.debit), precision);
      row.credit = roundTo(numberOf(row.credit), precision);
      continue;
    }
    if (accountCurrency === currency) row.exchangeRate = 1;
    else if (exempt) foreign = true;
    else {
      if (
        numberOf(row.debitInAccountCurrency) ||
        numberOf(row.creditInAccountCurrency)
      )
        foreign = true;
      else if (!numberOf(row.exchangeRate)) {
        // Nothing booked in the account's currency on this line: it has no rate to ask for (`alternate_currency`, :727).
        row.exchangeRate = 0;
        row.debit = 0;
        row.credit = 0;
        continue;
      }
      const typed = numberOf(row.exchangeRate);
      const reference = text(row.referenceType);
      const invoiced =
        (reference === 'salesInvoice' || reference === 'purchaseInvoice') &&
        text(row.referenceName);
      if (!typed || typed === 1 || invoiced) {
        let rate = 0;
        if (invoiced) {
          const found = await tx.query
            .selectFrom(
              reference === 'salesInvoice'
                ? 'salesInvoices'
                : 'purchaseInvoices',
            )
            .select(['conversionRate'])
            .where('id', '=', String(row.referenceName))
            .executeTakeFirst<Row>();
          rate = numberOf(found?.conversionRate);
        }
        if (!rate && header.postingDate)
          rate = await getExchangeRate(
            tx,
            accountCurrency,
            currency,
            header.postingDate,
          );
        row.exchangeRate = rate || typed;
      }
      if (!numberOf(row.exchangeRate))
        fail(
          'ACCOUNTING_JE_EXCHANGE_RATE_REQUIRED',
          `Row ${index + 1}: Exchange Rate is mandatory (${accountCurrency} to ${currency}).`,
          index,
          'exchangeRate',
        );
    }
    if (!exempt) {
      const rowPrecision = precisionOf(accountCurrency);
      const debitIn = roundTo(
        numberOf(row.debitInAccountCurrency),
        rowPrecision,
      );
      const creditIn = roundTo(
        numberOf(row.creditInAccountCurrency),
        rowPrecision,
      );
      row.debitInAccountCurrency = debitIn;
      row.creditInAccountCurrency = creditIn;
      row.debit = roundTo(debitIn * numberOf(row.exchangeRate), precision);
      row.credit = roundTo(creditIn * numberOf(row.exchangeRate), precision);
      if (accountCurrency !== currency && !header.reversalOf)
        await atBookValue(context, row, taken);
    }
  }

  // `validate_debit_credit_amount` (:684) and `set_total_debit_credit` (:699).
  if (!exempt)
    rows.forEach((row, index) => {
      if (!numberOf(row.debit) && !numberOf(row.credit))
        fail(
          'ACCOUNTING_GL_ZERO_AMOUNT',
          'Both Debit and Credit values cannot be zero.',
          index,
          'debitInAccountCurrency',
        );
    });
  let totalDebit = 0;
  let totalCredit = 0;
  rows.forEach((row, index) => {
    if (numberOf(row.debit) && numberOf(row.credit))
      fail(
        'ACCOUNTING_JE_BOTH_SIDES',
        'You cannot credit and debit the same account at the same time.',
        index,
        'creditInAccountCurrency',
      );
    totalDebit = roundTo(totalDebit + numberOf(row.debit), precision);
    totalCredit = roundTo(totalCredit + numberOf(row.credit), precision);
  });
  const difference = roundTo(totalDebit - totalCredit, precision);

  await checkReferences(context, header, rows, accounts, exempt);

  // `set_against_account` (:661), only while the entry is a draft, which is every save.
  const nameOf = (row: Row): string => {
    const party = partyOf(row);
    if (party?.name) return party.name;
    const account = accounts.get(text(row.account) ?? '');
    return account ? account.name : (text(row.account) ?? '');
  };
  const debited: string[] = [];
  const credited: string[] = [];
  for (const row of rows) {
    if (numberOf(row.debit) > 0) debited.push(nameOf(row));
    if (numberOf(row.credit) > 0) credited.push(nameOf(row));
  }
  for (const row of rows) {
    if (numberOf(row.debit) > 0)
      row.againstAccount = [...new Set(credited)].join(', ');
    if (numberOf(row.credit) > 0)
      row.againstAccount = [...new Set(debited)].join(', ');
  }
  // A deferred journal's rows name the customer or the supplier of the invoice they refer to (`set_against_account`, :902).
  if (
    header.voucherType === 'deferredRevenue' ||
    header.voucherType === 'deferredExpense'
  )
    for (const row of rows) {
      const type = text(row.referenceType);
      const name = text(row.referenceName);
      if (!type || !name || !INVOICES.has(type)) continue;
      const found = await tx.query
        .selectFrom(
          type === 'salesInvoice' ? 'salesInvoices' : 'purchaseInvoices',
        )
        .select([type === 'salesInvoice' ? 'customerName' : 'supplierName'])
        .where('id', '=', name)
        .executeTakeFirst<Row>();
      row.againstAccount =
        text(found?.customerName) ?? text(found?.supplierName) ?? null;
    }

  const remark = await remarkOf(context, header, rows);
  const printed = printFields(rows, accounts, customers, suppliers, currency);

  const values: Record<string, unknown> = {
    isOpening: header.voucherType === 'openingEntry' ? true : header.isOpening,
    multiCurrency: header.multiCurrency || foreign,
    totalDebit,
    totalCredit,
    difference,
    totalAmountCurrency: printed.payTo ? currency : null,
    totalAmount: printed.amount,
    totalAmountInWords: printed.payTo
      ? moneyInWords(printed.amount, currency)
      : null,
    payToRecdFrom: printed.payTo ?? header.payToRecdFrom,
    title:
      printed.payTo ??
      header.payToRecdFrom ??
      labelOf(
        accounts.get(text(rows[0]?.account) ?? ''),
        text(rows[0]?.account) ?? '',
      ),
    // `create_remarks`: not rewritten when the person writes their own.
    ...(header.customRemark ? {} : { remark }),
  };
  if (!header.customRemark && !remark) values.remark = null;

  if (mode === 'post') {
    // `before_submit` (:236, :690) and `validate_cheque_info` (:548).
    if (!exempt && difference !== 0)
      throw new AccountingError(
        'ACCOUNTING_JE_UNBALANCED',
        `Total Debit must be equal to Total Credit. The difference is ${difference}.`,
        'difference',
        { difference },
      );
    assertChequeInfo(header);
  } else if (header.chequeNo && !header.chequeDate && !header.customRemark) {
    // `_get_cheque_remark` (:818): the remark cannot be made without the date.
    throw new AccountingError(
      'ACCOUNTING_JE_CHEQUE_DATE_REQUIRED',
      'Please enter the date of the bank document.',
      'chequeDate',
    );
  }
  return { values, warnings: journalWarnings(rows, []) };
}

/** `validate_cheque_info` (:548): a bank entry needs the number and the date; a date needs its number. */
export function assertChequeInfo(header: {
  readonly voucherType: string;
  readonly chequeNo: string | null;
  readonly chequeDate: string | null;
}): void {
  if (
    header.voucherType === 'bankEntry' &&
    (!header.chequeNo || !header.chequeDate)
  )
    throw new AccountingError(
      'ACCOUNTING_JE_CHEQUE_REQUIRED',
      'The number and date of the bank document are required for a bank entry.',
      header.chequeNo ? 'chequeDate' : 'chequeNo',
    );
  if (header.chequeDate && !header.chequeNo)
    throw new AccountingError(
      'ACCOUNTING_JE_CHEQUE_NO_REQUIRED',
      'The number of the bank document is mandatory if you enter its date.',
      'chequeNo',
    );
}

/**
 * The cautions of `validate_entries_for_advance` (:559) and `validate_advance_accounts` (:198): a customer credited or a supplier
 * debited with no invoice or entry named and `Là khoản trả trước` left at No; and the use of the company's default advance
 * accounts, whose entries cannot be reconciled. Nothing is refused: ERPNext only says them.
 */
export function journalWarnings(
  rows: readonly Row[],
  advanceAccounts: readonly string[],
): JournalWarning[] {
  const warnings: JournalWarning[] = [];
  rows.forEach((row, index) => {
    const referenceType = text(row.referenceType);
    if (
      referenceType === 'salesInvoice' ||
      referenceType === 'purchaseInvoice' ||
      referenceType === 'journalEntry'
    )
      return;
    const advanceSide =
      (row.partyType === 'customer' && numberOf(row.credit) > 0) ||
      (row.partyType === 'supplier' && numberOf(row.debit) > 0);
    if (advanceSide && (text(row.isAdvance) ?? 'no') === 'no')
      warnings.push({
        reason: 'ADVANCE_NOT_MARKED',
        line: index + 1,
        account: text(row.account) ?? '',
      });
  });
  const used = [
    ...new Set(
      rows
        .map((row) => text(row.account) ?? '')
        .filter((account) => advanceAccounts.includes(account)),
    ),
  ];
  if (used.length) warnings.push({ reason: 'ADVANCE_ACCOUNT', accounts: used });
  return warnings;
}

/**
 * `get_deferred_booking_accounts` (deferred_revenue.py): the account of the invoice row a deferred journal's line must book to. A
 * sales row books the holding account on the debit side and the income account on the credit side; a purchase row books the holding
 * account on the credit side and the expense account on the debit side.
 */
async function deferredBookingAccount(
  tx: DatabaseConnection,
  type: string,
  detailNo: string,
  side: 'debit' | 'credit',
): Promise<string | null> {
  const sales = type === 'salesInvoice';
  const row = await tx.query
    .selectFrom(sales ? 'salesInvoiceItems' : 'purchaseInvoiceItems')
    .select(
      sales
        ? ['incomeAccount', 'deferredRevenueAccount']
        : ['expenseAccount', 'deferredExpenseAccount'],
    )
    .where('id', '=', detailNo)
    .executeTakeFirst<Row>();
  if (!row) return null;
  if (sales)
    return text(
      side === 'debit' ? row.deferredRevenueAccount : row.incomeAccount,
    );
  return text(
    side === 'debit' ? row.expenseAccount : row.deferredExpenseAccount,
  );
}

/** `JournalEntryReferenceValidator.validate` and `validate_against_jv` (:590 to 660). */
async function checkReferences(
  context: JournalContext,
  header: JournalHeader,
  rows: Row[],
  accounts: ReadonlyMap<string, AccountFacts>,
  exempt: boolean,
): Promise<void> {
  const { tx } = context;
  const totals = new Map<string, number>();
  const kinds = new Map<string, string>();
  const accountOfReference = new Map<string, string>();
  for (const [index, row] of rows.entries()) {
    // `_normalize_reference_fields`.
    if (!text(row.referenceType)) row.referenceName = null;
    if (!text(row.referenceName)) row.referenceType = null;
    const type = text(row.referenceType);
    const name = text(row.referenceName);
    if (!type || !name) continue;
    // B17: the revaluation names itself on its journals, and an exchange gain or loss journal names the payment that made it: neither
    // is an invoice or an order, so there is nothing to match them against (ERPNext's validator only reads its five types).
    if (
      // A revaluation changes what a debt is worth, not what is owed: it pays nothing.
      isRevaluationOnly(header, row) ||
      type === 'exchangeRateRevaluation' ||
      (exempt && type !== 'salesInvoice' && type !== 'purchaseInvoice')
    )
      continue;
    if (type === 'journalEntry') {
      await checkAgainstEntry(context, header, row, index, accounts);
      continue;
    }
    if (!PARTY_REFERENCES.has(type)) continue;
    if (
      (type === 'salesOrder' && numberOf(row.debit) > 0) ||
      (type === 'purchaseOrder' && numberOf(row.credit) > 0)
    )
      fail(
        'ACCOUNTING_JE_ORDER_DIRECTION',
        type === 'salesOrder'
          ? 'A debit entry cannot be linked with a sales order.'
          : 'A credit entry cannot be linked with a purchase order.',
        index,
        'referenceType',
      );
    if (
      header.voucherType !== 'deferredRevenue' &&
      header.voucherType !== 'deferredExpense'
    )
      totals.set(
        name,
        (totals.get(name) ?? 0) +
          numberOf(
            type === 'salesOrder' || type === 'salesInvoice'
              ? row.creditInAccountCurrency
              : row.debitInAccountCurrency,
          ),
      );
    kinds.set(name, type);
    accountOfReference.set(name, text(row.account) ?? '');
    const resolver = context.references.get(type);
    if (!resolver)
      fail(
        'ACCOUNTING_JE_REFERENCE_UNAVAILABLE',
        `${type} cannot be referred to yet: its documents are not registered.`,
        index,
        'referenceType',
      );
    const voucher = await resolver!.read(tx, name);
    if (!voucher)
      fail(
        'ACCOUNTING_JE_REFERENCE_INVALID',
        `Invalid reference ${name}.`,
        index,
        'referenceName',
      );
    const known = voucher!;
    if (known.kind === 'invoice' && INVOICES.has(type)) {
      // `_resolve_invoice_party_account`: a row of a deferred journal that names the invoice row is checked against the account the
      // row books to (the holding account on one side, the income or expense account on the other), with no party (B19).
      let expectedParty = known.party ?? '';
      let expectedAccount: string | null = known.partyAccount;
      const detailNo = text(row.referenceDetailNo);
      if (
        (header.voucherType === 'deferredRevenue' ||
          header.voucherType === 'deferredExpense') &&
        detailNo
      ) {
        expectedParty = '';
        expectedAccount = await deferredBookingAccount(
          tx,
          type,
          detailNo,
          numberOf(row.debit) > 0 ? 'debit' : 'credit',
        );
      }
      if (
        !exempt &&
        (expectedParty !== (text(row.party) ?? '') ||
          expectedAccount !== text(row.account))
      )
        fail(
          'ACCOUNTING_JE_REFERENCE_PARTY_ACCOUNT',
          `Party / Account does not match with the ${type} ${known.number ?? name}.`,
          index,
          'party',
        );
    } else if (known.kind === 'order' && ORDERS.has(type)) {
      if ((known.party ?? '') !== (text(row.party) ?? ''))
        fail(
          'ACCOUNTING_JE_REFERENCE_PARTY_ACCOUNT',
          `The party ${text(row.party) ?? ''} does not match the ${type} ${known.number ?? name}.`,
          index,
          'party',
        );
    } else {
      fail(
        'ACCOUNTING_JE_REFERENCE_INVALID',
        `Invalid reference ${name}.`,
        index,
        'referenceName',
      );
    }
  }
  // `_validate_orders` and `_validate_invoices`: the totals of the references, read once for each.
  for (const [name, total] of totals) {
    const type = kinds.get(name)!;
    const voucher = (await context.references.get(type)!.read(tx, name))!;
    if (voucher.kind === 'order')
      checkOrder(context, voucher, type, name, total);
    else if (
      header.voucherType !== 'debitNote' &&
      header.voucherType !== 'creditNote'
    )
      checkInvoice(context, voucher, type, name, total);
  }
}

function checkOrder(
  context: JournalContext,
  order: ReferencedOrder,
  type: string,
  name: string,
  total: number,
): void {
  const label = order.number ?? name;
  if (!order.approved)
    fail(
      'ACCOUNTING_JE_REFERENCE_NOT_APPROVED',
      `${type} ${label} is not approved.`,
      null,
      'referenceName',
    );
  if (order.fullyBilled)
    fail(
      'ACCOUNTING_JE_ORDER_STATE',
      `${type} ${label} is fully billed.`,
      null,
      'referenceName',
    );
  if (order.closed)
    fail(
      'ACCOUNTING_JE_ORDER_STATE',
      `${type} ${label} is closed.`,
      null,
      'referenceName',
    );
  if (order.total < order.advancePaid + total)
    fail(
      'ACCOUNTING_JE_ORDER_ADVANCE_TOTAL',
      `The advance paid against ${type} ${label} cannot be greater than its grand total ${order.total}.`,
      null,
      'referenceName',
    );
  void context;
}

function checkInvoice(
  context: JournalContext,
  invoice: ReferencedInvoice,
  type: string,
  name: string,
  total: number,
): void {
  const label = invoice.number ?? name;
  if (!invoice.approved)
    fail(
      'ACCOUNTING_JE_REFERENCE_NOT_APPROVED',
      `${type} ${label} is not approved.`,
      null,
      'referenceName',
    );
  const precision = precisionOf(context.currency);
  if (
    total &&
    roundTo(invoice.outstanding, precision) < roundTo(total, precision)
  )
    fail(
      'ACCOUNTING_JE_REFERENCE_OUTSTANDING',
      `Payment against ${type} ${label} cannot be greater than its outstanding amount ${invoice.outstanding}.`,
      null,
      'referenceName',
    );
  if (
    type === 'purchaseInvoice' &&
    invoice.blockedUntil &&
    context.today < invoice.blockedUntil
  )
    fail(
      'ACCOUNTING_JE_REFERENCE_BLOCKED',
      `${type} ${label} is blocked and on hold until ${invoice.blockedUntil}.`,
      null,
      'referenceName',
    );
}

/** `_validate_jv_reference` (:604 to 660): a line that pays off a line of another journal entry. */
async function checkAgainstEntry(
  context: JournalContext,
  header: JournalHeader,
  row: Row,
  index: number,
  accounts: ReadonlyMap<string, AccountFacts>,
): Promise<void> {
  const system = false;
  const name = String(row.referenceName);
  // The direction: an asset account only when credited, a liability only when debited.
  const rootType = accounts.get(text(row.account) ?? '')?.rootType;
  if (!system && rootType === 'asset' && numberOf(row.debit) > 0)
    fail(
      'ACCOUNTING_JE_REFERENCE_DIRECTION',
      'For this account you can select a reference document only if it gets credited.',
      index,
      'referenceType',
    );
  if (!system && rootType === 'liability' && numberOf(row.credit) > 0)
    fail(
      'ACCOUNTING_JE_REFERENCE_DIRECTION',
      'For this account you can select a reference document only if it gets debited.',
      index,
      'referenceType',
    );
  if (context.id && name === context.id)
    fail(
      'ACCOUNTING_JE_REFERENCE_SELF',
      "You cannot enter the current voucher in 'Against Journal Entry'.",
      index,
      'referenceName',
    );
  // The approved lines of that entry on the same account that are not themselves linked to an invoice or an entry.
  const against = await context.tx.query
    .selectFrom('journalEntryAccounts')
    .innerJoin(
      'journalEntries',
      'journalEntries.id',
      'journalEntryAccounts.documentId',
    )
    .select([
      'journalEntryAccounts.debit',
      'journalEntryAccounts.credit',
      'journalEntryAccounts.referenceType',
    ])
    .where('journalEntries.id', '=', name)
    .where('journalEntries.status', '=', 'approved')
    .where('journalEntryAccounts.account', '=', text(row.account) ?? '')
    .execute<Row>();
  const open = against.filter((entry) =>
    REFERENCE_TYPES_OF_OPEN_ROWS.has(text(entry.referenceType) ?? ''),
  );
  if (!open.length) {
    if (header.voucherType !== 'exchangeGainOrLoss')
      fail(
        'ACCOUNTING_JE_REFERENCE_ACCOUNT_MISSING',
        'The referenced journal entry does not have this account, or it is already matched against another voucher.',
        index,
        'referenceName',
      );
    return;
  }
  const side = numberOf(row.credit) > 0 ? 'debit' : 'credit';
  if (!open.some((entry) => numberOf(entry[side]) > 0))
    fail(
      'ACCOUNTING_JE_REFERENCE_NO_UNMATCHED',
      `The referenced journal entry does not have any unmatched ${side} entry.`,
      index,
      'referenceName',
    );
}

/** `create_remarks` (:787): the bank document, then a sentence for each line that names an invoice or order. */
async function remarkOf(
  context: JournalContext,
  header: JournalHeader,
  rows: readonly Row[],
): Promise<string | null> {
  const lines: string[] = [];
  if (header.chequeNo && header.chequeDate)
    lines.push(
      `Chứng từ ngân hàng số ${header.chequeNo} ngày ${header.chequeDate}`,
    );
  for (const row of rows) {
    const type = text(row.referenceType);
    const name = text(row.referenceName);
    if (!type || !name || !PARTY_REFERENCES.has(type)) continue;
    const credit = numberOf(row.credit);
    const debit = numberOf(row.debit);
    const voucher = await context.references.get(type)?.read(context.tx, name);
    const label = voucher?.number ?? name;
    if (type === 'salesInvoice' && credit)
      lines.push(`${credit} theo hoá đơn bán ${label}`);
    else if (type === 'salesOrder' && credit)
      lines.push(`${credit} theo đơn bán ${label}`);
    else if (type === 'purchaseOrder' && debit)
      lines.push(`${debit} theo đơn mua ${label}`);
    else if (type === 'purchaseInvoice' && debit) {
      const bill = header.billNo;
      if (
        bill &&
        !['na', 'not applicable', 'none'].includes(bill.toLowerCase().trim())
      )
        lines.push(
          `${debit} theo hoá đơn nhà cung cấp ${bill}${header.billDate ? ` ngày ${header.billDate}` : ''}`,
        );
    }
  }
  return lines.length ? lines.join('\n') : null;
}

/**
 * `set_print_format_fields` (:843): the customer or supplier of the entry and the amount on its bank or cash side (else on the
 * party's side), which the list and the print show.
 */
function printFields(
  rows: readonly Row[],
  accounts: ReadonlyMap<string, AccountFacts>,
  customers: ReadonlyMap<string, PartyFacts>,
  suppliers: ReadonlyMap<string, PartyFacts>,
  currency: string,
): { amount: number; payTo: string | null } {
  let bank = 0;
  let partyAmount = 0;
  let party: { type: string; id: string } | null = null;
  for (const row of rows) {
    const amount =
      numberOf(row.debitInAccountCurrency) ||
      numberOf(row.creditInAccountCurrency);
    const type = text(row.partyType);
    const id = text(row.party);
    const kind = accounts.get(text(row.account) ?? '')?.accountType;
    if ((type === 'customer' || type === 'supplier') && id) {
      party ??= { type, id };
      if (party.id === id) partyAmount += amount;
    } else if (kind === 'bank' || kind === 'cash') {
      bank += amount;
    }
  }
  if (!party) return { amount: 0, payTo: null };
  const named = (party.type === 'customer' ? customers : suppliers).get(
    party.id,
  );
  void currency;
  return { amount: bank || partyAmount, payTo: named?.name ?? party.id };
}
