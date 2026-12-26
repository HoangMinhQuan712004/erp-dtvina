/**
 * Lệnh sản xuất on the client (docs/design/san-xuat-fields/dot-2-lenh-san-xuat.md). Figures come from the documents API
 * (`GET /api/documents/workOrder/records/:id`); this file names them and decides what the list and the record say about progress.
 */
import { textOf } from '../../catalogs/form-model.js';

export const WORK_ORDER_KEY = 'workOrder';
export const WORK_ORDER_PATH = '/manufacturing/work-orders';

/** The statuses of an order that is still to be done: ERPNext "Not Started", "In Process" and "Stopped". */
export const OPEN_STATUSES = ['approved', 'active', 'paused'] as const;

/** The open statuses that take papers: an order on hold ("Tạm dừng") offers none until it is resumed. */
export const WORKING_STATUSES = ['approved', 'active'] as const;

/** Today as `yyyy-mm-dd` in the business time zone (the dates of an order are days, not moments). */
export function todayKey(): string {
  return businessDay.format(new Date());
}

// Built once: `toLocaleDateString` builds a new formatter at every call, and these run for every row of a list and at
// every draw of a record (.agents/rules/performance.md).
const businessDay = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Ho_Chi_Minh',
});

const readerDays = new Map<string, Intl.DateTimeFormat>();

function readerDay(language: string): Intl.DateTimeFormat {
  let format = readerDays.get(language);
  if (!format) {
    format = new Intl.DateTimeFormat(language, {
      timeZone: 'UTC',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
    readerDays.set(language, format);
  }
  return format;
}

/** The day "Bắt đầu" shows: that of the first run once there is one, else the planned day. */
export function startDay(record: Readonly<Record<string, unknown>>): string {
  const at = new Date(textOf(record.startedAt) || Number.NaN);
  return Number.isNaN(at.getTime())
    ? textOf(record.plannedStartDate)
    : businessDay.format(at);
}

/** An open order whose expected end day is before today ("Trễ hạn"). */
export function isLate(source: object, today = todayKey()): boolean {
  const record = source as {
    readonly status?: unknown;
    readonly expectedEndDate?: unknown;
  };
  const end = textOf(record.expectedEndDate).slice(0, 10);
  return (
    end !== '' &&
    end < today &&
    (OPEN_STATUSES as readonly string[]).includes(textOf(record.status))
  );
}

/** How many whole days an open order is past its expected end day. */
export function daysLate(source: object, today = todayKey()): number {
  const end = textOf(
    (source as { expectedEndDate?: unknown }).expectedEndDate,
  ).slice(0, 10);
  if (!end) return 0;
  return Math.max(
    0,
    Math.round((Date.parse(today) - Date.parse(end)) / 86_400_000),
  );
}

/** A draft or an order in approval has made nothing yet: the "Đã nhập kho" cell stays empty. */
export function hasStarted(source: object): boolean {
  const status = textOf((source as { status?: unknown }).status);
  return !['draft', 'review', 'returned'].includes(status);
}

/** A stored day (`yyyy-mm-dd`, or a moment) as the reader's date; the day is read as written, with no time-zone shift. */
export function dayText(value: unknown, language: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/u.exec(textOf(value));
  if (!match) return '';
  return readerDay(language).format(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
}

/** Every operation is finished (a later one may have fewer pieces to work, after losses): the goods wait to be received. */
export const operationsDone = (
  record: Readonly<Record<string, unknown>>,
): boolean => {
  const rows =
    (
      record.lines as
        Record<string, readonly Record<string, unknown>[]> | undefined
    )?.operations ?? [];
  return rows.length > 0 && rows.every((row) => row.status === 'completed');
};

/** An order still taking work and made in operations: on a phone it opens for who works it (`worker.tsx`). */
export const worksOnPhone = (
  record: Readonly<Record<string, unknown>>,
  operations: number,
): boolean =>
  operations > 0 &&
  !['review', 'completed', 'closed', 'cancelled'].includes(
    textOf(record.status),
  );

/** A work order of several items keeps their names one a line (searched as one text); shown as "A và 2 mã nữa". */
export function itemsLabel(
  value: unknown,
  t: (key: string, options?: Record<string, unknown>) => string,
): string {
  const names = (typeof value === 'string' ? value : '')
    .split('\n')
    .filter(Boolean);
  return names.length > 1
    ? t('manufacturingScreens.multi.andMore', {
        first: names[0],
        count: names.length - 1,
      })
    : (names[0] ?? '');
}

/** All the names, for the text shown on hover. */
export const itemsTitle = (value: unknown): string | undefined =>
  typeof value === 'string' && value.includes('\n')
    ? value.split('\n').join(', ')
    : undefined;
