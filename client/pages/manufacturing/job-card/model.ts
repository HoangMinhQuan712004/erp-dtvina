/**
 * Phiếu công đoạn on the client (docs/design/san-xuat-fields/dot-4-phieu-cong-doan.md, mock cong-doan-*): the card of one operation of a
 * work order. The server writes the totals, the loss and the state (`job-card.ts`); the screen only starts, pauses and ends the
 * runs ("lượt": a time log) by saving the logs, and shows what the server answers.
 */
import { textOf } from '../../catalogs/form-model.js';

export const JOB_CARD_KEY = 'jobCard';
export const JOB_CARD_PATH = '/manufacturing/job-cards';

type Row = Readonly<Record<string, unknown>>;

/** The logs of a stored card, oldest first. */
export function logsOf(record: Row): readonly Row[] {
  const lines = record.lines as Record<string, readonly Row[]> | undefined;
  return lines?.timeLogs ?? [];
}

/** The run that has begun and not ended: a log with a start and no end. */
export function openLog(record: Row): Row | undefined {
  return logsOf(record).find(
    (log) => textOf(log.fromTime) !== '' && textOf(log.toTime) === '',
  );
}

/** The log rows as `PATCH` takes them (each in its `values`), with `change` applied to the open one and `extra` added. */
export function logsBody(
  record: Row,
  change?: (log: Record<string, unknown>) => Record<string, unknown>,
  extra: readonly Record<string, unknown>[] = [],
): { values: Record<string, unknown> }[] {
  const open = openLog(record);
  return [
    ...logsOf(record).map((log) => {
      const values: Record<string, unknown> = {
        employeeName: textOf(log.employeeName) || null,
        fromTime: textOf(log.fromTime) || null,
        toTime: textOf(log.toTime) || null,
        completedQty: Number(log.completedQty ?? 0) || 0,
      };
      return { values: log === open && change ? change(values) : values };
    }),
    ...extra.map((values) => ({ values })),
  ];
}

/** Whole minutes between two moments; never below zero. */
export function minutesBetween(from: string, to: string): number {
  const span = (Date.parse(to) - Date.parse(from)) / 60000;
  return Number.isFinite(span) ? Math.max(0, Math.round(span)) : 0;
}

/** Whether a card still takes runs: its approval is not done and the work is not completed or cancelled. */
export function takesRuns(record: Row): boolean {
  return (
    textOf(record.status) === 'draft' &&
    !['completed', 'cancelled'].includes(textOf(record.workStatus))
  );
}

/** A run is open or paused: a phone shows the clock and its two buttons. */
export function inRun(record: Row): boolean {
  return (
    takesRuns(record) &&
    (openLog(record) !== undefined || record.isPaused === true)
  );
}

/** Everything the card is for has been written. */
export function allMade(record: Row): boolean {
  return (
    leftOf(record) <= 0 &&
    Number(record.totalCompletedQty ?? 0) + Number(record.processLossQty ?? 0) >
      0
  );
}

/** What the head of a card not yet confirmed says, from the work written on it. */
export function workState(
  record: Row,
): 'notStarted' | 'running' | 'paused' | 'done' {
  if (openLog(record)) return 'running';
  if (record.isPaused === true) return 'paused';
  if (logsOf(record).length === 0) return 'notStarted';
  return allMade(record) ? 'done' : 'running';
}

/**
 * What is left to make on the card: what it is for, less what was made and what is already counted as loss. A card still open
 * makes its "pending" quantity itself in a later run (ERPNext `complete_job_card`: "a later cycle or another job card"); only a
 * closed card has handed it on.
 */
export function leftOf(record: Row): number {
  const left =
    Number(record.forQuantity ?? 0) -
    Number(record.totalCompletedQty ?? 0) -
    Number(record.processLossQty ?? 0) -
    (takesRuns(record) ? 0 : Number(record.pendingQty ?? 0));
  return Math.max(0, Math.round(left * 1e6) / 1e6);
}

/** "1 giờ 42 phút" from minutes. */
export function durationText(
  minutes: number,
  text: (key: string, options?: Record<string, unknown>) => string,
  long?: {
    readonly figure: (value: number) => string;
    readonly days: (value: number) => string;
  },
): string {
  const whole = Math.round(minutes);
  const hours = Math.floor(whole / 60);
  const rest = whole % 60;
  const hoursText = hours > 0 ? text('hours', { count: hours }) : '';
  return [
    long && hours >= 100
      ? `${hoursText.replace(String(hours), long.figure(hours))} (${long.days(Math.ceil(whole / 480))})`
      : hoursText,
    rest > 0 || hours === 0 ? text('minutes', { count: rest }) : '',
  ]
    .filter(Boolean)
    .join(' ');
}
