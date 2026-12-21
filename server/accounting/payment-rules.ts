import type { DatabaseConnection } from '@nocobase/db';

import { DocumentError } from '../documents/values.js';
import { lockEntries } from '../process/progress.js';
import { bookedRateOfReturn } from './advance-rate.js';
import {
  bankCurrency,
  bookShare,
  debtFigures,
  orderMoney,
  type DebtFigures,
} from './debt-currency.js';
import type { CompanyView } from './company.js';
import { AccountingError, type AccountingErrorReason } from './errors.js';
import {
  readParty,
  readPartyAccount,
  readPartyAdvanceAccount,
  readPartyGroup,
  readTaxTemplate,
  storedInvoice,
} from './invoice-store.js';
import {
  PURCHASE_INVOICE,
  SALES_INVOICE,
  specOfType,
  type InvoiceSpec,
} from './invoice-types.js';
import { JOURNAL_LINES_COLLECTION } from './journal-types.js';
import type { JournalReferences } from './journal-references.js';
import { moneyInWords } from './money-words.js';
import { outstandingSums } from './ledger-sql.js';
import {
  calculatePayment,
  PaymentCalcError,
  type CalcDeduction,
  type CalcTax,
  type PaymentCalcOutput,
} from './payment-calc.js';
import { CHARGE_DEBT_VOUCHERS, chargeDebts, debtKey } from './charge-debts.js';
import {
  isChargeDebtType,
  isInvoiceType,
  isOrderType,
  PAYMENT_KINDS,
  PAYMENT_PARTY_TYPES,
  REFERENCE_TYPES_OF_PARTY,
  type PaymentKind,
  type PaymentPartyType,
  type Row,
} from './payment-types.js';
import { getExchangeRate, missingRate } from './fx.js';
import { numberOf, precisionOf, roundTo, roundWith } from './posting-math.js';
import {
  dateText,
  flag,
  readAccount,
  text,
  type AccountRow,
} from './records.js';
import type { SettingsView } from './settings.js';

/**
 * The checks and the derived fields of a payment entry on every save, and again at the moment of approval (ERPNext runs
 * `validate` on submit): `payment_entry.py` `validate` in its order, docs/design/accounting-fields/so-va-thanh-toan.md 3.1 to 3.4,
 * "Luật kiểm và tính tự động". Every read goes through the `tx` it is given (`.agents/rules/documents.md`). At approval the invoices
 * a payment names are locked in key order first, so two payments of one invoice meet one after the other and the second reads the
 * outstanding amount the first left.
 */

export interface PaymentContext {
  readonly tx: DatabaseConnection;
  readonly company: CompanyView;
  readonly settings: SettingsView;
  /** `YYYY-MM-DD` in the company's calendar. */
  readonly today: string;
  /** The payment being saved; null for a new one. */
  readonly id: string | null;
  /** `save`: the person's write; `post`: the check again at approval, which locks what it reads. */
  readonly mode: 'save' | 'post';
  readonly references: () => JournalReferences;
  /** Kế toán is off: only money to or from a supplier, and the day's fiscal year opens by itself. */
  readonly booksOff?: boolean;
  readonly openYear?: (tx: DatabaseConnection, day: string) => Promise<void>;
}

export interface PaymentLines {
  references: Row[];
  deductions: Row[];
  taxes: Row[];
}

export interface PaymentCheckInput {
  /** The header as it will be: stored values with what the write sent on top. */
  readonly header: Row;
  readonly lines: PaymentLines;
}

export interface PaymentCheckOutcome {
  /** The header columns the server derives, to merge into the write's values. */
  readonly values: Row;
  readonly lines: PaymentLines;
  readonly calculation: PaymentCalcOutput;
}

function refuse(
  name: string,
  message: string,
  field?: string,
  metadata?: Readonly<Record<string, unknown>>,
): never {
  throw new AccountingError(
    `ACCOUNTING_PE_${name}` as AccountingErrorReason,
    message,
    field,
    metadata,
  );
}

const cell = (line: string, index: number, field: string): string =>
  `lines.${line}.${index}.${field}`;

const SPEC_OF_PARTY: Readonly<Record<PaymentPartyType, InvoiceSpec>> = {
  customer: SALES_INVOICE,
  supplier: PURCHASE_INVOICE,
};

/** The side of the payment the party's receivable or payable account stands on. */
export const partySide = (kind: PaymentKind): 'paidFrom' | 'paidTo' | null =>
  kind === 'receive' ? 'paidFrom' : kind === 'pay' ? 'paidTo' : null;
export const bankSide = (kind: PaymentKind): 'paidFrom' | 'paidTo' =>
  kind === 'receive' ? 'paidTo' : 'paidFrom';

/** An invoice or an order the payment is allocated against, as the rules read it. */
interface ReferenceFacts {
  readonly total: number;
  readonly outstanding: number;
  readonly dueDate: string | null;
  readonly billNo: string | null;
  readonly account: string | null;
  readonly termBased: boolean;
  readonly terms: readonly Row[];
  readonly invoiceTaxAccounts: readonly string[];
  readonly invoiceTotal: number;
  /** B17: the rate of the voucher's currency to the company's (`conversion_rate`, the row's `exchange_rate` of a journal entry) and its currency. */
  readonly exchangeRate: number;
  readonly currency: string | null;
}

/** Reads, checks and fills the reference rows; returns the rows that carry an allocation, in order. */
async function checkReferences(
  ctx: PaymentContext,
  header: Row,
  kind: PaymentKind,
  partyType: PaymentPartyType,
  party: string,
  partyAccount: string,
  rows: readonly Row[],
  deductionRows: readonly Row[],
  /** Filled for each row of a debt in a foreign currency: the value in the books that the row takes. */
  booked: Map<Row, number>,
  money: {
    /** The currency of the debt paid and the rate the payment takes it at (`source_exchange_rate` of a receipt, `target_exchange_rate` of a payment). */
    readonly currency: string;
    readonly rate: number;
    readonly base: (value: number) => number;
  },
): Promise<Row[]> {
  const { tx } = ctx;
  const allowed = REFERENCE_TYPES_OF_PARTY[partyType];
  const kept = rows
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => numberOf(row.allocatedAmount) !== 0);
  // The lock first, in key order, so the figures read next are the ones another payment left (accounting.md 3.5, step 10).
  if (ctx.mode === 'post') {
    const keys = new Set<string>();
    for (const { row } of kept) {
      const type = text(row.referenceDoctype);
      const name = text(row.referenceName);
      if (type && name && (isInvoiceType(type) || isChargeDebtType(type)))
        keys.add(debtKey(type, name));
    }
    if (keys.size) await lockEntries(tx, [...keys].sort());
  }
  const facts = new Map<string, ReferenceFacts>();
  const seen = new Set<string>();
  const allocatedBy = new Map<string, number>();
  const allocatedByTerm = new Map<string, number>();
  const out: Row[] = [];
  const remainingDiscount = new Map<string, number>();
  const remainingDeductions = new Map<number, number>();
  const figuresBy = new Map<string, DebtFigures>();
  deductionRows.forEach((row, index) => {
    if (flag(row.isExchangeGainLoss)) return;
    remainingDeductions.set(
      index,
      Math.max(0, numberOf(row.amount) * (kind === 'pay' ? -1 : 1)),
    );
  });
  for (const { row, index } of kept) {
    const at = (name: string) => cell('references', index, name);
    const type = text(row.referenceDoctype);
    const name = text(row.referenceName);
    if (!type || !name)
      refuse(
        'REFERENCE_REQUIRED',
        'A reference needs its type and its number.',
        at(type ? 'referenceName' : 'referenceDoctype'),
      );
    if (!(allowed as readonly string[]).includes(type))
      refuse(
        'REFERENCE_TYPE_INVALID',
        `A ${partyType} can be paid against ${allowed.join(', ')} only.`,
        at('referenceDoctype'),
      );
    const t = type;
    const n = name;
    const term = text(row.paymentTerm);
    const key = `${t}:${n}`;
    const unique = `${key}:${term ?? ''}`;
    if (seen.has(unique))
      refuse(
        'REFERENCE_DUPLICATE',
        `${n} is listed twice for the same payment term.`,
        at('referenceName'),
      );
    seen.add(unique);
    let fact = facts.get(key);
    if (!fact) {
      fact = await readReference(
        ctx,
        t,
        n,
        partyType,
        party,
        partyAccount,
        kind,
        at,
        money.currency,
      );
      facts.set(key, fact);
    }
    const allocated = numberOf(row.allocatedAmount);
    const sum = (allocatedBy.get(key) ?? 0) + allocated;
    allocatedBy.set(key, sum);
    const base: Row = {
      ...row,
      referenceDoctype: t,
      referenceName: n,
      billNo: fact.billNo,
      dueDate: fact.dueDate,
      account: partyAccount,
      accountType: partyType === 'customer' ? 'receivable' : 'payable',
      paymentType: kind,
      // `calculate_base_allocated_amount_for_reference`: what the payment pays in the company's currency, less what the voucher
      // booked for the same amount; an order carries none (it has no rate of its own to differ from).
      exchangeRate: isOrderType(t) ? money.rate : fact.exchangeRate,
      exchangeGainLoss: isOrderType(t)
        ? 0
        : money.base(allocated * money.rate) -
          money.base(allocated * fact.exchangeRate),
      reconcileEffectOn: header.postingDate,
      paymentTermDiscount: 0,
    };
    if (fact.currency && fact.currency !== money.currency)
      refuse(
        'REFERENCE_CURRENCY',
        `${n} is in ${fact.currency}; this payment pays a debt in ${money.currency}.`,
        at('referenceName'),
        { currency: fact.currency },
      );
    // TT99 1.2.2.a, TT133 1.3: a debt leaves the books at the value it is carried at, revaluations included; the last
    // part takes all that is left, so both currencies come to nil.
    if (!isOrderType(t) && money.currency !== ctx.company.defaultCurrency) {
      let figures = figuresBy.get(key);
      if (!figures) {
        figures = await debtFigures(tx, {
          type: t,
          id: n,
          account: partyAccount,
          party,
          currency: money.currency,
        });
        figuresBy.set(key, figures);
      }
      const base_ = ctx.company.defaultCurrency;
      const upTo = bookShare(figures, sum, base_);
      if (upTo !== null && allocated) {
        const before =
          sum === allocated
            ? 0
            : (bookShare(figures, sum - allocated, base_) ?? 0);
        const share = roundTo(upTo - before, precisionOf(base_));
        booked.set(base, share);
        base.exchangeRate = roundTo(share / allocated, 9);
        base.exchangeGainLoss = money.base(allocated * money.rate) - share;
      }
    }
    if (isOrderType(t)) {
      // An order takes a prepayment: nothing is owed on it yet. `advance_voucher_*` makes the line a row of the advance ledger.
      base.totalAmount = fact.total;
      base.outstandingAmount = fact.outstanding;
      base.advanceVoucherType = t;
      base.advanceVoucherNo = n;
      if (sum > fact.outstanding)
        refuse(
          'ALLOCATED_ORDER_TOTAL',
          `The advances of ${n} cannot be more than its total (${fact.outstanding} left).`,
          at('allocatedAmount'),
          { outstanding: fact.outstanding },
        );
      out.push(base);
      continue;
    }
    let outstanding = fact.outstanding;
    base.totalAmount = fact.total;
    base.advanceVoucherType = null;
    base.advanceVoucherNo = null;
    if (fact.termBased && !term)
      refuse(
        'PAYMENT_TERM_REQUIRED',
        `${n} is paid by payment terms: pick the payment term of the row.`,
        at('paymentTerm'),
      );
    if (term) {
      const found = fact.terms.find((item) => text(item.paymentTerm) === term);
      if (!found)
        refuse(
          'PAYMENT_TERM_UNKNOWN',
          `${n} has no payment term ${term}.`,
          at('paymentTerm'),
        );
      const termOutstanding = numberOf(found.outstanding);
      base.totalAmount = numberOf(found.paymentAmount);
      base.paymentTermOutstanding = termOutstanding;
      base.dueDate = dateText(found.dueDate) ?? fact.dueDate;
      outstanding = fact.outstanding;
      const termKey = `${unique}`;
      const termSum = (allocatedByTerm.get(termKey) ?? 0) + allocated;
      allocatedByTerm.set(termKey, termSum);
      if (fact.termBased && allocated > 0 && termSum > termOutstanding)
        refuse(
          'ALLOCATED_EXCEEDS_TERM',
          `Allocated ${termSum} is more than the ${termOutstanding} left of the payment term ${term}.`,
          at('allocatedAmount'),
          { outstanding: termOutstanding },
        );
      // The early payment discount of the term (`set_payment_term_discounts`).
      const reference = text(header.chequeDate) ?? text(header.postingDate);
      const termDate = dateText(found.discountDate);
      const discountKey = `${key}:${term}`;
      if (!remainingDiscount.has(discountKey)) {
        const discount = numberOf(found.discount);
        remainingDiscount.set(
          discountKey,
          discount &&
            !numberOf(found.discountedAmount) &&
            termDate &&
            reference &&
            dateText(reference) &&
            (dateText(reference) as string) <= termDate
            ? text(found.discountType) === 'amount'
              ? discount
              : (fact.invoiceTotal * discount) / 100
            : 0,
        );
      }
      const left = remainingDiscount.get(discountKey) ?? 0;
      if (left) {
        const accounts = new Set<string | null>([
          ctx.company.defaultDiscountAccount,
          ctx.company.roundOffAccount,
          ...fact.invoiceTaxAccounts,
        ]);
        let discounted = 0;
        const wanted = Math.min(left, allocated);
        deductionRows.forEach((deduction, at2) => {
          const room = remainingDeductions.get(at2) ?? 0;
          if (!room || !accounts.has(text(deduction.account))) return;
          const amount = Math.min(room, Math.max(0, wanted - discounted));
          discounted += amount;
          remainingDeductions.set(at2, room - amount);
        });
        base.paymentTermDiscount = discounted;
        remainingDiscount.set(discountKey, left - discounted);
      }
    }
    base.outstandingAmount = outstanding;
    // `validate_allocated_amount_with_latest_data`: no more than what is owed, in either direction.
    if (
      (allocated > 0 && sum > outstanding) ||
      (allocated < 0 && sum < outstanding)
    )
      refuse(
        'ALLOCATED_EXCEEDS_OUTSTANDING',
        `Allocated ${sum} is more than the ${outstanding} outstanding on ${n}.`,
        at('allocatedAmount'),
        { outstanding },
      );
    out.push(base);
  }
  return out;
}

/** One invoice, journal entry or order the payment names. */
async function readReference(
  ctx: PaymentContext,
  type: string,
  id: string,
  partyType: PaymentPartyType,
  party: string,
  partyAccount: string,
  kind: PaymentKind,
  at: (name: string) => string,
  currency: string,
): Promise<ReferenceFacts> {
  const { tx } = ctx;
  const empty = {
    terms: [] as Row[],
    termBased: false,
    invoiceTaxAccounts: [] as string[],
    invoiceTotal: 0,
    exchangeRate: 1,
    currency: null as string | null,
  };
  const spec = specOfType(type);
  if (spec) {
    const invoice = await storedInvoice(tx, spec, id);
    if (!invoice)
      refuse(
        'REFERENCE_NOT_FOUND',
        `${id} does not exist.`,
        at('referenceName'),
      );
    const record = invoice;
    if (text(record[spec.party]) !== party)
      refuse(
        'REFERENCE_PARTY_MISMATCH',
        `${id} belongs to another ${partyType}.`,
        at('referenceName'),
      );
    if (text(record[spec.accountField]) !== partyAccount)
      refuse(
        'REFERENCE_PARTY_ACCOUNT',
        `${id} is on account ${String(record[spec.accountField])}, not ${partyAccount}.`,
        at('referenceName'),
      );
    if (spec.kind === 'purchase' && flag(record.onHold)) {
      const release = dateText(record.releaseDate);
      if (!release || ctx.today < release)
        refuse('REFERENCE_ON_HOLD', `${id} is on hold.`, at('referenceName'));
    }
    if (record.status !== 'approved')
      refuse(
        'REFERENCE_NOT_APPROVED',
        `${id} must be approved.`,
        at('referenceName'),
      );
    const terms = await tx.query
      .selectFrom(spec.lineTables.paymentSchedule)
      .selectAll()
      .where('documentId', '=', id)
      .orderBy('sort')
      .execute<Row>();
    const template = text(record.paymentTermsTemplate);
    const head = template
      ? await tx.query
          .selectFrom('paymentTermsTemplates')
          .select(['allocatePaymentBasedOnPaymentTerms'])
          .where('id', '=', template)
          .executeTakeFirst<Row>()
      : undefined;
    const taxes = await tx.query
      .selectFrom(spec.lineTables.taxes)
      .select(['accountHead'])
      .where('documentId', '=', id)
      .execute<Row>();
    const owedIn =
      text(record.partyAccountCurrency) ??
      text(record.currency) ??
      ctx.company.defaultCurrency;
    const inCompany = owedIn === ctx.company.defaultCurrency;
    const total =
      inCompany && text(record.currency) !== owedIn
        ? numberOf(record.baseRoundedTotal) || numberOf(record.baseGrandTotal)
        : numberOf(record.roundedTotal) || numberOf(record.grandTotal);
    return {
      exchangeRate: inCompany
        ? 1
        : ((flag(record.isReturn)
            ? await bookedRateOfReturn(tx, spec, record)
            : null) ??
          (numberOf(record.conversionRate) || 1)),
      currency: owedIn,
      total,
      outstanding: numberOf(record.outstandingAmount),
      dueDate: dateText(record.dueDate),
      billNo: text(record.billNo),
      account: text(record[spec.accountField]),
      termBased:
        flag(head?.allocatePaymentBasedOnPaymentTerms) && terms.length > 0,
      terms,
      invoiceTaxAccounts: taxes
        .map((row) => text(row.accountHead))
        .filter((value): value is string => value !== null),
      invoiceTotal: total,
    };
  }
  if (type === 'journalEntry') {
    const entry = await tx.query
      .selectFrom('journalEntries')
      .select(['id', 'status', 'dueDate'])
      .where('id', '=', id)
      .executeTakeFirst<Row>();
    if (!entry)
      refuse(
        'REFERENCE_NOT_FOUND',
        `${id} does not exist.`,
        at('referenceName'),
      );
    if (entry.status !== 'approved')
      refuse(
        'REFERENCE_NOT_APPROVED',
        `${id} must be approved.`,
        at('referenceName'),
      );
    // `validate_journal_entry`: the entry must have a line on the party's account for this party that no voucher took yet.
    const lines = await tx.query
      .selectFrom(JOURNAL_LINES_COLLECTION)
      .select([
        'debit',
        'credit',
        'referenceType',
        'exchangeRate',
        'accountCurrency',
      ])
      .where('documentId', '=', id)
      .where('account', '=', partyAccount)
      .where('party', '=', party)
      .execute<Row>();
    const usable = lines.filter(
      (line) =>
        !text(line.referenceType) ||
        text(line.referenceType) === 'salesOrder' ||
        text(line.referenceType) === 'purchaseOrder',
    );
    if (!usable.length)
      refuse(
        'REFERENCE_PARTY_ACCOUNT',
        `${id} has no line on account ${partyAccount} for this party, or it is already matched to another voucher.`,
        at('referenceName'),
      );
    // The lines in the currency paid; with none, the first says which currency the entry is in and the check refuses.
    const same = usable.filter(
      (line) =>
        (text(line.accountCurrency) ?? ctx.company.defaultCurrency) ===
        currency,
    );
    const matched = same.length ? same : usable;
    const side = kind === 'receive' ? 'debit' : 'credit';
    if (!usable.some((line) => numberOf(line[side]) > 0))
      refuse(
        'REFERENCE_PARTY_ACCOUNT',
        `${id} has no unmatched ${side} entry.`,
        at('referenceName'),
      );
    const sums = await outstandingSums(tx, [{ type, id }]);
    const outstanding = sums.get(`${type}:${id}`)?.get(partyAccount) ?? 0;
    return {
      ...empty,
      // The line's own rate; the journal entry has no currency of its own, the account's is the line's.
      exchangeRate: numberOf(matched[0]?.exchangeRate) || 1,
      currency: text(matched[0]?.accountCurrency),
      total: matched.reduce((sum, line) => sum + numberOf(line[side]), 0),
      outstanding,
      dueDate: dateText(entry.dueDate),
      billNo: null,
      account: partyAccount,
    };
  }
  if (isChargeDebtType(type)) {
    const head = await tx.query
      .selectFrom(CHARGE_DEBT_VOUCHERS[type].collection)
      .select(['status'])
      .where('id', '=', id)
      .executeTakeFirst<Row>();
    if (!head)
      refuse(
        'REFERENCE_NOT_FOUND',
        `${id} does not exist.`,
        at('referenceName'),
      );
    if (head.status !== 'approved')
      refuse(
        'REFERENCE_NOT_APPROVED',
        `${id} must be approved.`,
        at('referenceName'),
      );
    const [debt] = await chargeDebts(tx, {
      supplier: partyType === 'supplier' ? party : '',
      vouchers: [{ type, id }],
      all: true,
    });
    if (!debt)
      refuse(
        'REFERENCE_PARTY_MISMATCH',
        `${id} owes this ${partyType} nothing.`,
        at('referenceName'),
      );
    if (debt.account !== partyAccount)
      refuse(
        'REFERENCE_PARTY_ACCOUNT',
        `${id} is on account ${debt.account}, not ${partyAccount}.`,
        at('referenceName'),
      );
    return {
      ...empty,
      currency: debt.currency ?? ctx.company.defaultCurrency,
      total: debt.total,
      outstanding: debt.outstanding,
      dueDate: debt.dueDate,
      billNo: null,
      account: debt.account,
    };
  }
  // An order: B6's orders register themselves with the journal references (`journalReferencesToken`); until then, none is known.
  const resolver = ctx.references().get(type);
  if (!resolver)
    refuse(
      'REFERENCE_UNAVAILABLE',
      `Payments against ${type} are not available yet.`,
      at('referenceDoctype'),
    );
  const order = await resolver.read(tx, id);
  if (!order || order.kind !== 'order')
    refuse('REFERENCE_NOT_FOUND', `${id} does not exist.`, at('referenceName'));
  const found = order;
  if (!found.approved)
    refuse(
      'REFERENCE_NOT_APPROVED',
      `${id} must be approved.`,
      at('referenceName'),
    );
  if (found.party !== party)
    refuse(
      'REFERENCE_PARTY_MISMATCH',
      `${id} belongs to another ${partyType}.`,
      at('referenceName'),
    );
  if (found.fullyBilled || found.closed)
    refuse(
      'REFERENCE_ORDER_STATE',
      `${id} is closed or fully billed.`,
      at('referenceName'),
    );
  const ordered = await orderMoney(tx, type, id, ctx.company.defaultCurrency);
  const total = ordered?.total ?? found.total;
  return {
    ...empty,
    currency: ordered?.currency ?? null,
    total,
    outstanding: total - found.advancePaid,
    dueDate: null,
    billNo: null,
    account: partyAccount,
  };
}

/** A ledger account the payment may use: not a group, in use (B17: in any currency). */
async function ledgerAccount(
  ctx: PaymentContext,
  id: string | null,
  field: string,
  reason:
    'ACCOUNT_REQUIRED' | 'DEDUCTION_ACCOUNT_REQUIRED' | 'TAX_ACCOUNT_REQUIRED',
  invalid:
    'ACCOUNT_INVALID' | 'DEDUCTION_ACCOUNT_INVALID' | 'TAX_ACCOUNT_INVALID',
): Promise<AccountRow> {
  if (!id) refuse(reason, 'The account is required.', field);
  const account = await readAccount(ctx.tx, id);
  if (!account || account.isGroup || !account.active)
    refuse(
      invalid,
      'The account must be a ledger account that is in use.',
      field,
    );
  const row = account;
  return row;
}

const typedNumber = (value: unknown): number | null =>
  value === null || value === undefined || value === ''
    ? null
    : numberOf(value);

/**
 * `set_liability_account` (payment_entry.py:300): when the company books advances in a separate party account, a payment whose
 * references are only orders (or none) goes to the party's advance account (the party's row, its group's, the company's default
 * received/paid account) instead of its receivable or payable account. Null: the payment is a normal one. A payment against a
 * customer on a payable account (or a supplier on a receivable one) is a normal one as well; ERPNext leaves its flag on there, which
 * books nothing differently, so erp2 turns it off.
 */
async function liabilityAccount(
  ctx: PaymentContext,
  input: {
    readonly spec: InvoiceSpec;
    readonly partyId: string;
    readonly groupId: string | null;
    readonly partyType: PaymentPartyType;
    readonly partyAccount: string | null;
    readonly references: readonly Row[];
  },
): Promise<string | null> {
  const { tx, company } = ctx;
  if (!company.bookAdvancePaymentsInSeparatePartyAccount) return null;
  const account = input.partyAccount
    ? await readAccount(tx, input.partyAccount)
    : undefined;
  if (
    (account?.accountType === 'payable' && input.partyType === 'customer') ||
    (account?.accountType === 'receivable' && input.partyType === 'supplier')
  )
    return null;
  const allowed = new Set(['salesOrder', 'purchaseOrder']);
  if (
    input.references.some((row) => !allowed.has(String(row.referenceDoctype)))
  )
    return null;
  const found =
    (await readPartyAdvanceAccount(
      tx,
      input.spec,
      input.partyId,
      input.groupId,
    )) ??
    (input.partyType === 'customer'
      ? company.defaultAdvanceReceivedAccount
      : company.defaultAdvancePaidAccount);
  if (!found)
    refuse(
      'ADVANCE_ACCOUNT_REQUIRED',
      input.partyType === 'customer'
        ? 'Please set the default advance received account in the company.'
        : 'Please set the default advance paid account in the company.',
      input.partyType === 'customer' ? 'paidFrom' : 'paidTo',
    );
  return found;
}

/** The currency the named voucher is owed in; the first that says so decides when the payment does not. */
async function referenceCurrency(
  ctx: PaymentContext,
  rows: readonly Row[],
  party: string,
  partyAccount: string,
): Promise<string | null> {
  const { tx, company } = ctx;
  for (const row of rows) {
    const type = text(row.referenceDoctype);
    const id = text(row.referenceName);
    if (!type || !id || !numberOf(row.allocatedAmount)) continue;
    const spec = specOfType(type);
    if (spec) {
      const invoice = await storedInvoice(tx, spec, id);
      const found =
        text(invoice?.partyAccountCurrency) ?? text(invoice?.currency);
      if (found) return found;
    } else if (type === 'journalEntry') {
      const line = await tx.query
        .selectFrom(JOURNAL_LINES_COLLECTION)
        .select(['accountCurrency'])
        .where('documentId', '=', id)
        .where('account', '=', partyAccount)
        .where('party', '=', party)
        .executeTakeFirst<Row>();
      if (line) return text(line.accountCurrency) ?? company.defaultCurrency;
    } else if (isChargeDebtType(type)) {
      // Charges are owed in the company's money only.
      return company.defaultCurrency;
    } else {
      const order = await orderMoney(tx, type, id, company.defaultCurrency);
      if (order) return order.currency;
    }
  }
  return null;
}

/** The ledger account a foreign currency deposit goes to when its bank account names none (TT133: 1122). */
async function foreignDepositAccount(
  ctx: PaymentContext,
): Promise<string | null> {
  if (ctx.company.framework === 'tt133') {
    const found = await ctx.tx.query
      .selectFrom('accounts')
      .select(['id', 'isGroup'])
      .where('accountNumber', '=', '1122')
      .executeTakeFirst<Row>();
    if (found && !flag(found.isGroup)) return text(found.id);
  }
  return ctx.company.defaultBankAccount;
}

async function isConversion(
  ctx: PaymentContext,
  from: string | null,
  to: string | null,
): Promise<boolean> {
  if (!from || !to) return false;
  const base = ctx.company.defaultCurrency;
  const a = await bankCurrency(ctx.tx, from, base);
  const b = await bankCurrency(ctx.tx, to, base);
  return !!a && !!b && a.currency !== b.currency;
}

export async function checkPayment(
  ctx: PaymentContext,
  input: PaymentCheckInput,
): Promise<PaymentCheckOutcome> {
  const { tx, company, settings } = ctx;
  const header = input.header;
  const values: Row = {};
  const set = (name: string, value: unknown) => {
    values[name] = value;
    header[name] = value;
  };
  const currency = company.defaultCurrency;
  const precision = precisionOf(currency);
  const roundBy = roundWith(settings.roundingMethod);
  const round = (value: number): number => roundBy(value, precision);
  const roundIn =
    (code: string) =>
    (value: number): number =>
      roundBy(value, precisionOf(code));

  // ---- The kind and the date -----------------------------------------------------------------------------------------------
  const kind = text(header.paymentType) as PaymentKind | null;
  if (!kind || !(PAYMENT_KINDS as readonly string[]).includes(kind))
    refuse(
      'PAYMENT_TYPE_INVALID',
      'The payment type must be receive, pay or internal transfer.',
      'paymentType',
    );
  const type = kind;
  const transfer = type === 'internalTransfer';
  const postingDate = dateText(header.postingDate) ?? ctx.today;
  if (!dateText(header.postingDate)) set('postingDate', postingDate);
  if (ctx.booksOff) {
    // Money between two of our bank accounts in different currencies is buying or selling foreign currency, kept too.
    const conversion =
      transfer &&
      (await isConversion(
        ctx,
        text(header.paidFromBankAccount),
        text(header.paidToBankAccount),
      ));
    // Money of a supplier (Mua hàng) or of a customer (Bán hàng); a party of a part that is off is refused by the link itself.
    const party = text(header.partyType);
    if (transfer ? !conversion : party !== 'supplier' && party !== 'customer')
      throw new DocumentError(
        'PURCHASING_PAYMENT_KIND',
        'Only money paid to or received from a supplier or a customer is recorded here.',
        transfer ? 'paymentType' : 'partyType',
      );
    await ctx.openYear?.(tx, postingDate);
  }
  const fiscalYear = await tx.query
    .selectFrom('fiscalYears')
    .select(['id'])
    .where('yearStartDate', '<=', postingDate)
    .where('yearEndDate', '>=', postingDate)
    .executeTakeFirst<Row>();
  if (!fiscalYear)
    refuse(
      'NO_FISCAL_YEAR',
      `No fiscal year contains ${postingDate}.`,
      'postingDate',
    );

  // Mua hàng says where the money comes from in one choice; the accounts follow from it.
  const source = text(header.paymentSource);
  if (source && type !== 'internalTransfer') {
    const cash = source === 'cash';
    set('bankAccount', cash ? null : source);
    set(bankSide(type), cash ? company.defaultCashAccount : null);
    const own = await tx.query
      .selectFrom('modeOfPayments')
      .select(['id'])
      .where('modeType', '=', cash ? 'cash' : 'bank')
      .where('active', '=', true)
      .orderBy('id')
      .executeTakeFirst<Row>();
    set('modeOfPayment', text(own?.id));
  }

  const mode = text(header.modeOfPayment);
  let modeRow: Row | undefined;
  if (mode) {
    modeRow = await tx.query
      .selectFrom('modeOfPayments')
      .select(['id', 'active', 'modeType'])
      .where('id', '=', mode)
      .executeTakeFirst<Row>();
    if (modeRow && !flag(modeRow.active))
      refuse(
        'MODE_OF_PAYMENT_DISABLED',
        'The mode of payment is not in use.',
        'modeOfPayment',
      );
  }

  // ---- The party ----------------------------------------------------------------------------------------------------------
  let partyType: PaymentPartyType | null = null;
  let party: string | null = null;
  let partyAccountId: string | null = null;
  let bookedInAdvanceAccount = flag(
    header.bookAdvancePaymentsInSeparatePartyAccount,
  );
  if (transfer) {
    for (const name of ['partyType', 'party', 'partyName', 'partyBankAccount'])
      set(name, null);
    for (const name of [
      'totalAllocatedAmount',
      'baseTotalAllocatedAmount',
      'unallocatedAmount',
    ])
      set(name, null);
  } else {
    const rawType = text(header.partyType);
    if (!rawType)
      refuse('PARTY_REQUIRED', 'The party type is required.', 'partyType');
    if (!(PAYMENT_PARTY_TYPES as readonly string[]).includes(rawType))
      refuse('PARTY_INVALID', `${rawType} is not a party type.`, 'partyType');
    partyType = rawType as PaymentPartyType;
    party = text(header.party);
    if (!party) refuse('PARTY_REQUIRED', 'The party is required.', 'party');
    const spec = SPEC_OF_PARTY[partyType];
    const found = await readParty(tx, spec, party);
    if (!found) refuse('PARTY_INVALID', `${party} does not exist.`, 'party');
    const row = found;
    if (!row.active)
      refuse('PARTY_DISABLED', `${row.name} is not in use.`, 'party');
    if (ctx.mode === 'save') {
      if (row.isFrozen)
        refuse('PARTY_BLOCKED', `${row.name} is frozen.`, 'party');
      if (
        partyType === 'supplier' &&
        row.onHold &&
        (row.holdType === 'all' || row.holdType === 'payments') &&
        (!row.releaseDate || ctx.today < row.releaseDate)
      )
        refuse('PARTY_BLOCKED', `${row.name} is on hold.`, 'party');
    }
    set('partyName', row.name);
    // The party's own account: its row, its group's, the company's default.
    const group = row.groupId
      ? await readPartyGroup(tx, spec, row.groupId)
      : undefined;
    const own =
      (await readPartyAccount(tx, spec, row.id)) ??
      group?.account ??
      (partyType === 'customer'
        ? company.defaultReceivableAccount
        : company.defaultPayableAccount) ??
      null;
    const side = partySide(type) as 'paidFrom' | 'paidTo';
    // A receipt takes the party account from `paidFrom`, a payment from `paidTo`; the other side is the bank or the cash.
    partyAccountId = text(header[side]) ?? own;
    set(side, partyAccountId);
    // `set_liability_account` (payment_entry.py:300): only a draft is changed, once the person's own save reaches here.
    if (ctx.mode === 'save') {
      const kindOfAccount = await liabilityAccount(ctx, {
        spec,
        partyId: row.id,
        groupId: row.groupId ?? null,
        partyType,
        partyAccount: partyAccountId,
        references: input.lines.references,
      });
      set('bookAdvancePaymentsInSeparatePartyAccount', kindOfAccount !== null);
      bookedInAdvanceAccount = kindOfAccount !== null;
      if (kindOfAccount) {
        set(side, kindOfAccount);
        partyAccountId = kindOfAccount;
      }
    }
  }

  // ---- The accounts -------------------------------------------------------------------------------------------------------
  // The bank account of each money side (docs/design/ngoai-te.md, decision 5): it gives the side its ledger account when the
  // payment names none, and its currency.
  const bankSides = transfer
    ? ([
        ['paidFrom', text(header.paidFromBankAccount)],
        ['paidTo', text(header.paidToBankAccount)],
      ] as const)
    : ([[bankSide(type), text(header.bankAccount)]] as const);
  const banks = new Map<
    'paidFrom' | 'paidTo',
    { id: string; currency: string; ledger: string | null }
  >();
  for (const [side, id] of bankSides) {
    const found = id ? await bankCurrency(tx, id, currency) : null;
    if (!id || !found) continue;
    banks.set(side, { id, ...found });
    if (!text(header[side])) {
      const ledger =
        found.ledger ??
        (found.currency !== currency
          ? await foreignDepositAccount(ctx)
          : // Kế toán off leaves a bank account without a ledger account: a transfer between two of ours takes the company's.
            transfer
            ? company.defaultBankAccount
            : null);
      if (ledger) set(side, ledger);
    }
  }
  if (!transfer) {
    const side = bankSide(type);
    if (!text(header[side])) {
      let fallback: string | null = null;
      if (mode) {
        const link = await tx.query
          .selectFrom('modeOfPaymentAccounts')
          .select(['defaultAccount'])
          .where('documentId', '=', mode)
          .orderBy('sort')
          .executeTakeFirst<Row>();
        fallback = text(link?.defaultAccount);
      }
      fallback ??=
        text(modeRow?.modeType) === 'cash'
          ? company.defaultCashAccount
          : company.defaultBankAccount;
      set(side, fallback);
    }
  }
  const from = await ledgerAccount(
    ctx,
    text(header.paidFrom),
    'paidFrom',
    'ACCOUNT_REQUIRED',
    'ACCOUNT_INVALID',
  );
  const to = await ledgerAccount(
    ctx,
    text(header.paidTo),
    'paidTo',
    'ACCOUNT_REQUIRED',
    'ACCOUNT_INVALID',
  );
  // B17 and decisions 1, 5: a side is in its account's currency; on an account kept in the company's currency the party side
  // is in the debt's and the bank side in its bank account's.
  const declared = (account: AccountRow): string | null =>
    account.accountCurrency && account.accountCurrency !== currency
      ? account.accountCurrency
      : null;
  const moneyCurrency = (
    account: AccountRow,
    side: 'paidFrom' | 'paidTo',
  ): string => {
    const bank = banks.get(side);
    const own = declared(account);
    if (!bank) return own ?? currency;
    if (
      (own && bank.currency !== own) ||
      (bank.currency !== currency &&
        (account.accountType !== 'bank' ||
          (bank.ledger && bank.ledger !== account.id)))
    )
      refuse(
        'BANK_CURRENCY',
        `The bank account is in ${bank.currency}; account ${account.name} does not take it.`,
        transfer ? `${side}BankAccount` : 'bankAccount',
        { currency: bank.currency },
      );
    return own ?? bank.currency;
  };
  let fromCurrency: string;
  let toCurrency: string;
  if (transfer) {
    fromCurrency = moneyCurrency(from, 'paidFrom');
    toCurrency = moneyCurrency(to, 'paidTo');
    set('partyCurrency', null);
  } else {
    const onParty = partySide(type) === 'paidFrom' ? from : to;
    const onBank = onParty === from ? to : from;
    const banked = moneyCurrency(onBank, bankSide(type));
    const owed =
      declared(onParty) ??
      text(header.partyCurrency) ??
      (await referenceCurrency(
        ctx,
        input.lines.references,
        party as string,
        onParty.id,
      )) ??
      banked;
    set('partyCurrency', owed);
    fromCurrency = onParty === from ? owed : banked;
    toCurrency = onParty === to ? owed : banked;
  }
  set('paidFromAccountCurrency', fromCurrency);
  set('paidToAccountCurrency', toCurrency);
  set('paidFromAccountType', from.accountType);
  set('paidToAccountType', to.accountType);
  // One ledger account may hold two bank accounts (dong and dollars): money between them is a transfer too.
  if (
    transfer &&
    from.id === to.id &&
    (!banks.get('paidFrom') ||
      !banks.get('paidTo') ||
      banks.get('paidFrom')?.id === banks.get('paidTo')?.id)
  )
    refuse(
      'ACCOUNT_SAME',
      'Paid from and paid to must be different accounts for an internal transfer.',
      'paidTo',
    );
  if (!transfer) {
    const partySideId = partySide(type) as 'paidFrom' | 'paidTo';
    const account = partySideId === 'paidFrom' ? from : to;
    const wanted = partyType === 'customer' ? 'receivable' : 'payable';
    // payment_entry.py:748: a payment booked in the party's advance account is exempt from the type check.
    if (account.accountType !== wanted && !bookedInAdvanceAccount)
      refuse(
        'ACCOUNT_PARTY_TYPE',
        `Account ${account.name} is not a ${wanted} account, which a ${partyType} needs.`,
        partySideId,
      );
    partyAccountId = account.id;
  }
  // The money side is cash or bank: `payment_entry.js` offers only those (the receipt's `paid_to`, the payment's `paid_from`, both
  // sides of a transfer). The picker narrows to them; a request that names another account is refused here as well.
  for (const [account, side] of transfer
    ? ([
        [from, 'paidFrom'],
        [to, 'paidTo'],
      ] as const)
    : ([[type === 'receive' ? to : from, bankSide(type)]] as const))
    if (account.accountType !== 'cash' && account.accountType !== 'bank')
      refuse(
        'ACCOUNT_MONEY_TYPE',
        `Account ${account.name} is not a cash or bank account, which the money of a payment goes through.`,
        side,
      );
  // `set_internal_transfer_bank_accounts` and the bank's own details.
  if (transfer) {
    for (const side of ['paidFrom', 'paidTo'] as const) {
      const account = side === 'paidFrom' ? from : to;
      const chosen = banks.get(side);
      if (chosen && (!chosen.ledger || chosen.ledger === account.id)) continue;
      const rows = await tx.query
        .selectFrom('bankAccounts')
        .select(['id'])
        .where('companyAccount', '=', account.id)
        .where('active', '=', true)
        .execute<Row>();
      let found: string | null = null;
      for (const row of rows) {
        const own = await bankCurrency(tx, String(row.id), currency);
        if (
          own?.currency === (side === 'paidFrom' ? fromCurrency : toCurrency)
        ) {
          found = String(row.id);
          break;
        }
      }
      set(`${side}BankAccount`, found);
    }
  } else {
    set('paidFromBankAccount', null);
    set('paidToBankAccount', null);
  }
  const bankId = text(header.bankAccount);
  if (bankId && !transfer) {
    const bank = await tx.query
      .selectFrom('bankAccounts')
      .select(['bank', 'bankAccountNo'])
      .where('id', '=', bankId)
      .executeTakeFirst<Row>();
    set('bank', text(bank?.bank));
    set('bankAccountNo', text(bank?.bankAccountNo));
  } else {
    set('bank', null);
    set('bankAccountNo', null);
  }
  const rateOf = async (code: string, name: string): Promise<number> => {
    if (code === currency) return 1;
    const typed = numberOf(header[name]);
    if (typed > 0) return typed;
    const found = await getExchangeRate(tx, code, currency, postingDate);
    if (!(found > 0)) throw missingRate(code, currency, name);
    return found;
  };
  const sourceRate = await rateOf(fromCurrency, 'sourceExchangeRate');
  const targetRate = await rateOf(toCurrency, 'targetExchangeRate');
  set('sourceExchangeRate', sourceRate);
  set('targetExchangeRate', targetRate);
  const partyRate =
    type === 'receive' ? sourceRate : type === 'pay' ? targetRate : 1;
  const partyCurrency =
    type === 'receive' ? fromCurrency : type === 'pay' ? toCurrency : currency;
  const booked = new Map<Row, number>();
  const roundPaid = roundIn(fromCurrency);
  const roundReceived = roundIn(toCurrency);

  // `validate_transaction_reference`: a bank entry carries the bank's own number and date.
  const bankAccountRow = type === 'receive' ? to : from;
  // A draft of Mua hàng may be kept before the bank gave its transaction number.
  if (
    bankAccountRow.accountType === 'bank' &&
    !(source && ctx.mode === 'save') &&
    (!text(header.chequeNo) || !dateText(header.chequeDate))
  )
    refuse(
      'CHEQUE_REQUIRED',
      'The reference number and date are required for a bank transaction.',
      text(header.chequeNo) ? 'chequeDate' : 'chequeNo',
    );

  // ---- The amounts that are asked for ---------------------------------------------------------------------------------------
  const paid = roundPaid(numberOf(header.paidAmount));
  // `set_received_amount`: money that moves between two currencies arrives as the base amount over the rate of the account it enters;
  // inside one currency a receipt or a payment receives what it pays.
  const askedReceived = transfer
    ? roundReceived(numberOf(header.receivedAmount))
    : fromCurrency === toCurrency
      ? paid
      : roundReceived(round(paid * sourceRate) / targetRate);
  for (const [name, value] of [
    ['paidAmount', paid],
    ['receivedAmount', askedReceived],
  ] as const) {
    if (value < 0)
      refuse('AMOUNT_NEGATIVE', 'The amount must be greater than zero.', name);
    if (!value) refuse('AMOUNT_REQUIRED', 'The amount is required.', name);
  }
  if (fromCurrency === toCurrency && askedReceived > paid)
    refuse(
      'RECEIVED_EXCEEDS_PAID',
      'The received amount cannot be greater than the paid amount.',
      'receivedAmount',
    );

  // ---- Deductions ---------------------------------------------------------------------------------------------------------
  const deductions: Row[] = [];
  // The settlement discount of Mua hàng is a deduction on its own account: written anew from the header's figure.
  const discount =
    type === 'pay' &&
    header.purchaseDiscount !== null &&
    header.purchaseDiscount !== undefined
      ? round(numberOf(header.purchaseDiscount))
      : null;
  if (discount && !company.purchaseDiscountAccount)
    throw new DocumentError(
      'PURCHASING_PAY_DISCOUNT_ACCOUNT',
      'Where a settlement discount from a supplier is recorded is not set.',
      'purchaseDiscount',
    );
  const sentDeductions = [...input.lines.deductions];
  if (discount !== null) {
    const rest = sentDeductions.filter(
      (row) => row.account !== company.purchaseDiscountAccount,
    );
    sentDeductions.length = 0;
    sentDeductions.push(...rest);
    if (discount)
      sentDeductions.push({
        account: company.purchaseDiscountAccount,
        amount: -discount,
      });
  }
  for (const [index, row] of sentDeductions.entries()) {
    if (flag(row.isExchangeGainLoss)) continue;
    const amount = numberOf(row.amount);
    if (!amount && !text(row.account)) continue;
    const account = await ledgerAccount(
      ctx,
      text(row.account),
      cell('deductions', index, 'account'),
      'DEDUCTION_ACCOUNT_REQUIRED',
      'DEDUCTION_ACCOUNT_INVALID',
    );
    deductions.push({
      ...row,
      account: account.id,
      amount: round(amount),
      costCenter: text(row.costCenter) ?? company.costCenter,
      isExchangeGainLoss: false,
    });
  }

  // ---- References -----------------------------------------------------------------------------------------------------------
  let references: Row[] = [];
  if (!transfer) {
    references = await checkReferences(
      ctx,
      header,
      type,
      partyType as PaymentPartyType,
      party as string,
      partyAccountId as string,
      input.lines.references,
      deductions,
      booked,
      { currency: partyCurrency, rate: partyRate, base: round },
    );
    // `validate_payment_type_with_outstanding`.
    const net = references.reduce(
      (sum, row) => sum + numberOf(row.allocatedAmount),
      0,
    );
    if (net < 0 && partyType === 'customer' && type === 'receive')
      refuse(
        'NEGATIVE_OUTSTANDING_RECEIVE',
        'Cannot receive from a customer against a negative outstanding.',
        'references',
      );
  }

  // ---- Taxes ------------------------------------------------------------------------------------------------------------------
  let taxRows = input.lines.taxes;
  const templateField =
    partyType === 'customer'
      ? 'salesTaxesAndChargesTemplate'
      : partyType === 'supplier'
        ? 'purchaseTaxesAndChargesTemplate'
        : null;
  const template = templateField ? text(header[templateField]) : null;
  if (!taxRows.length && template && partyType) {
    const copied = await readTaxTemplate(
      tx,
      SPEC_OF_PARTY[partyType],
      template,
    );
    taxRows = (copied?.rows ?? []).map((row) => ({
      chargeType:
        text(row.chargeType) === 'onNetTotal' ||
        text(row.chargeType) === 'onItemQuantity'
          ? 'onPaidAmount'
          : text(row.chargeType),
      rowId: row.rowId ?? null,
      accountHead: row.accountHead,
      description: row.description,
      costCenter: row.costCenter,
      rate: row.rate,
      taxAmount: row.taxAmount,
      addDeductTax: text(row.addDeductTax) ?? 'add',
      includedInPaidAmount: flag(row.includedInPrintRate),
    }));
  }
  const taxes: Row[] = [];
  for (const [index, row] of taxRows.entries()) {
    const account = await ledgerAccount(
      ctx,
      text(row.accountHead),
      cell('taxes', index, 'accountHead'),
      'TAX_ACCOUNT_REQUIRED',
      'TAX_ACCOUNT_INVALID',
    );
    taxes.push({
      ...row,
      accountHead: account.id,
      chargeType: text(row.chargeType) ?? 'onPaidAmount',
      addDeductTax: text(row.addDeductTax) ?? 'add',
      costCenter: text(row.costCenter) ?? company.costCenter,
      currency,
    });
  }
  const calcTaxes: CalcTax[] = taxes.map((row) => ({
    chargeType: String(row.chargeType),
    rowId: typedNumber(row.rowId),
    rate: numberOf(row.rate),
    taxAmount: numberOf(row.taxAmount),
    addDeductTax: row.addDeductTax === 'deduct' ? 'deduct' : 'add',
    includedInPaidAmount: flag(row.includedInPaidAmount),
  }));

  // ---- The amounts ----------------------------------------------------------------------------------------------------------
  const calcDeductions = (): CalcDeduction[] =>
    deductions.map((row) => ({
      amount: numberOf(row.amount),
      isExchangeGainLoss: flag(row.isExchangeGainLoss),
    }));
  const run = (): PaymentCalcOutput => {
    try {
      return calculatePayment({
        kind: type,
        hasParty: party !== null,
        paidAmount: paid,
        receivedAmount: askedReceived,
        sourceRate,
        targetRate,
        roundPaid,
        roundReceived,
        roundParty: roundIn(partyCurrency),
        allocated: references.map((row) => numberOf(row.allocatedAmount)),
        deductions: calcDeductions(),
        taxes: calcTaxes,
        round,
      });
    } catch (error) {
      if (error instanceof PaymentCalcError)
        refuse(
          error.code === 'TAX_INCLUDED_ACTUAL'
            ? 'TAX_INCLUDED_ACTUAL'
            : error.code,
          error.code === 'TAX_INCLUDED_ACTUAL'
            ? 'A tax of type actual cannot be included in the paid amount.'
            : error.code === 'TAX_ROW_REFERENCE_FIRST_ROW'
              ? 'The first tax row cannot be on the previous row.'
              : 'A tax row can refer only to a row before it.',
          cell('taxes', error.row - 1, 'chargeType'),
        );
      throw error;
    }
  };
  let calc = run();
  // `set_exchange_gain_loss`: an internal transfer that receives less than it pays carries the rest as a deduction.
  if (calc.exchangeGainLoss) {
    const account =
      company.bankChargesAccount ?? company.exchangeGainLossAccount;
    if (!account || !company.costCenter)
      refuse(
        'EXCHANGE_ACCOUNT_REQUIRED',
        'Set the bank charges account and the cost centre in the company to account for the difference.',
        'receivedAmount',
      );
    deductions.push({
      account,
      costCenter: company.costCenter,
      amount: calc.exchangeGainLoss,
      isExchangeGainLoss: true,
    });
    calc = run();
  }

  // ---- What the server derives ------------------------------------------------------------------------------------------------
  set('receivedAmount', calc.receivedAmount);
  set('paidAmount', paid);
  set('basePaidAmount', calc.basePaidAmount);
  set('baseReceivedAmount', calc.baseReceivedAmount);
  if (!transfer) {
    set('totalAllocatedAmount', calc.totalAllocatedAmount);
    set('baseTotalAllocatedAmount', calc.baseTotalAllocatedAmount);
    set('unallocatedAmount', calc.unallocatedAmount);
  }
  set('differenceAmount', calc.differenceAmount);
  set('totalTaxesAndCharges', calc.totalTaxesAndCharges);
  set('baseTotalTaxesAndCharges', calc.baseTotalTaxesAndCharges);
  set('paidAmountAfterTax', calc.paidAmountAfterTax);
  set('basePaidAmountAfterTax', calc.basePaidAmountAfterTax);
  set('receivedAmountAfterTax', calc.receivedAmountAfterTax);
  set('baseReceivedAmountAfterTax', calc.baseReceivedAmountAfterTax);
  set('paymentTermDiscountsCalculated', true);
  set('title', transfer ? `${from.name} - ${to.name}` : header.partyName);
  const shown = type === 'receive' ? paid : calc.receivedAmount;
  set(
    'inWords',
    moneyInWords(
      Math.abs(shown),
      type === 'receive' ? fromCurrency : toCurrency,
    ),
  );
  set(
    'baseInWords',
    moneyInWords(
      Math.abs(
        type === 'receive' ? calc.basePaidAmount : calc.baseReceivedAmount,
      ),
      currency,
    ),
  );
  // `calculate_base_allocated_amount_for_reference`, settled once the rates and the amounts are: the gain or loss of each reference.
  references.forEach((row, index) => {
    if (isOrderType(String(row.referenceDoctype))) return;
    row.exchangeGainLoss = round(
      calc.baseAllocated[index] -
        (booked.get(row) ??
          round(numberOf(row.allocatedAmount) * numberOf(row.exchangeRate))),
    );
  });
  if (!flag(header.customRemarks)) {
    // `set_remarks` (payment_entry.py:1445): the party account's currency, and the voucher by its number (a person reads it).
    const numbers: Record<string, string> = {};
    for (const row of references) {
      const id = String(row.referenceName);
      const table = NUMBERED_REFERENCES[String(row.referenceDoctype)];
      const found = table
        ? await tx.query
            .selectFrom(table)
            .select('number')
            .where('id', '=', id)
            .executeTakeFirst<Row>()
        : undefined;
      numbers[id] = text(found?.number) ?? id;
    }
    set(
      'remarks',
      remarksOf(
        type,
        header,
        references,
        deductions,
        type === 'internalTransfer' ? fromCurrency : partyCurrency,
        from,
        to,
        numbers,
      ),
    );
  }
  taxes.forEach((row, index) => {
    const calced = calc.taxes[index];
    row.taxAmount = calced.taxAmount;
    row.baseTaxAmount = calced.baseTaxAmount;
    row.total = calced.total;
    row.baseTotal = calced.baseTotal;
    row.netAmount = calced.netAmount;
    row.baseNetAmount = calced.baseNetAmount;
  });
  return {
    values,
    lines: { references, deductions, taxes },
    calculation: calc,
  };
}

/** What a remark calls the document it names (the remark is stored text a person reads, so never the type's key). */
const REFERENCE_NAMES: Readonly<Record<string, string>> = {
  salesInvoice: 'hoá đơn bán hàng',
  purchaseInvoice: 'hoá đơn mua hàng',
  journalEntry: 'phiếu kế toán',
  salesOrder: 'đơn bán hàng',
  purchaseOrder: 'đơn mua hàng',
  buyingCharge: 'chi phí trên phiếu nhận',
  landedCostVoucher: 'phiếu phân bổ chi phí',
};

/** The words for a document type in a remark; a type with no words here keeps its key. */
export function referenceDocumentName(type: string): string {
  return REFERENCE_NAMES[type] ?? type;
}

/** The tables of the vouchers a payment may name, to write each by its number in the remarks. */
const NUMBERED_REFERENCES: Readonly<Record<string, string>> = {
  salesInvoice: 'salesInvoices',
  purchaseInvoice: 'purchaseInvoices',
  purchaseOrder: 'purchaseOrders',
  salesOrder: 'salesOrders',
  journalEntry: 'journalEntries',
  buyingCharge: CHARGE_DEBT_VOUCHERS.buyingCharge.collection,
  landedCostVoucher: CHARGE_DEBT_VOUCHERS.landedCostVoucher.collection,
};

/** `set_remarks` (payment_entry.py:1445): what the payment says about itself, unless the person wrote it. */
function remarksOf(
  kind: PaymentKind,
  header: Row,
  references: readonly Row[],
  deductions: readonly Row[],
  currency: string,
  from: AccountRow,
  to: AccountRow,
  /** The number of each referenced voucher by its id. */
  numbers: Readonly<Record<string, string>> = {},
): string {
  // The sentences are written in Vietnamese where they are made (the amounts with thousands dots), like the other voucher remarks.
  const amount = (value: unknown): string =>
    new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 6 }).format(
      numberOf(value),
    );
  const day = (value: unknown): string => {
    const found = /^(\d{4})-(\d{2})-(\d{2})/u.exec(dateText(value) ?? '');
    return found ? `${found[3]}/${found[2]}/${found[1]}` : '';
  };
  const paid = amount(header.paidAmount);
  const received = amount(header.receivedAmount);
  const lines: string[] = [];
  if (kind === 'internalTransfer')
    lines.push(`Chuyển ${currency} ${paid} từ ${from.name} sang ${to.name}`);
  else
    lines.push(
      kind === 'receive'
        ? `Thu ${currency} ${paid} từ ${String(header.partyName)}`
        : `Chi ${currency} ${received} cho ${String(header.partyName)}`,
    );
  if (text(header.chequeNo))
    lines.push(
      `Số tham chiếu ngân hàng ${String(header.chequeNo)} ngày ${day(header.chequeDate)}`,
    );
  if (kind !== 'internalTransfer')
    for (const row of references)
      lines.push(
        `Cấn trừ ${currency} ${amount(row.allocatedAmount)} vào ${referenceDocumentName(String(row.referenceDoctype))} ${numbers[String(row.referenceName)] ?? String(row.referenceName)}`,
      );
  for (const row of deductions)
    if (numberOf(row.amount))
      lines.push(`Khấu trừ ${currency} ${amount(row.amount)}`);
  return lines.join('\n');
}
