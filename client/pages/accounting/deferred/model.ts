/** What the deferral screens read from the server (B19): the document type and the runs of the run log. Pure, so the tests hold it. */

export const PROCESS_DEFERRED_TYPE = 'processDeferredAccounting';

/** A row a run could not book (`deferredRuns/:id` `errors`): the invoice by its number, the row, the period and why. */
export interface RunError {
  readonly voucher: string;
  readonly lineId: string;
  /** `2026-01-01..2026-01-31`. */
  readonly period: string;
  readonly reason: string;
  readonly message: string;
}

/** A period a run booked, with the invoice's number and the row's item (`deferredRuns/:id` `bookings`). */
export interface RunBooking {
  readonly voucherType: 'salesInvoice' | 'purchaseInvoice';
  readonly voucherId: string;
  readonly voucherNumber: string | null;
  readonly itemName: string | null;
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly bookedOn: string;
  readonly amount: number;
  readonly journalEntryId: string | null;
  readonly mode: string;
}

export const RUN_STATUSES = [
  'pending',
  'running',
  'done',
  'partial',
  'failed',
  'cancelled',
] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

/** One run of the deferral job, as the list and the document's result block read it. */
export interface Run {
  readonly id: string;
  /** `auto` (the hourly job), `manual` (a document made by a person) or `sweep` ("Chạy ngay"). */
  readonly source: string;
  readonly type: 'income' | 'expense';
  readonly startDate: string;
  readonly endDate: string;
  readonly processId: string | null;
  readonly status: RunStatus;
  readonly booked: number;
  readonly errors: readonly RunError[];
  readonly notes: string | null;
  readonly startedAt: string;
  readonly finishedAt: string | null;
}

export interface RunDetail extends Run {
  readonly bookings: readonly RunBooking[];
}

/** The tone a run's state is drawn in: done is green, left-over rows amber, a failed run red, the rest neutral. */
export function runTone(
  status: string,
): 'success' | 'warning' | 'danger' | 'info' | 'neutral' {
  if (status === 'done') return 'success';
  if (status === 'partial') return 'warning';
  if (status === 'failed') return 'danger';
  if (status === 'running' || status === 'pending') return 'info';
  return 'neutral';
}

/** `2026-01-01..2026-01-31` into its two days; a text that is not one gives empty days. */
export function splitPeriod(period: string): readonly [string, string] {
  const at = period.indexOf('..');
  return at < 0 ? ['', ''] : [period.slice(0, at), period.slice(at + 2)];
}

/** The month a stretch of days names, when it is a whole month (`2026-01-01` to `2026-01-31`): `2026-01`; else empty. */
export function wholeMonth(start: string, end: string): string {
  const match = /^(\d{4})-(\d{2})-01$/u.exec(start);
  if (!match || end.slice(0, 7) !== start.slice(0, 7)) return '';
  const next = new Date(
    Date.UTC(Number(match[1]), Number(match[2]), 0),
  ).getUTCDate();
  return Number(end.slice(8, 10)) === next ? start.slice(0, 7) : '';
}

/** The last month that has ended, `2026-10` when today is in November. */
export function lastEndedMonth(today: string): string {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  return month === 1
    ? `${year - 1}-12`
    : `${year}-${String(month - 1).padStart(2, '0')}`;
}
