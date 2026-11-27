import type { DatabaseConnection } from '@nocobase/db';

import { readCompany } from './company.js';
import { AccountingError, type AccountingErrorReason } from './errors.js';
import { todayOf } from './invoice-build.js';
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
import { dateText, flag, text } from './records.js';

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
    dueDate: dateText(record.dueDate),
    schedule: schedule.map((row) => ({
      dueDate: dateText(row.dueDate),
      paymentAmount: numberOf(row.paymentAmount),
    })),
    hasApprovedReturn: await hasApprovedReturn(tx, spec, String(record.id)),
    today,
  };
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
      const settled = settleSchedule(
        schedule.map((row) => ({
          paymentAmount: numberOf(row.paymentAmount),
          dueDate: dateText(row.dueDate),
        })),
        numberOf(record.outstandingAmount),
        round,
      );
      for (const [index, row] of schedule.entries()) {
        const next = settled[index];
        if (
          numberOf(row.outstanding) === next.outstanding &&
          numberOf(row.paidAmount) === next.paid
        )
          continue;
        await tx.query
          .updateTable(spec.lineTables.paymentSchedule)
          .set({
            outstanding: next.outstanding,
            baseOutstanding: next.outstanding,
            paidAmount: next.paid,
            basePaidAmount: next.paid,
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
  }
}

/** `afterOutstanding` of the accounting definition: the ledger changed these invoices' outstanding amount. */
export const afterOutstandingOf =
  (spec: InvoiceSpec) =>
  (tx: DatabaseConnection, ids: readonly string[]): Promise<void> =>
    refreshInvoices(tx, spec, ids);

/**
 * `afterStep` of the accounting definition: the invoice was approved or cancelled. Its own status is read back (also when it
 * posted nothing), and the invoice a return names is read again, since it may now be "Credit Note Issued" (sales_invoice.py 531
 * to 533, purchase_invoice.py 772 to 774).
 */
export const afterStepOf =
  (spec: InvoiceSpec) =>
  async (
    tx: DatabaseConnection,
    step: { readonly id: string; readonly cancelling: boolean },
  ): Promise<void> => {
    const record = await storedInvoice(tx, spec, step.id);
    if (!record) return;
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
    const release = input.releaseDate ?? null;
    if (release && release <= today)
      refuse(
        'HOLD_RELEASE_DATE',
        'The release date must be after today.',
        'releaseDate',
      );
    await tx.query
      .updateTable(spec.collection)
      .set({
        onHold: true,
        releaseDate: release,
        holdComment: input.holdComment ?? null,
      })
      .where('id', '=', id)
      .execute();
    return;
  }
  await tx.query
    .updateTable(spec.collection)
    .set({ onHold: false, releaseDate: null, holdComment: null })
    .where('id', '=', id)
    .execute();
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
