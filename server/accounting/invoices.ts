import { assertNotRevalued } from './debt-currency.js';
import { assertReturnCancel } from '../purchasing/return-cancel.js';
import type { DatabaseConnection } from '@nocobase/db';

import { diffFields, type AuditService } from '../audit/service.js';
import { readCompany } from './company.js';
import { AccountingError, type AccountingErrorReason } from './errors.js';
import { refreshDunningsOfInvoices } from './dunning.js';
import { invoicePostingHooks, todayOf } from './invoice-build.js';
import {
  invoiceStatus,
  isOverdue,
  settleSchedule,
  type InvoiceStatusInput,
} from './invoice-status.js';
import { hasApprovedReturn, storedInvoice, type Row } from './invoice-store.js';
import {
  INVOICE_SPECS,
  specOfType,
  type InvoiceSpec,
} from './invoice-types.js';
import type { JournalReferences } from './journal-references.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
import type { PostingPlan } from './posting-types.js';
import { dateText, flag, text } from './records.js';
import { returnedOff } from '../documents/draft-papers.js';

/**
 * What happens to an invoice after it is saved: its payment status and the outstanding amounts of its payment schedule (kept in
 * step with the payment ledger), the daily sweep that turns an unpaid invoice overdue, the hold of a purchase invoice, and what a
 * journal entry line may learn about an invoice (hoa-don.md 2.5, 2.3, `.agents/rules/accounting.md`, "Hoá đơn").
 */

const total = (record: Row): number =>
  numberOf(record.roundedTotal) || numberOf(record.grandTotal);

/** The inputs of `invoiceStatus` read from the stored invoice, its schedule and the returns that name it. */
async function statusInput(
  tx: DatabaseConnection,
  spec: InvoiceSpec,
  record: Row,
  schedule: readonly Row[],
  today: string,
): Promise<InvoiceStatusInput> {
  return {
    kind: spec.kind,
    lifecycle: String(record.status),
    isReturn: flag(record.isReturn),
    outstanding: numberOf(record.outstandingAmount),
    total: total(record),
    returned: await returnedOff(tx, spec.type, String(record.id)),
    dueDate: dateText(record.dueDate),
    schedule: schedule.map((row) => ({
      dueDate: dateText(row.dueDate),
      paymentAmount: numberOf(row.paymentAmount),
    })),
    hasApprovedReturn: await hasApprovedReturn(tx, spec, String(record.id)),
    today,
  };
}

/** What the approved payments allocated to each payment term of an invoice, and the discount they took on it. */
async function termPayments(
  tx: DatabaseConnection,
  spec: InvoiceSpec,
  id: string,
): Promise<Map<string, { allocated: number; discounted: number }>> {
  const refs = await tx.query
    .selectFrom('paymentEntryReferences')
    .select([
      'documentId',
      'paymentTerm',
      'allocatedAmount',
      'paymentTermDiscount',
    ])
    .where('referenceDoctype', '=', spec.type)
    .where('referenceName', '=', id)
    .execute<Row>();
  const out = new Map<string, { allocated: number; discounted: number }>();
  const named = refs.filter((row) => text(row.paymentTerm));
  if (!named.length) return out;
  const live = new Set(
    (
      await tx.query
        .selectFrom('paymentEntries')
        .select(['id'])
        .where('id', 'in', [
          ...new Set(named.map((row) => String(row.documentId))),
        ])
        .where('status', '=', 'approved')
        .execute<Row>()
    ).map((row) => String(row.id)),
  );
  for (const row of named) {
    if (!live.has(String(row.documentId))) continue;
    const term = String(row.paymentTerm);
    const at = out.get(term) ?? { allocated: 0, discounted: 0 };
    at.allocated += numberOf(row.allocatedAmount);
    at.discounted += numberOf(row.paymentTermDiscount);
    out.set(term, at);
  }
  return out;
}

/**
 * Reads each invoice back: its payment status from the outstanding amount the payment ledger gave it, and the outstanding and
 * paid amounts of its schedule rows from the same figure (`update_voucher_outstanding` calls `set_status` and
 * `update_payment_schedule`, accounts/utils.py). Inside the transaction of whatever changed the ledger.
 */
export async function refreshInvoices(
  tx: DatabaseConnection,
  spec: InvoiceSpec,
  ids: readonly string[],
  today: string = todayOf(),
): Promise<void> {
  if (!ids.length) return;
  const company = await readCompany(tx);
  const precision = precisionOf(company.defaultCurrency);
  const round = (value: number) => roundTo(value, precision);
  for (const id of ids) {
    const record = await storedInvoice(tx, spec, id);
    if (!record) continue;
    const schedule = await tx.query
      .selectFrom(spec.lineTables.paymentSchedule)
      .selectAll()
      .where('documentId', '=', id)
      .orderBy('sort')
      .execute<Row>();
    const approved = record.status === 'approved';
    if (approved && schedule.length) {
      // What approved payments allocated to a term by name, and the early payment discount they took (B7a).
      const terms = await termPayments(tx, spec, id);
      const settled = settleSchedule(
        schedule.map((row) => ({
          paymentAmount: numberOf(row.paymentAmount),
          dueDate: dateText(row.dueDate),
        })),
        numberOf(record.outstandingAmount),
        round,
        schedule.map(
          (row) => terms.get(text(row.paymentTerm) ?? '')?.allocated ?? 0,
        ),
      );
      for (const [index, row] of schedule.entries()) {
        const next = settled[index];
        const discounted = round(
          terms.get(text(row.paymentTerm) ?? '')?.discounted ?? 0,
        );
        // A discount settles the term without being paid: paid is what settled less what was forgiven.
        const paid = round(Math.max(0, next.paid - discounted));
        if (
          numberOf(row.outstanding) === next.outstanding &&
          numberOf(row.paidAmount) === paid &&
          numberOf(row.discountedAmount) === discounted
        )
          continue;
        await tx.query
          .updateTable(spec.lineTables.paymentSchedule)
          .set({
            outstanding: next.outstanding,
            baseOutstanding: next.outstanding,
            paidAmount: paid,
            basePaidAmount: paid,
            discountedAmount: discounted,
          })
          .where('id', '=', String(row.id))
          .execute();
        row.outstanding = next.outstanding;
      }
    }
    const status = invoiceStatus(
      await statusInput(tx, spec, record, schedule, today),
    );
    if (record.paymentStatus !== status)
      await tx.query
        .updateTable(spec.collection)
        .set({ paymentStatus: status })
        .where('id', '=', id)
        .execute();
    // `refresh_subscription_status` (B14): the invoice a subscription made changed, so the subscription's status is read again.
    const subscription = text(record.subscription);
    if (subscription && subscriptionRefresh)
      await subscriptionRefresh(tx, subscription, today);
  }
}

type SubscriptionRefresh = (
  tx: DatabaseConnection,
  subscription: string,
  today: string,
) => Promise<void>;
let subscriptionRefresh: SubscriptionRefresh | null = null;
/** Registered by the subscription service (a late binding: the service reads invoices, so it must not be imported here). */
export function setSubscriptionRefresh(hook: SubscriptionRefresh | null): void {
  subscriptionRefresh = hook;
}

/** `afterOutstanding` of the accounting definition: the ledger changed these invoices' outstanding amount. */
export const afterOutstandingOf =
  (spec: InvoiceSpec) =>
  async (tx: DatabaseConnection, ids: readonly string[]): Promise<void> => {
    await refreshInvoices(tx, spec, ids);
    // B13: a sales invoice's notices are read again (utils.py `update_voucher_outstanding` calls `update_linked_dunnings`).
    if (spec.kind === 'sales') await refreshDunningsOfInvoices(tx, ids);
  };

/**
 * `afterStep` of the accounting definition: the invoice was approved or cancelled. Its own status is read back (also when it
 * posted nothing), and the invoice a return names is read again, since it may now be "Credit Note Issued" (sales_invoice.py 531
 * to 533, purchase_invoice.py 772 to 774).
 */
export const afterStepOf =
  (spec: InvoiceSpec) =>
  async (
    tx: DatabaseConnection,
    step: {
      readonly id: string;
      readonly cancelling: boolean;
      readonly actorId?: string | null;
      readonly plan?: PostingPlan | undefined;
    },
  ): Promise<void> => {
    const record = await storedInvoice(tx, spec, step.id);
    if (!record) return;
    if (step.cancelling) await assertNotRevalued(tx, spec.type, step.id);
    if (step.cancelling && spec.kind === 'purchase')
      await assertReturnCancel(tx, record);
    // The payments the invoice takes or lets go of (B7a): before its status is read, so the status sees them.
    for (const hook of invoicePostingHooks())
      if (step.cancelling)
        await hook.afterCancel?.(tx, record, spec, {
          actorId: step.actorId ?? null,
          plan: step.plan,
        });
      else
        await hook.afterPost?.(tx, record, spec, {
          actorId: step.actorId ?? null,
          plan: step.plan,
        });
    await refreshInvoices(tx, spec, [step.id]);
    const against = text(record.returnAgainst);
    if (flag(record.isReturn) && against)
      await refreshInvoices(tx, spec, [against]);
  };

export interface OverdueSweepResult {
  readonly checked: number;
  readonly changed: number;
}

/**
 * `update_invoice_status` (accounts_controller.py:1915): every day, an approved invoice that is Unpaid or Partly Paid and has fallen
 * due (with no schedule, its due date has passed; with one, what was paid is less than the rows already due) becomes Overdue.
 * The candidates are the invoices with a due date or a schedule row before today; each is read back through `refreshInvoices`.
 */
export async function sweepOverdue(
  tx: DatabaseConnection,
  today: string = todayOf(),
): Promise<OverdueSweepResult> {
  let checked = 0;
  let changed = 0;
  for (const spec of INVOICE_SPECS) {
    const due = await tx.query
      .selectFrom(spec.collection)
      .select(['id'])
      .where('status', '=', 'approved')
      .where('paymentStatus', 'in', ['unpaid', 'partlyPaid'])
      .where('dueDate', '<', today)
      .execute<Row>();
    const scheduled = await tx.query
      .selectFrom(spec.lineTables.paymentSchedule)
      .select(['documentId'])
      .where('dueDate', '<', today)
      .where('outstanding', '>', 0)
      .execute<Row>();
    const ids = new Set<string>(due.map((row) => String(row.id)));
    for (const row of scheduled) ids.add(String(row.documentId));
    for (const id of ids) {
      const record = await storedInvoice(tx, spec, id);
      if (
        !record ||
        record.status !== 'approved' ||
        !['unpaid', 'partlyPaid'].includes(String(record.paymentStatus))
      )
        continue;
      checked += 1;
      const schedule = await tx.query
        .selectFrom(spec.lineTables.paymentSchedule)
        .selectAll()
        .where('documentId', '=', id)
        .execute<Row>();
      if (!isOverdue(await statusInput(tx, spec, record, schedule, today)))
        continue;
      await tx.query
        .updateTable(spec.collection)
        .set({ paymentStatus: 'overdue' })
        .where('id', '=', id)
        .execute();
      changed += 1;
    }
  }
  return { checked, changed };
}

export interface HoldInput {
  readonly onHold: boolean;
  readonly releaseDate?: string | null;
  readonly holdComment?: string | null;
  /** `change_release_date`: the invoice is on hold already; only the date moves and the reason stays. */
  readonly changeRelease?: boolean;
}

/**
 * `block_invoice` and `unblock_invoice` (purchase_invoice.py): an approved purchase invoice that is not a return is held back
 * from payment until a later day. The invoice itself is not editable once approved, so the hold is its own write.
 */
export async function setPurchaseHold(
  tx: DatabaseConnection,
  id: string,
  input: HoldInput,
  today: string = todayOf(),
  audit?: Pick<AuditService, 'record'>,
): Promise<void> {
  const spec = INVOICE_SPECS.find((item) => item.kind === 'purchase');
  if (!spec) return;
  const refuse = (name: string, message: string, field: string): never => {
    throw new AccountingError(
      `ACCOUNTING_PI_${name}` as AccountingErrorReason,
      message,
      field,
    );
  };
  const record = await storedInvoice(tx, spec, id);
  if (!record)
    throw new AccountingError(
      'ACCOUNTING_PI_HOLD_NOT_APPROVED',
      'The purchase invoice does not exist.',
      'onHold',
    );
  if (input.onHold) {
    if (flag(record.isReturn))
      refuse('HOLD_RETURN', 'A return cannot be put on hold.', 'onHold');
    if (record.status !== 'approved')
      refuse(
        'HOLD_NOT_APPROVED',
        'An invoice can be put on hold once it is approved.',
        'onHold',
      );
    if (!(numberOf(record.outstandingAmount) > 0))
      refuse(
        'HOLD_NO_OUTSTANDING',
        'Nothing is owed on this invoice, so there is nothing to hold.',
        'onHold',
      );
    if (input.changeRelease && !flag(record.onHold))
      refuse(
        'HOLD_NOT_HELD',
        'The invoice is not on hold. Put it on hold to change the release date.',
        'onHold',
      );
    const release = input.releaseDate ?? null;
    if (release && release <= today)
      refuse(
        'HOLD_RELEASE_DATE',
        'The release date must be after today.',
        'releaseDate',
      );
    const after = {
      onHold: true,
      releaseDate: release,
      holdComment: input.changeRelease
        ? text(record.holdComment) || null
        : (input.holdComment ?? null),
    };
    await tx.query
      .updateTable(spec.collection)
      .set(after)
      .where('id', '=', id)
      .execute();
    await recordHold(tx, audit, id, record, after);
    return;
  }
  const after = { onHold: false, releaseDate: null, holdComment: null };
  await tx.query
    .updateTable(spec.collection)
    .set(after)
    .where('id', '=', id)
    .execute();
  await recordHold(tx, audit, id, record, after);
}

/**
 * The hold and its release are actions on an audited document, so each leaves a row in the same transaction (audit.md): the
 * person and the time are the row's own; the date it is held until and the reason are its details, which the record's Nhật ký
 * tab reads as "đã giữ thanh toán tới ngày … , lý do: …" (`accounting.invoiceHold`) or "đã bỏ giữ thanh toán"
 * (`accounting.invoiceRelease`, with what the hold said before). The changed fields come along, so the audit page shows the
 * same change as a field change.
 */
async function recordHold(
  tx: DatabaseConnection,
  audit: Pick<AuditService, 'record'> | undefined,
  id: string,
  record: Row,
  after: {
    readonly onHold: boolean;
    readonly releaseDate: string | null;
    readonly holdComment: string | null;
  },
): Promise<void> {
  const before = {
    onHold: flag(record.onHold),
    releaseDate: dateText(record.releaseDate) || null,
    holdComment: text(record.holdComment) || null,
  };
  const fields = diffFields(before, after);
  if (!Object.keys(fields).length) return;
  const holding = after.onHold;
  // A release says what was being held until, and why: the reader of the log needs it more than the empty "after".
  const named = holding ? after : before;
  await audit?.record(tx, {
    category: 'data',
    action: holding ? 'accounting.invoiceHold' : 'accounting.invoiceRelease',
    objectType: 'purchaseInvoice',
    objectId: id,
    objectLabel: text(record.number) || undefined,
    changes: {
      fields,
      details: {
        releaseDate: named.releaseDate,
        reason: named.holdComment,
      },
    },
  });
}

/**
 * Lets a journal entry line name an invoice (`reference_type` salesInvoice or purchaseInvoice): the entry's rules ask what the
 * invoice is (hoa-don.md, journal-references.ts). A purchase invoice on hold is blocked until its release date, or for good when
 * it has none.
 */
export function registerInvoiceReferences(
  references: JournalReferences,
): () => void {
  const releases = INVOICE_SPECS.map((spec) =>
    references.register(spec.type, {
      async read(tx, id) {
        const record = await storedInvoice(tx, spec, id);
        if (!record) return null;
        const held = spec.kind === 'purchase' && flag(record.onHold);
        return {
          kind: 'invoice',
          number: text(record.number),
          approved: record.status === 'approved',
          party: text(record[spec.party]),
          partyAccount: text(record[spec.accountField]),
          outstanding: numberOf(record.outstandingAmount),
          blockedUntil: held
            ? (dateText(record.releaseDate) ?? '9999-12-31')
            : null,
        };
      },
    }),
  );
  return () => {
    for (const release of releases) release();
  };
}

export { specOfType };
