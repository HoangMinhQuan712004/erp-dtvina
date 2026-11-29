import type { TaskProgressStatus } from '#components/task-progress';

/**
 * What the progress of a period closing voucher says (`GET accounting/periodClosing/:id/progress`, docs/design/accounting-fields/
 * gd2-so-ky-chieu.md 1.4 and `.js:62-69` of `process_period_closing_voucher`): the days done over all of them, and which days are
 * the ones a person has to look at.
 */
export interface ProgressDay {
  readonly date: string;
  readonly reportType: string;
  readonly parentField: string;
  readonly status: string;
  readonly attempts: number;
}

export interface ClosingProgress {
  readonly status: string;
  readonly done: number;
  readonly total: number;
  readonly days: readonly ProgressDay[];
}

/**
 * What the job is, read from its days (ERPNext's "Books closure progress" counts `Completed` days, and its process has its own
 * `Queued`, `Running`, `Paused`, `Completed`, `Cancelled`). The days are the truth: a voucher that says "done" while a day is
 * paused is not shown as done. Only a voucher marked `failed` is shown as failed (its reason is the voucher's own); only without
 * the days (not read yet, or none) the voucher's state stands.
 */
export type ClosingState = 'queued' | 'running' | 'paused' | 'failed' | 'completed' | 'canceled';

export function closingState(
  voucher: string,
  progress: ClosingProgress | undefined,
): ClosingState {
  if (!progress) {
    if (voucher === 'failed') return 'failed';
    if (voucher === 'completed') return 'completed';
    return 'queued';
  }
  if (progress.status === 'cancelled') return 'canceled';
  if (voucher === 'failed') return 'failed';
  if (progress.days.some((day) => day.status === 'paused')) return 'paused';
  if (progress.total > 0 && progress.done === progress.total) return 'completed';
  return progress.days.some((day) => day.status === 'running' || day.status === 'completed')
    ? 'running'
    : 'queued';
}

/** The state as the shared progress bar knows it: a paused job reads as stopped, with its own word. */
export function taskStatus(
  voucher: string,
  progress: ClosingProgress | undefined,
): TaskProgressStatus {
  const state = closingState(voucher, progress);
  return state === 'paused' ? 'failed' : state;
}

/** One day of the job: the profit-and-loss and the balance-sheet lines of that day, as ERPNext lists them in two tables. */
export interface DayRow {
  readonly date: string;
  readonly parts: readonly ProgressDay[];
  /** The one that matters: paused, else running, else queued, else done. */
  readonly status: string;
  readonly attempts: number;
}

const WORST = ['paused', 'running', 'queued', 'cancelled', 'completed'];

/** The lines of the job as one row per day (the opening balances are a row of their own date), in the order of the job. */
export function dayRows(days: readonly ProgressDay[]): readonly DayRow[] {
  const byDate = new Map<string, ProgressDay[]>();
  for (const day of days) byDate.set(day.date, [...(byDate.get(day.date) ?? []), day]);
  return [...byDate].map(([date, parts]) => ({
    date,
    parts,
    status:
      WORST.find((status) => parts.some((part) => part.status === status)) ?? 'queued',
    attempts: Math.max(...parts.map((part) => part.attempts)),
  }));
}

/** Days that are not done yet, one row each, in the order of the job. Paused days come first. */
export function unfinishedDays(days: readonly ProgressDay[]): readonly DayRow[] {
  const open = dayRows(days).filter((row) => row.status !== 'completed');
  return [
    ...open.filter((row) => row.status === 'paused'),
    ...open.filter((row) => row.status !== 'paused'),
  ];
}

/** Whether "Chạy tiếp" has anything to do: the job is failed or paused. */
export function canResume(
  voucher: string,
  progress: ClosingProgress | undefined,
): boolean {
  const state = closingState(voucher, progress);
  return state === 'failed' || state === 'paused';
}

/** The tray of days (one row a day) is shown at most this long; the rest is said as a count, so a year of 730 lines never scrolls. */
export const DAYS_SHOWN = 12;

/** Polling pace while the job runs, in ms; none once it has finished. */
export function pollDelay(status: TaskProgressStatus): number | null {
  return status === 'queued' || status === 'running' ? 3000 : null;
}

export { dayText } from '#lib/day-text';
