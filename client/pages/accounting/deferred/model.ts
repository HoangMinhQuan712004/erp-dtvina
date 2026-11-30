/**
 * The schedule of an invoice's deferred rows as the screen reads it (`GET /api/accounting/deferredSchedule`, B19): per row, the
 * periods already booked (the markers) and the periods still planned (what the next runs will book). Pure, so the tests hold it.
 */

export interface BookedPeriod {
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly bookedOn: string;
  readonly amount: number;
  readonly processId: string | null;
  readonly journalEntryId: string | null;
  readonly mode: string;
}

export interface PlannedPeriod {
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly amount: number;
}

export interface ScheduleRow {
  readonly lineId: string;
  readonly itemName: string | null;
  readonly serviceStartDate: string | null;
  readonly serviceEndDate: string | null;
  readonly serviceStopDate: string | null;
  readonly holdingAccount: string | null;
  readonly total: number;
  readonly booked: number;
  readonly remaining: number;
  readonly periods: readonly BookedPeriod[];
  readonly planned: readonly PlannedPeriod[];
}

export interface Schedule {
  readonly rows: readonly ScheduleRow[];
}

/** One line of a row's table: a period that is booked, or one that is still to come. */
export interface PeriodLine {
  readonly key: string;
  readonly start: string;
  readonly end: string;
  readonly amount: number;
  readonly state: 'booked' | 'planned';
  readonly bookedOn: string;
  readonly processId: string | null;
  readonly journalEntryId: string | null;
}

/** The booked periods and the planned ones in the order of time: what was done, then what is to come. */
export function periodLines(row: ScheduleRow): readonly PeriodLine[] {
  return [
    ...row.periods.map(
      (period): PeriodLine => ({
        key: `booked-${period.periodEnd}`,
        start: period.periodStart,
        end: period.periodEnd,
        amount: period.amount,
        state: 'booked',
        bookedOn: period.bookedOn,
        processId: period.processId,
        journalEntryId: period.journalEntryId,
      }),
    ),
    ...row.planned.map(
      (period): PeriodLine => ({
        key: `planned-${period.periodEnd}`,
        start: period.periodStart,
        end: period.periodEnd,
        amount: period.amount,
        state: 'planned',
        bookedOn: '',
        processId: null,
        journalEntryId: null,
      }),
    ),
  ].sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
}

/** Whether the invoice shows the "Lịch phân bổ" tab: it has a deferred row and has been approved (a draft books nothing). */
export const showsSchedule = (
  status: string,
  schedule: Schedule | undefined,
): boolean =>
  (status === 'approved' || status === 'cancelled') &&
  (schedule?.rows.length ?? 0) > 0;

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
