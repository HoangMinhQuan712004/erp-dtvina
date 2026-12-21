import type { DatabaseConnection } from '@nocobase/db';

import { docKey } from '../documents/registry.js';
import { lockEntries } from '../process/progress.js';
import {
  advanceKey,
  advanceRateBooking,
  advanceRateBookingOf,
} from './advance-rate.js';
import { AccountingError } from './errors.js';
import { advancePaidOf, newId } from './ledger-sql.js';
import {
  readParty,
  readPartyAdvanceAccount,
  storedInvoice,
  storedLines,
} from './invoice-store.js';
import { INVOICE_SPECS, type InvoiceSpec } from './invoice-types.js';
import {
  PAYMENT_LINE_TABLES,
  PAYMENT_COLLECTION,
  PAYMENT_TYPE,
  type Row,
} from './payment-types.js';
import {
  openJournalLines,
  releaseJournalReference,
  splitJournalLine,
} from './journal-advances.js';
import { advanceRevaluation } from './debt-currency.js';
import type { AdvanceGainLoss, RevaluationMove } from './exchange-gain-loss.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
import type { PostingService } from './posting.js';
import { readCompany } from './company.js';
import { dateText, flag, text } from './records.js';

/**
 * `get_reconciliation_effect_date` (utils.py:826): the day an advance booked in the party's own advance account moves to the invoice.
 * `advancePaymentDate` is the payment's own day; `oldestOfInvoiceOrAdvance` the later of the invoice's and the payment's;
 * `reconciliationDate` today.
 */
const todayOf = (): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
    new Date(),
  );

export function reconciliationEffectDate(
  takesEffectOn: string,
  invoiceDate: string | null,
  paymentDate: string,
  today: string,
): string {
  if (takesEffectOn === 'oldestOfInvoiceOrAdvance')
    return invoiceDate && invoiceDate >= paymentDate
      ? invoiceDate
      : paymentDate;
  if (takesEffectOn === 'reconciliationDate') return today;
  return paymentDate;
}

/**
 * What the payment entry does to the invoices and what the invoices do to it (docs/design/accounting-fields/so-va-thanh-toan.md,
 * 3.1 "Luật" and 2.3; `.agents/rules/accounting.md`, "Chứng từ thanh toán"):
 * - the advances an invoice may take: the approved payments of its party with something left unallocated (`get_advance_entries`);
 * - an invoice that takes an advance when it is approved: a reference row is added to the payment, its totals are read again and
 *   its payment ledger rows are made again, the general ledger untouched (`reconcile_against_document`);
 * - an invoice that is cancelled: the payments allocated to it let go and what they paid becomes an advance again (setting
 *   `unlinkPaymentOnCancellationOfInvoice`), or the invoice refuses to be cancelled;
 * - a payment that is cancelled: the advance rows of invoices that took it are deleted.
 * The reconciliation tool of B7b calls the same two moves, `allocateToReference` and `releaseReference`.
 */

/**
 * The accounts a payment of this party may stand on to pay its invoices: the receivable or payable account itself and, when the
 * company books advances in a separate account, the party's advance account (`get_party_account(include_advance=True)`, the
 * `default_advance_account` of the reconciliation tool).
 */
export async function paymentAccountsOf(
  tx: DatabaseConnection,
  spec: InvoiceSpec,
  party: string,
  partyAccount: string,
): Promise<string[]> {
  const company = await readCompany(tx);
  if (!company.bookAdvancePaymentsInSeparatePartyAccount) return [partyAccount];
  const row = await readParty(tx, spec, party);
  const own = row
    ? await readPartyAdvanceAccount(tx, spec, party, row.groupId ?? null)
    : null;
  const advance =
    own ??
    (spec.kind === 'sales'
      ? company.defaultAdvanceReceivedAccount
      : company.defaultAdvancePaidAccount);
  return advance && advance !== partyAccount
    ? [partyAccount, advance]
    : [partyAccount];
}

/** One approved payment of the party with something left unallocated. */
export interface AdvanceEntry {
  /** `paymentEntry` (the payment itself) or `journalEntry` (a line of the entry that is marked as an advance, `referenceRow`). */
  readonly referenceType: 'paymentEntry' | 'journalEntry';
  readonly referenceRow: string | null;
  readonly id: string;
  readonly number: string | null;
  readonly postingDate: string | null;
  readonly remarks: string | null;
  readonly unallocatedAmount: number;
}

/**
 * `get_advance_entries` (accounts_controller.py): the approved payments of this party, of the kind the invoice is paid by
 * (a receipt for a sales invoice, a payment for a purchase invoice), on the invoice's own receivable or payable account, with an
 * unallocated amount, and the lines of approved journal entries of this party on this account that are marked as an advance (`is_advance`)
 * and name no voucher (`get_advance_journal_entries`), oldest first.
 *
 * `onlyAllocated` is `only_include_allocated_payments` (`set_advances`, accounts/services/advances.py:29): `include_unallocated` is
 * then false, and a payment is taken only through the orders the invoice's rows come from (`get_advance_payment_entries`,
 * `if order_list or against_all_orders`). An invoice here has no order (erp2 has no sales or purchase orders yet), so no payment is
 * left; the journal lines stay, since their query only drops its "no reference" branch.
 */
export async function advanceEntries(
  tx: DatabaseConnection,
  spec: InvoiceSpec,
  party: string,
  partyAccount: string,
  options: {
    readonly onlyAllocated?: boolean;
    /** The currency of the debt: an advance in another one does not pay it. */
    readonly currency?: string | null;
    /** The orders (purchase, or sales for a sales invoice) the invoice's rows come from: what was paid ahead against them is offered too. */
    readonly orders?: readonly string[];
  } = {},
): Promise<AdvanceEntry[]> {
  const accounts = await paymentAccountsOf(tx, spec, party, partyAccount);
  const found = options.onlyAllocated
    ? []
    : await tx.query
        .selectFrom(PAYMENT_COLLECTION)
        .select([
          'id',
          'number',
          'postingDate',
          'remarks',
          'unallocatedAmount',
          'createdAt',
          'paidFromAccountCurrency',
          'paidToAccountCurrency',
        ])
        .where('status', '=', 'approved')
        .where('postingStatus', '=', 'posted')
        .where('partyType', '=', spec.party)
        .where('party', '=', party)
        .where('paymentType', '=', spec.kind === 'sales' ? 'receive' : 'pay')
        .where(spec.kind === 'sales' ? 'paidFrom' : 'paidTo', 'in', accounts)
        .where('unallocatedAmount', '>', 0)
        .orderBy('postingDate')
        .orderBy('createdAt')
        .orderBy('id')
        .execute<Row>();
  const rows = options.currency
    ? found.filter(
        (row) =>
          text(
            spec.kind === 'sales'
              ? row.paidFromAccountCurrency
              : row.paidToAccountCurrency,
          ) === options.currency,
      )
    : found;
  const out: AdvanceEntry[] = rows.map((row) => ({
    referenceType: 'paymentEntry' as const,
    referenceRow: null,
    id: String(row.id),
    number: text(row.number),
    postingDate: dateText(row.postingDate),
    remarks: text(row.remarks),
    unallocatedAmount: numberOf(row.unallocatedAmount),
  }));
  if (options.orders?.length) {
    const sales = spec.kind === 'sales';
    // `get_advance_payment_entries` with `order_list`: the rows of payments that name these orders, one entry a row.
    const paid = await tx.query
      .selectFrom(PAYMENT_LINE_TABLES.references)
      .select(['id', 'documentId', 'allocatedAmount'])
      .where('referenceDoctype', '=', sales ? 'salesOrder' : 'purchaseOrder')
      .where('referenceName', 'in', [...options.orders])
      .execute<Row>();
    const owners = paid.length
      ? await tx.query
          .selectFrom(PAYMENT_COLLECTION)
          .select([
            'id',
            'number',
            'postingDate',
            'remarks',
            sales ? 'paidFromAccountCurrency' : 'paidToAccountCurrency',
          ])
          .where('id', 'in', [
            ...new Set(paid.map((row) => String(row.documentId))),
          ])
          .where('status', '=', 'approved')
          .where('postingStatus', '=', 'posted')
          .where('partyType', '=', spec.party)
          .where('party', '=', party)
          .where('paymentType', '=', sales ? 'receive' : 'pay')
          .where(sales ? 'paidFrom' : 'paidTo', 'in', accounts)
          .orderBy('postingDate')
          .execute<Row>()
      : [];
    // What was paid for the orders themselves is taken before money paid ahead with no order.
    out.unshift(
      ...owners
        .filter(
          (owner) =>
            !options.currency ||
            text(
              sales
                ? owner.paidFromAccountCurrency
                : owner.paidToAccountCurrency,
            ) === options.currency,
        )
        .flatMap((owner) =>
          paid
            .filter((row) => row.documentId === owner.id)
            .map((row) => ({
              referenceType: 'paymentEntry' as const,
              referenceRow: String(row.id),
              id: String(owner.id),
              number: text(owner.number),
              postingDate: dateText(owner.postingDate),
              remarks: text(owner.remarks),
              unallocatedAmount: numberOf(row.allocatedAmount),
            })),
        ),
    );
  }
  for (const line of await openJournalLines(tx, {
    partyType: spec.party,
    party,
    account: partyAccount,
    advanceOnly: true,
    currency: options.currency,
  }))
    out.push({
      referenceType: 'journalEntry',
      referenceRow: line.lineId,
      id: line.entryId,
      number: line.number,
      postingDate: line.postingDate,
      remarks: line.remarks,
      unallocatedAmount: line.amount,
    });
  return out.sort((a, b) =>
    (a.postingDate ?? '9999-12-31').localeCompare(
      b.postingDate ?? '9999-12-31',
    ),
  );
}

/** The unallocated amount of each payment, for the advance rows of an invoice being saved. */
export async function unallocatedOf(
  tx: DatabaseConnection,
  ids: readonly string[],
): Promise<Map<string, Row>> {
  const out = new Map<string, Row>();
  if (!ids.length) return out;
  const rows = await tx.query
    .selectFrom(PAYMENT_COLLECTION)
    .select([
      'id',
      'status',
      'postingStatus',
      'partyType',
      'party',
      'paymentType',
      'unallocatedAmount',
      'paidFromAccountCurrency',
      'paidToAccountCurrency',
    ])
    .where('id', 'in', [...ids])
    .execute<Row>();
  for (const row of rows) out.set(String(row.id), row);
  return out;
}

const refuse = (
  reason:
    | 'ACCOUNTING_PE_ADVANCE_EXCEEDS_UNALLOCATED'
    | 'ACCOUNTING_PE_INVOICE_HAS_PAYMENTS'
    | 'ACCOUNTING_PE_ADVANCE_RATE_BOOKED',
  message: string,
  field?: string,
  metadata?: Readonly<Record<string, unknown>>,
): never => {
  throw new AccountingError(reason, message, field, metadata);
};

const key = (id: string): string => docKey(PAYMENT_TYPE, id);

/** A payment as stored, with its lock taken first. */
async function lockedPayment(
  tx: DatabaseConnection,
  id: string,
): Promise<Row | undefined> {
  await lockEntries(tx, [key(id)]);
  return tx.query
    .selectFrom(PAYMENT_COLLECTION)
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
}

type AllocationListener = (
  tx: DatabaseConnection,
  paymentIds: readonly string[],
) => Promise<void>;

const allocationListeners = new Set<AllocationListener>();

/** Told when a payment is put against an invoice, or taken off it, by hand (the cash rule of buying follows). */
export function useAllocationListener(
  listener: AllocationListener,
): () => void {
  allocationListeners.add(listener);
  return () => {
    allocationListeners.delete(listener);
  };
}

export async function noticeAllocations(
  tx: DatabaseConnection,
  paymentIds: readonly string[],
): Promise<void> {
  if (!paymentIds.length) return;
  for (const listener of allocationListeners) await listener(tx, paymentIds);
}

/**
 * Adds an allocation of `amount` to the invoice (or other voucher) to an approved payment, reads its totals again and makes its
 * payment ledger rows again (`reconcile_against_document`, utils.py:630). The amount is taken from what the payment left
 * unallocated; the general ledger does not change, only what the party's line points at.
 */
export async function allocateToReference(
  tx: DatabaseConnection,
  posting: PostingService,
  input: {
    readonly paymentEntryId: string;
    readonly referenceType: string;
    readonly referenceName: string;
    readonly amount: number;
    readonly precision: number;
    /** A reference row of the payment that names a purchase order: the amount is taken from it, not from what is unallocated. */
    readonly orderRow?: string | null;
    readonly details: {
      readonly totalAmount: number;
      readonly outstandingAmount: number;
      readonly dueDate: string | null;
      readonly billNo: string | null;
      readonly account: string | null;
      readonly accountType: 'receivable' | 'payable';
      readonly postingDate: string | null;
      /** B17: the rate of the voucher's currency to the company's (its `conversion_rate`); 1 in the company's currency. */
      readonly exchangeRate?: number;
    };
  },
): Promise<{
  readonly exchangeGainLoss: number;
  /** What revaluations added to the part taken, to move onto the invoice; with what the journal for it needs. */
  readonly revalued: number;
  readonly currency: string | null;
}> {
  const payment = await lockedPayment(tx, input.paymentEntryId);
  if (
    !payment ||
    payment.status !== 'approved' ||
    payment.postingStatus !== 'posted'
  )
    refuse(
      'ACCOUNTING_PE_ADVANCE_EXCEEDS_UNALLOCATED',
      `The payment ${input.paymentEntryId} is not an approved, posted payment.`,
      'advances',
    );
  const row = payment as Row;
  const ordered = input.orderRow
    ? await tx.query
        .selectFrom(PAYMENT_LINE_TABLES.references)
        .selectAll()
        .where('id', '=', input.orderRow)
        .where('documentId', '=', input.paymentEntryId)
        .executeTakeFirst<Row>()
    : undefined;
  const left = input.orderRow
    ? numberOf(ordered?.allocatedAmount)
    : numberOf(row.unallocatedAmount);
  if (input.amount > left + 1e-9)
    refuse(
      'ACCOUNTING_PE_ADVANCE_EXCEEDS_UNALLOCATED',
      `Only ${left} of the payment ${text(row.number) ?? input.paymentEntryId} is unallocated; ${input.amount} was asked.`,
      'advances',
      { unallocated: left },
    );
  // B17: the amounts of the payment are in the party account's currency, its base amounts at the rate of the payment's own side.
  const receiving = text(row.paymentType) === 'receive';
  const partyCurrency =
    text(receiving ? row.paidFromAccountCurrency : row.paidToAccountCurrency) ??
    null;
  const partyRate =
    numberOf(receiving ? row.sourceExchangeRate : row.targetExchangeRate) || 1;
  const round = (value: number) =>
    roundTo(
      value,
      partyCurrency ? precisionOf(partyCurrency) : input.precision,
    );
  const base = (value: number) => roundTo(value, input.precision);
  const referenceRate = input.details.exchangeRate ?? 1;
  // The advance is worth what was paid plus what revaluations added; only the rest against the debt is a new difference.
  const company = (await readCompany(tx)).defaultCurrency;
  const revalued =
    partyCurrency && partyCurrency !== company
      ? await advanceRevaluation(
          tx,
          {
            type: 'paymentEntry',
            id: input.paymentEntryId,
            account: input.details.account,
            party: text(row.party),
            currency: partyCurrency,
          },
          input.amount,
          company,
        )
      : 0;
  const gainLoss = base(
    base(input.amount * partyRate) +
      revalued -
      base(input.amount * referenceRate),
  );
  const existing = await tx.query
    .selectFrom(PAYMENT_LINE_TABLES.references)
    .selectAll()
    .where('documentId', '=', input.paymentEntryId)
    .orderBy('sort')
    .execute<Row>();
  const same = existing.find(
    (item) =>
      item.referenceDoctype === input.referenceType &&
      item.referenceName === input.referenceName &&
      !text(item.paymentTerm),
  );
  if (same)
    await tx.query
      .updateTable(PAYMENT_LINE_TABLES.references)
      .set({
        allocatedAmount: round(numberOf(same.allocatedAmount) + input.amount),
        exchangeGainLoss: base(numberOf(same.exchangeGainLoss) + gainLoss),
      })
      .where('id', '=', String(same.id))
      .execute();
  else
    await tx.query
      .insertInto(PAYMENT_LINE_TABLES.references)
      .values({
        id: newId(),
        documentId: input.paymentEntryId,
        sort:
          existing.reduce(
            (max, item) => Math.max(max, numberOf(item.sort)),
            0,
          ) + 1,
        referenceDoctype: input.referenceType,
        referenceName: input.referenceName,
        dueDate: input.details.dueDate,
        billNo: input.details.billNo,
        totalAmount: input.details.totalAmount,
        outstandingAmount: input.details.outstandingAmount,
        allocatedAmount: input.amount,
        exchangeRate: referenceRate,
        exchangeGainLoss: gainLoss,
        account: input.details.account,
        accountType: input.details.accountType,
        paymentType: text(row.paymentType),
        reconcileEffectOn: flag(row.bookAdvancePaymentsInSeparatePartyAccount)
          ? reconciliationEffectDate(
              (await readCompany(tx)).reconciliationTakesEffectOn,
              input.details.postingDate,
              dateText(row.postingDate) ?? todayOf(),
              todayOf(),
            )
          : input.details.postingDate,
        paymentTermDiscount: 0,
      })
      .execute();
  if (ordered) {
    // The totals stay: the money was already settled, against the order.
    const rest = round(left - input.amount);
    if (rest > 0)
      await tx.query
        .updateTable(PAYMENT_LINE_TABLES.references)
        .set({ allocatedAmount: rest })
        .where('id', '=', String(ordered.id))
        .execute();
    else
      await tx.query
        .deleteFrom(PAYMENT_LINE_TABLES.references)
        .where('id', '=', String(ordered.id))
        .execute();
  } else
    await tx.query
      .updateTable(PAYMENT_COLLECTION)
      .set({
        totalAllocatedAmount: round(
          numberOf(row.totalAllocatedAmount) + input.amount,
        ),
        baseTotalAllocatedAmount: base(
          numberOf(row.baseTotalAllocatedAmount) +
            base(input.amount * partyRate),
        ),
        unallocatedAmount: round(left - input.amount),
      })
      .where('id', '=', input.paymentEntryId)
      .execute();
  // A payment booked in the advance account does not rebuild its ledgers: the allocated amount moves from the advance account to the
  // invoice's, on the day the reconciliation takes effect (`make_advance_gl_entries`, payment_entry.py:1525).
  if (flag(row.bookAdvancePaymentsInSeparatePartyAccount))
    await posting.postAdvanceTransfers(tx, {
      type: PAYMENT_TYPE,
      id: input.paymentEntryId,
    });
  else
    await posting.rebuildPaymentLedger(tx, {
      type: PAYMENT_TYPE,
      id: input.paymentEntryId,
    });
  return { exchangeGainLoss: gainLoss, revalued, currency: partyCurrency };
}

/**
 * Takes every allocation of the approved payments to one voucher away and gives it back as unallocated (the other half of
 * `reconcile_against_document`, and what `unlink_payments_on_invoice_cancel` does): the reference rows go, the totals are read
 * again and the payment ledger rows are made again. Returns the payments that were changed.
 */
export async function releaseReference(
  tx: DatabaseConnection,
  posting: PostingService,
  input: {
    readonly referenceType: string;
    readonly referenceName: string;
    readonly precision: number;
    /** Only this payment (or journal entry) lets go; without it every voucher that names the invoice does. */
    readonly paymentId?: string;
  },
): Promise<string[]> {
  const found = tx.query
    .selectFrom(PAYMENT_LINE_TABLES.references)
    .selectAll()
    .where('referenceDoctype', '=', input.referenceType)
    .where('referenceName', '=', input.referenceName);
  const rows = await (
    input.paymentId ? found.where('documentId', '=', input.paymentId) : found
  ).execute<Row>();
  const owners = [...new Set(rows.map((row) => String(row.documentId)))].sort();
  const round = (value: number) => roundTo(value, input.precision);
  const changed: string[] = [];
  for (const id of owners) {
    const payment = await lockedPayment(tx, id);
    if (
      !payment ||
      payment.status !== 'approved' ||
      payment.postingStatus !== 'posted'
    )
      continue;
    const own = rows.filter((row) => String(row.documentId) === id);
    const released = own.reduce(
      (sum, row) => sum + numberOf(row.allocatedAmount),
      0,
    );
    await tx.query
      .deleteFrom(PAYMENT_LINE_TABLES.references)
      .where(
        'id',
        'in',
        own.map((row) => String(row.id)),
      )
      .execute();
    await tx.query
      .updateTable(PAYMENT_COLLECTION)
      .set({
        totalAllocatedAmount: round(
          Math.max(
            0,
            numberOf(payment.totalAllocatedAmount) - Math.abs(released),
          ),
        ),
        baseTotalAllocatedAmount: round(
          Math.max(
            0,
            numberOf(payment.baseTotalAllocatedAmount) - Math.abs(released),
          ),
        ),
        unallocatedAmount: round(
          numberOf(payment.unallocatedAmount) + Math.abs(released),
        ),
      })
      .where('id', '=', id)
      .execute();
    if (flag(payment.bookAdvancePaymentsInSeparatePartyAccount))
      await posting.reverseAdvanceTransfers(tx, {
        type: PAYMENT_TYPE,
        id,
        detailNos: own.map((row) => String(row.id)),
      });
    else await posting.rebuildPaymentLedger(tx, { type: PAYMENT_TYPE, id });
    changed.push(id);
  }
  // The journal entry lines that name the invoice stop naming it (`remove_ref_doc_link_from_jv`).
  if (!input.paymentId) {
    const knex = await tx.client<import('knex').Knex>();
    const entries = (await knex('journal_entry_accounts as l')
      .join('journal_entries as e', 'e.id', 'l.document_id')
      .distinct('e.id')
      .where('l.reference_type', input.referenceType)
      .where('l.reference_name', input.referenceName)
      .where('e.status', 'approved')
      .where('e.posting_status', 'posted')
      .orderBy('e.id')) as { id: string }[];
    for (const entry of entries) {
      const released = await releaseJournalReference(tx, posting, {
        entryId: String(entry.id),
        referenceType: input.referenceType,
        referenceName: input.referenceName,
      });
      if (released) changed.push(String(entry.id));
    }
  }
  return changed;
}

/**
 * An invoice was approved: the advance rows it carries (the payments it takes) are applied to those payments, oldest id first so
 * two invoices that take from one payment meet in the same order (`reconcile_against_document` on submit, `set_advances`).
 * Returns the payments whose allocation made an exchange difference (money dated after the invoice), and the journal entry
 * advances that left one, for their journals.
 */
export async function takeAdvances(
  tx: DatabaseConnection,
  posting: PostingService,
  spec: InvoiceSpec,
  invoice: Row,
  precision: number,
): Promise<{
  payments: string[];
  advances: AdvanceGainLoss[];
  moves: RevaluationMove[];
}> {
  const differing = new Set<string>();
  const advances: AdvanceGainLoss[] = [];
  const moves: RevaluationMove[] = [];
  const rows = await tx.query
    .selectFrom(spec.lineTables.advances)
    .selectAll()
    .where('documentId', '=', String(invoice.id))
    .orderBy('sort')
    .execute<Row>();
  const wanted = rows
    .filter(
      (row) =>
        (row.referenceType === 'paymentEntry' ||
          (row.referenceType === 'journalEntry' && text(row.referenceRow))) &&
        numberOf(row.allocatedAmount) > 0 &&
        text(row.referenceName),
    )
    .sort((a, b) =>
      String(a.referenceName).localeCompare(String(b.referenceName)),
    );
  const orders = new Map<string, 'salesOrder' | 'purchaseOrder'>();
  if (!wanted.length) return { payments: [], advances, moves };
  // The rate of the reference row: the advance's own where the invoice was booked at it, so no exchange difference comes of it
  // (`advance-rate.ts`); else the invoice's rate, in the currency of its account.
  const company = await readCompany(tx);
  const booking = await advanceRateBooking(
    tx,
    spec,
    invoice,
    await storedLines(tx, spec, String(invoice.id)),
  );
  const accountCurrency =
    text(invoice.partyAccountCurrency) ?? text(invoice.currency);
  const invoiceRate =
    !accountCurrency || accountCurrency === company.defaultCurrency
      ? 1
      : numberOf(invoice.conversionRate) || 1;
  for (const row of wanted) {
    const total =
      numberOf(invoice.roundedTotal) || numberOf(invoice.grandTotal);
    if (row.referenceType === 'journalEntry') {
      const left = await splitJournalLine(tx, posting, {
        bookedRate:
          booking?.parts.find(
            (part) =>
              part.key ===
              advanceKey(
                row.referenceType,
                row.referenceName,
                row.referenceRow,
              ),
          )?.rate ?? invoiceRate,
        entryId: String(row.referenceName),
        lineId: String(row.referenceRow),
        referenceType: spec.type,
        referenceName: String(invoice.id),
        amount: numberOf(row.allocatedAmount),
        precision,
        party: { type: spec.party, id: String(invoice[spec.party]) },
        account: String(invoice[spec.accountField]),
        field: 'lines.advances.referenceName',
      });
      if (left.revalued)
        moves.push({
          ...left,
          amount: left.revalued,
          sourceType: 'journalEntry',
          sourceName: String(row.referenceName),
          referenceType: spec.type,
          referenceName: String(invoice.id),
          partyType: spec.party,
          party: String(invoice[spec.party]),
          partyAccount: String(invoice[spec.accountField]),
        });
      if (left.difference)
        advances.push({
          ...left,
          entryId: String(row.referenceName),
          referenceType: spec.type,
          referenceName: String(invoice.id),
          partyType: spec.party,
          party: String(invoice[spec.party]),
          partyAccount: String(invoice[spec.accountField]),
        });
      continue;
    }
    const { exchangeGainLoss, revalued, currency } = await allocateToReference(
      tx,
      posting,
      {
        paymentEntryId: String(row.referenceName),
        referenceType: spec.type,
        referenceName: String(invoice.id),
        amount: numberOf(row.allocatedAmount),
        precision,
        orderRow: await orderOfRow(tx, text(row.referenceRow), orders),
        details: {
          totalAmount: total,
          outstandingAmount: total,
          dueDate: dateText(invoice.dueDate),
          billNo: text(invoice.billNo),
          account: text(invoice[spec.accountField]),
          accountType: spec.accountType,
          postingDate: dateText(invoice.postingDate),
          exchangeRate:
            booking?.parts.find(
              (part) =>
                part.key ===
                advanceKey(
                  row.referenceType,
                  row.referenceName,
                  row.referenceRow,
                ),
            )?.rate ?? invoiceRate,
        },
      },
    );
    if (exchangeGainLoss) differing.add(String(row.referenceName));
    if (revalued && currency)
      moves.push({
        amount: revalued,
        currency,
        costCenter: null,
        project: null,
        sourceType: 'paymentEntry',
        sourceName: String(row.referenceName),
        referenceType: spec.type,
        referenceName: String(invoice.id),
        partyType: spec.party,
        party: String(invoice[spec.party]),
        partyAccount: String(invoice[spec.accountField]),
      });
  }
  // The order no longer has that money paid ahead: its figure is read again from the advance ledger just rebuilt.
  for (const [id, type] of orders)
    await tx.query
      .updateTable(type === 'salesOrder' ? 'salesOrders' : 'purchaseOrders')
      .set({ advancePaid: await advancePaidOf(tx, type, id) })
      .where('id', '=', id)
      .execute();
  return { payments: [...differing], advances, moves };
}

/** The order a reference row names, noted in `orders`; the row's id comes back when it does. */
async function orderOfRow(
  tx: DatabaseConnection,
  rowId: string | null,
  orders: Map<string, 'salesOrder' | 'purchaseOrder'>,
): Promise<string | null> {
  if (!rowId) return null;
  const row = await tx.query
    .selectFrom(PAYMENT_LINE_TABLES.references)
    .select(['referenceDoctype', 'referenceName'])
    .where('id', '=', rowId)
    .executeTakeFirst<Row>();
  const type = row?.referenceDoctype;
  if (!row || (type !== 'purchaseOrder' && type !== 'salesOrder')) return null;
  orders.set(String(row.referenceName), type);
  return rowId;
}

/**
 * An invoice was cancelled: the payments allocated to it let go (the setting `unlinkPaymentOnCancellationOfInvoice`, on by
 * default), or the invoice refuses to be cancelled while an approved payment names it (`check_if_advance_entry_modified`,
 * `unlink_payments_on_invoice_cancel`: "Cancel the payment first").
 */
export async function releasePayments(
  tx: DatabaseConnection,
  posting: PostingService,
  spec: InvoiceSpec,
  invoiceId: string,
  options: { readonly unlink: boolean; readonly precision: number },
): Promise<void> {
  // An invoice booked at the rate of its advances cannot be let go of by cancelling the payment first (that is refused,
  // `forgetAdvanceRows`), so cancelling the invoice always lets its payments go.
  const atAdvanceRate = Boolean(
    (await advanceRateBookingOf(tx, spec, invoiceId))?.parts.length,
  );
  if (!options.unlink && !atAdvanceRate) {
    const named = await tx.query
      .selectFrom(PAYMENT_LINE_TABLES.references)
      .select(['documentId'])
      .where('referenceDoctype', '=', spec.type)
      .where('referenceName', '=', invoiceId)
      .execute<Row>();
    if (named.length) {
      const owners = await tx.query
        .selectFrom(PAYMENT_COLLECTION)
        .select(['id'])
        .where(
          'id',
          'in',
          named.map((row) => String(row.documentId)),
        )
        .where('status', '=', 'approved')
        .execute<Row>();
      if (owners.length)
        refuse(
          'ACCOUNTING_PE_INVOICE_HAS_PAYMENTS',
          'The invoice is paid by an approved payment: cancel the payment first.',
          undefined,
          { payments: owners.map((row) => String(row.id)) },
        );
    }
    return;
  }
  await releaseReference(tx, posting, {
    referenceType: spec.type,
    referenceName: invoiceId,
    precision: options.precision,
  });
}

/**
 * A payment was cancelled: the invoices that took it as an advance forget it (`delink_advance_entry_references`), and their
 * total advance is read again. What they owe is the payment ledger's, already read back.
 */
export async function forgetCancelledPayment(
  tx: DatabaseConnection,
  paymentId: string,
  referenceType: 'paymentEntry' | 'journalEntry' = PAYMENT_TYPE,
): Promise<void> {
  await forgetAdvanceRows(tx, { referenceType, referenceName: paymentId });
}

/**
 * The advance rows of invoices that name a payment or a journal entry are deleted, and the total advance of each invoice is read
 * again. `invoiceType` and `invoiceId` limit it to one invoice (`remove_ref_from_advance_section`, an unreconcile).
 */
export async function forgetAdvanceRows(
  tx: DatabaseConnection,
  input: {
    readonly referenceType: string;
    readonly referenceName: string;
    readonly invoiceType?: string;
    readonly invoiceId?: string;
  },
): Promise<void> {
  for (const spec of INVOICE_SPECS) {
    if (input.invoiceType && spec.type !== input.invoiceType) continue;
    const found = tx.query
      .selectFrom(spec.lineTables.advances)
      .selectAll()
      .where('referenceType', '=', input.referenceType)
      .where('referenceName', '=', input.referenceName);
    const rows = await (
      input.invoiceId ? found.where('documentId', '=', input.invoiceId) : found
    ).execute<Row>();
    if (!rows.length) continue;
    // Cancelling a payment or unreconciling it would leave the invoice's ledger at the rate of money it no longer holds.
    const going = new Set(
      rows.map((row) =>
        advanceKey(row.referenceType, row.referenceName, row.referenceRow),
      ),
    );
    for (const documentId of new Set(
      rows.map((row) => String(row.documentId)),
    )) {
      const invoice = await storedInvoice(tx, spec, documentId);
      if (invoice?.status !== 'approved') continue;
      const booked = await advanceRateBookingOf(tx, spec, documentId);
      if (booked?.parts.some((part) => going.has(part.key)))
        refuse(
          'ACCOUNTING_PE_ADVANCE_RATE_BOOKED',
          `The invoice ${text(invoice.number) ?? documentId} is booked at the rate of this advance: cancel the invoice first.`,
          undefined,
          { invoice: documentId, number: text(invoice.number) },
        );
    }
    await tx.query
      .deleteFrom(spec.lineTables.advances)
      .where(
        'id',
        'in',
        rows.map((row) => String(row.id)),
      )
      .execute();
    for (const documentId of new Set(
      rows.map((row) => String(row.documentId)),
    )) {
      const left = await tx.query
        .selectFrom(spec.lineTables.advances)
        .select(['allocatedAmount'])
        .where('documentId', '=', documentId)
        .execute<Row>();
      const invoice = await storedInvoice(tx, spec, documentId);
      if (!invoice) continue;
      await tx.query
        .updateTable(spec.collection)
        .set({
          totalAdvance: left.reduce(
            (sum, row) => sum + numberOf(row.allocatedAmount),
            0,
          ),
        })
        .where('id', '=', documentId)
        .execute();
    }
  }
}
