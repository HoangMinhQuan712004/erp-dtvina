import type { InvoiceStatus } from './invoice-types.js';

/**
 * The payment status of an invoice (`status` of ERPNext; hoa-don.md 2.5): `sales_invoice/services/status.py:35-67` and
 * `purchase_invoice.py:975-1008`, in the order they test. Pure: the caller reads the invoice and passes what is stored, and a
 * test checks every branch without a database.
 *
 * erp2's own `status` of the document is the approval step (draft, review, returned, approved, cancelled); this is the second
 * state, `paymentStatus`.
 */

export interface ScheduleStatusRow {
  readonly dueDate: string | null;
  readonly paymentAmount: number;
}

export interface InvoiceStatusInput {
  readonly kind: 'sales' | 'purchase';
  /** The document's approval step. */
  readonly lifecycle: string;
  readonly isReturn: boolean;
  /** The amount still owed, read back from the payment ledger. */
  readonly outstanding: number;
  /** `rounded_total`, or `grand_total` when the rounded total is off or zero. */
  readonly total: number;
  readonly dueDate: string | null;
  readonly schedule: readonly ScheduleStatusRow[];
  /** An approved invoice of the other direction (a return) names this one. */
  readonly hasApprovedReturn: boolean;
  /** `YYYY-MM-DD` in the company's calendar. */
  readonly today: string;
}

/**
 * Whether an unpaid invoice has fallen due (`status.py:96`): with no schedule its `due_date` is before today; with one, what has
 * been paid (total less outstanding) is less than the rows already due.
 */
export function isOverdue(input: InvoiceStatusInput): boolean {
  if (!(input.outstanding > 0)) return false;
  if (!input.schedule.length)
    return Boolean(input.dueDate && input.dueDate < input.today);
  const due = input.schedule
    .filter((row) => row.dueDate && row.dueDate < input.today)
    .reduce((sum, row) => sum + row.paymentAmount, 0);
  return input.total - input.outstanding < due;
}

export function invoiceStatus(input: InvoiceStatusInput): InvoiceStatus {
  if (input.lifecycle === 'cancelled') return 'cancelled';
  if (input.lifecycle !== 'approved') return 'draft';
  if (isOverdue(input)) return 'overdue';
  if (input.outstanding > 0 && input.outstanding < input.total)
    return 'partlyPaid';
  if (input.outstanding > 0 && (!input.dueDate || input.dueDate >= input.today))
    return 'unpaid';
  if (!input.isReturn && input.hasApprovedReturn && input.outstanding <= 0)
    return input.kind === 'sales' ? 'creditNoteIssued' : 'debitNoteIssued';
  if (input.isReturn) return 'return';
  if (input.outstanding <= 0) return 'paid';
  return 'submitted';
}

export interface ScheduleRowAmounts {
  readonly paymentAmount: number;
  readonly dueDate: string | null;
}

/**
 * `sync_payment_schedule_outstanding` (accounts/utils.py:2266): what has been paid of the invoice (what the rows add up to less
 * what is still owed) settles the rows from the earliest due date, so a payment clears the oldest term first and a cancelled one
 * reopens the latest first. Returns the settled and the outstanding amount of each row, in the order given.
 */
export function settleSchedule(
  rows: readonly ScheduleRowAmounts[],
  outstanding: number,
  round: (value: number) => number,
): { readonly paid: number; readonly outstanding: number }[] {
  const total = rows.reduce((sum, row) => sum + row.paymentAmount, 0);
  let remaining = Math.max(0, round(total - Math.max(0, outstanding)));
  const order = rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const left = a.row.dueDate ?? '9999-12-31';
      const right = b.row.dueDate ?? '9999-12-31';
      return left === right ? a.index - b.index : left < right ? -1 : 1;
    });
  const out = rows.map(() => ({ paid: 0, outstanding: 0 }));
  for (const { row, index } of order) {
    const paid = Math.min(row.paymentAmount, remaining);
    remaining = round(remaining - paid);
    out[index] = {
      paid: round(paid),
      outstanding: round(row.paymentAmount - paid),
    };
  }
  return out;
}
