import { assertNotRevalued } from './debt-currency.js';
import { withTransaction } from './fx-lines.js';
import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';

import type {
  DocumentFieldDefinition,
  DocumentType,
  DocumentTypeDefinition,
} from '../documents/registry.js';
import {
  defineDocumentType,
  DOCUMENT_ACTIONS,
} from '../documents/registry.js';
import type { DocumentRules } from '../documents/rules.js';
import type { BooksSwitch } from '../features/books.js';
import { NUMBERING_TIME_ZONE } from '../numbering/service.js';
import type { ProcessRule } from '../process/declaration.js';
import { readCompany } from './company.js';
import {
  checkDunningDeductionsOfApproved,
  updateDunningsLinkedToPayment,
  validateDunningDeductions,
} from './dunning.js';
import {
  checkAllocationsAgainstRequests,
  updatePaymentRequestsOfPayment,
} from './payment-request.js';
import { forgetCancelledPayment } from './payments.js';
import type { JournalReferences } from './journal-references.js';
import {
  PAYMENT_DEDUCTION_FIELDS,
  PAYMENT_HEADER_FIELDS,
  PAYMENT_REFERENCE_FIELDS,
  PAYMENT_TAX_FIELDS,
} from './payment-fields.js';
import {
  checkPayment,
  type PaymentContext,
  type PaymentLines,
} from './payment-rules.js';
import {
  PAYMENT_COLLECTION,
  PAYMENT_LINE_KEYS,
  PAYMENT_LINE_TABLES,
  PAYMENT_TYPE,
  type PaymentKind,
  type PaymentLineKey,
  type Row,
} from './payment-types.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
import type { PostingBuildContext, PostingLine } from './posting-types.js';
import { AFTER_APPROVAL, afterApprovalOf } from './after-approval.js';
import { dateText, flag, text } from './records.js';
import { readSettings } from './settings.js';
import { dimensionCarrier } from './dimension-values.js';
import { dimensionFields } from './dimension-types.js';
import { ACCOUNTING_SUBSYSTEM } from './types.js';

/**
 * The payment entry (Chứng từ thanh toán): `payment_entry.json` with its three child tables, every stage-1 field of
 * docs/design/accounting-fields/so-va-thanh-toan.md 3.1 to 3.4. Its tables are
 * `database/main/migrations/202611281400_accounting_payment_entry.ts`. The fields are `payment-fields.ts`, the checks and derived
 * fields `payment-rules.ts`, the amounts `payment-calc.ts`, what follows a payment `payments.ts`.
 *
 * The three kinds (Thu tiền, Chi tiền, Chuyển tiền nội bộ) are one document with a `paymentType`, as in ERPNext; they count
 * their numbers apart (PT, PC, CT: the conditional patterns the migration made). No approval flow is declared: the shared one ends
 * at Đã duyệt, which posts.
 */

const LINE_TITLES: Readonly<Record<PaymentLineKey, string>> = {
  references: 'accounting.paymentEntry.lines.references',
  deductions: 'accounting.paymentEntry.lines.deductions',
  taxes: 'accounting.paymentEntry.lines.taxes',
};

const LINE_FIELDS: Readonly<
  Record<PaymentLineKey, Readonly<Record<string, DocumentFieldDefinition>>>
> = {
  references: PAYMENT_REFERENCE_FIELDS,
  // B11: a deduction and an advance tax carry their own dimensions and project.
  deductions: { ...PAYMENT_DEDUCTION_FIELDS, ...dimensionFields() },
  taxes: { ...PAYMENT_TAX_FIELDS, ...dimensionFields() },
};

/** `YYYY-MM-DD` of today in the company's calendar. */
const todayOf = (now: Date = new Date()): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: NUMBERING_TIME_ZONE }).format(
    now,
  );

/** "Before submit": a payment that does not balance cannot be approved (`Difference Amount must be zero`). */
const submitRule: ProcessRule = ({ record }) => {
  if (numberOf(record.differenceAmount) !== 0)
    return {
      code: 'ACCOUNTING_PE_DIFFERENCE_NOT_ZERO',
      field: 'differenceAmount',
      message: `Difference Amount must be zero. It is ${numberOf(record.differenceAmount)}.`,
    };
  return true;
};

/**
 * A value as the framework's typed rows carry it: dates as `YYYY-MM-DD`, booleans as booleans, numbers as numbers. A stored row
 * comes back from the database as the dialect hands it, and the rules hand rows back to the framework, which types them again.
 */
function typedRow(
  fields: Readonly<Record<string, DocumentFieldDefinition>>,
  row: Row,
): Row {
  const out: Row = {};
  for (const [name, definition] of Object.entries(fields)) {
    const value = row[name];
    if (value === undefined) continue;
    if (value === null) out[name] = null;
    else if (definition.type === 'date') out[name] = dateText(value);
    else if (definition.type === 'boolean') out[name] = flag(value);
    else if (definition.type === 'decimal' || definition.type === 'integer')
      out[name] = numberOf(value);
    else out[name] = value;
  }
  return out;
}

const emptyLines = (): PaymentLines => ({
  references: [],
  deductions: [],
  taxes: [],
});

async function storedPaymentLines(
  tx: DatabaseConnection,
  id: string,
): Promise<PaymentLines> {
  const lines = emptyLines();
  for (const key of PAYMENT_LINE_KEYS)
    lines[key] = await tx.query
      .selectFrom(PAYMENT_LINE_TABLES[key])
      .selectAll()
      .where('documentId', '=', id)
      .orderBy('sort')
      .orderBy('id')
      .execute<Row>();
  return lines;
}

const typedLines = (lines: Readonly<Record<string, Row[]>>): PaymentLines => {
  const out = emptyLines();
  for (const key of PAYMENT_LINE_KEYS)
    // The row's own id stays: it is the `voucher_detail_no` of the ledger lines the row makes.
    out[key] = (lines[key] ?? []).map((row) => ({
      ...typedRow(LINE_FIELDS[key], row),
      ...(row.id === undefined ? {} : { id: row.id }),
    }));
  return out;
};

/** Only the fields the line table declares, with a value. */
function keepDeclared(
  fields: Readonly<Record<string, DocumentFieldDefinition>>,
  row: Row,
): Row {
  const out: Row = {};
  for (const [name, value] of Object.entries(row))
    if (fields[name] && value !== undefined) out[name] = value;
  return out;
}

/**
 * The rules of the payment entry for `DocumentService.useRules`: the check and the derived fields on every save. `prepare`
 * reads the company and the settings before the transaction (SQLite does not read through the root connection inside it).
 */
export function paymentEntryRules(deps: {
  readonly database: DatabaseManager;
  readonly references: () => JournalReferences;
  readonly booksOff?: BooksSwitch['booksOff'];
  readonly openYear?: BooksSwitch['openYear'];
}): DocumentRules {
  return {
    prepare: async () => {
      const connection = deps.database.connection();
      return {
        company: await readCompany(connection),
        settings: await readSettings(connection),
      };
    },
    // The columns only the server fills never come from the client.
    beforeCreate: (_context, values) => {
      delete values.postingStatus;
      return Promise.resolve();
    },
    beforeUpdate: (_context, { values }) => {
      delete values.postingStatus;
      return Promise.resolve();
    },
    lines: async (context, change) => {
      const prepared = context.prepared as Pick<
        PaymentContext,
        'company' | 'settings'
      >;
      const stored = change.id
        ? typedLines(
            (await storedPaymentLines(
              context.tx,
              change.id,
            )) as unknown as Record<string, Row[]>,
          )
        : emptyLines();
      const sent = change.lines;
      const lines = emptyLines();
      for (const key of PAYMENT_LINE_KEYS)
        lines[key] = sent?.[key] ?? stored[key];
      const header = {
        ...typedRow(context.type.fields, change.before ?? {}),
        ...change.values,
      };
      // B13 (payment_entry.py:209): a deduction that collects a dunning's interest and fee.
      await validateDunningDeductions(
        context.tx,
        header,
        lines.deductions,
        !change.before || change.before.status === 'draft',
      );
      // B13 (payment_entry.py:469): a row may not take more than its payment request still has to be paid.
      await checkAllocationsAgainstRequests(context.tx, lines.references);
      const outcome = await checkPayment(
        {
          tx: context.tx,
          company: prepared.company,
          settings: prepared.settings,
          today: todayOf(),
          id: change.id ?? null,
          mode: 'save',
          references: deps.references,
          booksOff: await deps.booksOff?.(context.tx),
          openYear: deps.openYear,
        },
        { header, lines },
      );
      for (const [name, value] of Object.entries(outcome.values))
        if (context.type.fields[name]) change.values[name] = value;
      for (const key of PAYMENT_LINE_KEYS)
        change.replaceLines(
          key,
          outcome.lines[key].map((row) => keepDeclared(LINE_FIELDS[key], row)),
        );
    },
  };
}

/** The lines of a payment: a negative amount is the path's to put on the other side. */
const side = (credit: boolean, amount: number) =>
  credit ? { credit: amount } : { debit: amount };

/**
 * `PaymentEntryGLComposer.compose` (payment_entry/services/gl_composer.py:22), in its order: the party (one line for each
 * reference, then what is left unallocated), the bank or cash, the deductions, the taxes. A deduction with a negative amount
 * goes to the other side in the path. The rounding of ERPNext's `get_unallocated_amount_rounding` is the path's own round-off.
 */
async function buildPaymentLines(
  references: () => JournalReferences,
  context: PostingBuildContext,
  booksOff?: BooksSwitch['booksOff'],
): Promise<PostingLine[]> {
  const company = await readCompany(context.connection);
  const settings = await readSettings(context.connection);
  const id = String(context.record.id);
  const header: Row = {
    ...context.record,
    ...typedRow(PAYMENT_HEADER_FIELDS, context.record),
  };
  const lines = typedLines(
    context.lines as unknown as Readonly<Record<string, Row[]>>,
  );
  // The payment is checked again at the moment of approval: what was saved must still hold, and the invoices it pays are locked.
  // Not when the ledger of a posted payment is made again (an advance taken by an invoice): its own allocations are in what the
  // invoices owe by then.
  const checked =
    text(context.record.postingStatus) === 'posted'
      ? undefined
      : await checkPayment(
          {
            tx: context.connection,
            company,
            settings,
            today: todayOf(),
            id,
            mode: 'post',
            references,
            booksOff: await booksOff?.(context.connection),
          },
          { header: { ...header }, lines },
        );
  // The early payment discount is read again against what other payments took since the save, and the book rate and the
  // exchange difference against the ledger as it is now (a revaluation or another payment may have come since).
  for (const row of checked?.lines.references ?? []) {
    const stored = lines.references.find((item) => item.id === row.id);
    if (
      stored &&
      (numberOf(stored.exchangeRate) !== numberOf(row.exchangeRate) ||
        numberOf(stored.exchangeGainLoss) !== numberOf(row.exchangeGainLoss))
    ) {
      const figures = {
        exchangeRate: numberOf(row.exchangeRate),
        exchangeGainLoss: numberOf(row.exchangeGainLoss),
      };
      await context.connection.query
        .updateTable(PAYMENT_LINE_TABLES.references)
        .set(figures)
        .where('id', '=', String(row.id))
        .execute();
      Object.assign(stored, figures);
    }
    if (
      stored &&
      numberOf(stored.paymentTermDiscount) !== numberOf(row.paymentTermDiscount)
    ) {
      await context.connection.query
        .updateTable(PAYMENT_LINE_TABLES.references)
        .set({ paymentTermDiscount: numberOf(row.paymentTermDiscount) })
        .where('id', '=', String(row.id))
        .execute();
      stored.paymentTermDiscount = numberOf(row.paymentTermDiscount);
    }
  }
  const kind = text(header.paymentType) as PaymentKind;
  const receive = kind === 'receive';
  const transfer = kind === 'internalTransfer';
  const precision = precisionOf(company.defaultCurrency);
  const money = (value: unknown): number => roundTo(numberOf(value), precision);
  const centre = text(header.costCenter);
  const remarks = text(header.remarks);
  // B17: the party side's currency and rate. `set_transaction_currency_and_rate`: a receipt is in the currency of `paid_from`, a payment
  // in that of `paid_to` when it is not the company's; everything else stays in the company's.
  const companyCurrency = company.defaultCurrency;
  const fromCurrency = text(header.paidFromAccountCurrency) ?? companyCurrency;
  const toCurrency = text(header.paidToAccountCurrency) ?? companyCurrency;
  const sourceRate = numberOf(header.sourceExchangeRate) || 1;
  const targetRate = numberOf(header.targetExchangeRate) || 1;
  const partyRate = receive ? sourceRate : kind === 'pay' ? targetRate : 1;
  const transactionCurrency = receive
    ? fromCurrency
    : toCurrency !== companyCurrency
      ? toCurrency
      : companyCurrency;
  const transactionRate = receive
    ? sourceRate
    : toCurrency !== companyCurrency
      ? targetRate
      : 1;
  const inTransaction = (
    debit: boolean,
    amount: number,
  ): Partial<PostingLine> =>
    debit
      ? { debitInTransactionCurrency: amount }
      : { creditInTransactionCurrency: amount };
  const inAccount = (debit: boolean, amount: number): Partial<PostingLine> =>
    debit
      ? { debitInAccountCurrency: amount }
      : { creditInAccountCurrency: amount };
  const partyType = text(header.partyType) as 'customer' | 'supplier' | null;
  const party = text(header.party);
  const out: PostingLine[] = [];
  // B11: the project and dimensions of the head, or of the row for a deduction and a tax.
  const carry = await dimensionCarrier(context.connection, header);
  // Booked in the party's advance account (set at save: `set_liability_account`).
  const booked = flag(header.bookAdvancePaymentsInSeparatePartyAccount);

  // 1. The party.
  const partyAccount = transfer
    ? null
    : text(receive ? header.paidFrom : header.paidTo);
  if (partyAccount && partyType && party) {
    const own = {
      account: partyAccount,
      accountCurrency: receive ? fromCurrency : toCurrency,
      partyType,
      party,
      remarks,
      ...carry(),
    } as const;
    for (const row of lines.references) {
      const allocatedDoc = roundTo(
        numberOf(row.allocatedAmount),
        precisionOf(receive ? fromCurrency : toCurrency),
      );
      const allocated = money(allocatedDoc * partyRate);
      if (!allocated) continue;
      const type = String(row.referenceDoctype);
      const invoice = type === 'salesInvoice' || type === 'purchaseInvoice';
      const order = type === 'salesOrder' || type === 'purchaseOrder';
      // A negative allocation on an invoice is a refund: the sign flips so the path's own flip lands it on the right side.
      const flipped =
        invoice &&
        allocated < 0 &&
        ((partyType === 'customer' && kind === 'pay') ||
          (partyType === 'supplier' && kind === 'receive'));
      const credit = receive !== flipped;
      let cost = centre;
      if (!cost && type === 'salesInvoice') {
        const invoiceRow = await context.connection.query
          .selectFrom('salesInvoices')
          .select(['costCenter'])
          .where('id', '=', String(row.referenceName))
          .executeTakeFirst<Row>();
        cost = text(invoiceRow?.costCenter);
      }
      out.push({
        ...own,
        ...side(credit, allocated),
        ...inAccount(!credit, allocatedDoc),
        ...inTransaction(!credit, allocatedDoc),
        costCenter: cost,
        ...(order
          ? {
              againstVoucherType: 'paymentEntry',
              againstVoucher: id,
              advanceVoucherType: type,
              advanceVoucherNo: String(row.referenceName),
            }
          : booked
            ? // `elif doc.book_advance_payments_in_separate_party_account`: the line stays against the payment itself.
              { againstVoucherType: 'paymentEntry', againstVoucher: id }
            : {
                againstVoucherType: type,
                againstVoucher: String(row.referenceName),
              }),
        voucherDetailNo: text(row.id),
      });
      // `add_advance_gl_for_reference` (payment_entry.py:1575): the allocated amount moves from the advance account to the account
      // of the invoice, on the day the reconciliation takes effect: the invoice's account on the paid side of its own kind, the
      // advance account on the other, against the payment.
      if (booked && !order && !(flipped || allocated < 0)) {
        const invoiceSide =
          type === 'salesInvoice' ||
          (type === 'journalEntry' && partyType === 'customer' && receive);
        const movedOn =
          dateText(row.reconcileEffectOn) ?? dateText(header.postingDate);
        const moved = {
          accountCurrency: receive ? fromCurrency : toCurrency,
          partyType,
          party,
          costCenter: cost,
          remarks,
          ...carry(),
          voucherDetailNo: text(row.id),
          postingDate: movedOn,
          transfer: true,
        } as const;
        out.push(
          {
            ...moved,
            account: text(row.account) ?? partyAccount,
            ...side(invoiceSide, allocated),
            ...inAccount(!invoiceSide, allocatedDoc),
            againstVoucherType: type,
            againstVoucher: String(row.referenceName),
          },
          {
            ...moved,
            account: partyAccount,
            ...side(!invoiceSide, allocated),
            ...inAccount(invoiceSide, allocatedDoc),
            againstVoucherType: 'paymentEntry',
            againstVoucher: id,
          },
        );
      }
    }
    const unallocatedDoc = roundTo(
      numberOf(header.unallocatedAmount),
      precisionOf(receive ? fromCurrency : toCurrency),
    );
    const unallocated = money(unallocatedDoc * partyRate);
    if (unallocated)
      out.push({
        ...own,
        ...side(receive, unallocated),
        ...inAccount(!receive, unallocatedDoc),
        ...inTransaction(!receive, unallocatedDoc),
        costCenter: centre,
      });
  }

  // 2. The bank or the cash, each in its currency and naming its bank account (decision 5).
  const bankOf = (value: unknown): string | null => text(value);
  if (kind === 'pay' || transfer)
    out.push({
      account: String(header.paidFrom),
      accountCurrency: fromCurrency,
      bankAccount: bankOf(
        transfer ? header.paidFromBankAccount : header.bankAccount,
      ),
      credit: money(header.basePaidAmount),
      creditInAccountCurrency: roundTo(
        numberOf(header.paidAmount),
        precisionOf(fromCurrency),
      ),
      costCenter: centre,
      postNetValue: true,
      remarks,
      ...carry(),
    });
  if (receive || transfer)
    out.push({
      account: String(header.paidTo),
      accountCurrency: toCurrency,
      bankAccount: bankOf(
        transfer ? header.paidToBankAccount : header.bankAccount,
      ),
      debit: money(header.baseReceivedAmount),
      debitInAccountCurrency: roundTo(
        numberOf(header.receivedAmount),
        precisionOf(toCurrency),
      ),
      costCenter: centre,
      remarks,
      ...carry(),
    });

  // 3. The deductions.
  for (const row of lines.deductions) {
    const amount = money(row.amount);
    if (!amount) continue;
    out.push({
      account: String(row.account),
      debit: amount,
      costCenter: text(row.costCenter),
      remarks,
      ...carry(row),
    });
  }

  // 4. The taxes: the tax account, and against it the bank or cash account that carried the tax.
  for (const row of lines.taxes) {
    const amount = money(row.baseTaxAmount ?? row.taxAmount);
    const add = row.addDeductTax !== 'deduct';
    const credit = receive ? add : !add;
    out.push({
      account: String(row.accountHead),
      ...side(credit, amount),
      costCenter: text(row.costCenter),
      postNetValue: true,
      remarks,
      ...carry(row),
    });
    const bankMoney = receive ? toCurrency : fromCurrency;
    const bankRate = receive ? targetRate : sourceRate;
    if (!flag(row.includedInPaidAmount))
      out.push({
        account: String(receive ? header.paidTo : header.paidFrom),
        accountCurrency: bankMoney,
        bankAccount: bankOf(
          transfer
            ? receive
              ? header.paidToBankAccount
              : header.paidFromBankAccount
            : header.bankAccount,
        ),
        ...side(!credit, amount),
        ...inAccount(
          credit,
          roundTo(amount / bankRate, precisionOf(bankMoney)),
        ),
        costCenter: centre,
        postNetValue: true,
        remarks,
        ...carry(row),
      });
  }
  return out.map((line) =>
    withTransaction(
      line,
      transactionCurrency,
      transactionRate,
      precisionOf(transactionCurrency),
    ),
  );
}

/** The type. A factory because its checks read the order references B6 registers (`JournalReferences`), kept in the container. */
export function createPaymentEntryType(
  references: () => JournalReferences,
  booksOff?: BooksSwitch['booksOff'],
): DocumentType {
  const definition: DocumentTypeDefinition = {
    key: PAYMENT_TYPE,
    collection: PAYMENT_COLLECTION,
    kind: 'document',
    title: 'accounting.paymentEntry.title',
    // Money in and money out are two rights: the service narrows every action to the sides held (documents/service.ts).
    actions: [
      { name: 'collect', title: 'accounting.paymentEntry.actions.collect', highRisk: true },
      { name: 'pay', title: 'accounting.paymentEntry.actions.pay', highRisk: true },
      // A side at a strength of its own (permissions/levels.ts, `sideAction`): never a row of the role table.
      ...(['collect', 'pay'] as const).flatMap((side) =>
        DOCUMENT_ACTIONS.map((action) => ({
          name: `${side}_${action}`,
          title: `accounting.paymentEntry.actions.${side}`,
          highRisk: true,
        })),
      ),
    ],
    subsystem: ACCOUNTING_SUBSYSTEM,
    // The pattern of each kind is a conditional pattern the migration made (PT, PC, CT); this one counts what has no kind.
    numbering: {
      pattern: 'TT-{YYYY}-{#####}',
      reset: 'year',
      dateField: 'postingDate',
    },
    fields: { ...PAYMENT_HEADER_FIELDS, ...dimensionFields() },
    lines: PAYMENT_LINE_KEYS.map((key) => ({
      key,
      collection: PAYMENT_LINE_TABLES[key],
      title: LINE_TITLES[key],
      fields: LINE_FIELDS[key],
    })),
    process: { rules: { submit: submitRule } },
    afterApproval: afterApprovalOf(PAYMENT_TYPE, AFTER_APPROVAL.paymentEntry),
    accounting: {
      postingDate: 'postingDate',
      dueDate: 'expectedDeliveryDate',
      party: (record) => {
        const type = text(record.partyType);
        const id = text(record.party);
        return id && (type === 'customer' || type === 'supplier')
          ? { type, id }
          : null;
      },
      partyAccount: (record) =>
        text(record.paymentType) === 'receive'
          ? text(record.paidFrom)
          : text(record.paymentType) === 'pay'
            ? text(record.paidTo)
            : null,
      // The voucher subtype of ERPNext's ledger: the payment type.
      subtype: 'paymentType',
      isOpening: 'isOpening',
      remarks: 'remarks',
      // Payment entries merge lines of the same account when Accounts Settings say so (payment_entry.py), and a difference of
      // five of the smallest unit is the round-off's.
      mergeWhenEnabled: true,
      balanceAllowance: 'fiveUnits',
      build: (context) => buildPaymentLines(references, context, booksOff),
      // The invoices that took this payment as an advance forget it when it is cancelled.
      afterStep: async (tx, step) => {
        if (step.cancelling) {
          await assertNotRevalued(tx, PAYMENT_TYPE, step.id);
          await forgetCancelledPayment(tx, step.id);
        } else await checkDunningDeductionsOfApproved(tx, step.id);
        // B13: the dunnings this payment settles are read again (payment_entry.py:275 and :388).
        await updateDunningsLinkedToPayment(tx, step.id);
        // B13 (payment_entry.py:271 and :384): the payment requests its rows name are paid, or given back.
        await updatePaymentRequestsOfPayment(tx, step.id, step.cancelling);
      },
    },
  };
  return defineDocumentType(definition);
}
