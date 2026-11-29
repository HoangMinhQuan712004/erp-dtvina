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
 * The voucher's own state (`gleProcessingStatus`) leads: `failed` and `completed` are final. While it is `inProgress` the job
 * is `queued` until a day has been taken and `running` after.
 */
export function taskStatus(
  voucher: string,
  progress: ClosingProgress | undefined,
): TaskProgressStatus {
  if (voucher === 'failed') return 'failed';
  if (voucher === 'completed') return 'completed';
  if (!progress) return 'queued';
  if (progress.status === 'cancelled') return 'canceled';
  if (progress.total > 0 && progress.done === progress.total)
    return 'completed';
  return progress.days.some((day) => day.status === 'running' || day.status === 'completed')
    ? 'running'
    : 'queued';
}

/** Days that are not done yet, in the order of the job. A failed job lists its paused days first. */
export function unfinishedDays(
  days: readonly ProgressDay[],
): readonly ProgressDay[] {
  const open = days.filter((day) => day.status !== 'completed');
  return [
    ...open.filter((day) => day.status === 'paused'),
    ...open.filter((day) => day.status !== 'paused'),
  ];
}

/** Whether "Chạy tiếp" has anything to do: the voucher failed, or a day is paused. */
export function canResume(
  voucher: string,
  progress: ClosingProgress | undefined,
): boolean {
  return (
    voucher === 'failed' ||
    Boolean(progress?.days.some((day) => day.status === 'paused'))
  );
}

/** The tray of days is shown at most this long; the rest is said as a count, so a year of 730 lines never scrolls. */
export const DAYS_SHOWN = 12;

/** Polling pace while the job runs, in ms; none once it has finished. */
export function pollDelay(status: TaskProgressStatus): number | null {
  return status === 'queued' || status === 'running' ? 3000 : null;
}

/** `YYYY-MM-DD` as `DD/MM/YYYY`. */
export function dayText(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/u.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}
