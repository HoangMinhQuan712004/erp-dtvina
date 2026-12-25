import type { MouseEvent as ReactMouseEvent } from 'react';
import { momentDay } from '#lib/day-text';

/**
 * How a row words its time and its deadline (docs/design/inbox-redo.md, direction A). Pure, so the words are tested
 * without a page: a clock time for today, "Hôm qua 16:20" for yesterday, the date before that; a deadline reads
 * "Hạn hôm nay 17:00", "Hạn 04/12" or "Quá hạn 1 ngày".
 */
type Translate = (key: string, options?: Record<string, unknown>) => string;

const DAY = 86_400_000;

function localDay(time: number): number {
  const date = new Date(time);
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
  ).getTime();
}

function clock(date: Date, language: string): string {
  return date.toLocaleTimeString(language, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/** "04/12": day and month with a slash in every language, as the mockup writes it. */
function shortDate(date: Date): string {
  const two = (value: number): string => String(value).padStart(2, '0');
  return `${two(date.getDate())}/${two(date.getMonth() + 1)}`;
}

/**
 * "09:12" today, "Hôm qua 16:20" yesterday, "02/12 09:12" before, with the year once it is not this year's. A row under
 * its day's own header (`inDayGroup`, owner 2026-12-04: "HÔM QUA" then "Hôm qua 07:33") says only the clock.
 */
export function rowTime(
  at: string,
  now: number,
  language: string,
  t: Translate,
  inDayGroup = false,
): string {
  const date = new Date(at);
  if (inDayGroup) return clock(date, language);
  const days = Math.round((localDay(now) - localDay(date.getTime())) / DAY);
  if (days <= 0) return clock(date, language);
  if (days === 1)
    return t('inboxPage.row.yesterdayAt', { time: clock(date, language) });
  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  const day = sameYear ? shortDate(date) : momentDay(date);
  return `${day} ${clock(date, language)}`;
}

export interface DueWords {
  readonly text: string;
  readonly overdue: boolean;
}

/** The deadline chip: nothing without a deadline. `overdue` is the server's word (the sweep's clock), not ours. */
export function dueWords(
  dueAt: string | null,
  overdue: boolean,
  now: number,
  language: string,
  t: Translate,
): DueWords | null {
  if (!dueAt)
    return overdue ? { text: t('inboxPage.row.overdue'), overdue } : null;
  const due = new Date(dueAt);
  const late = Math.floor((now - due.getTime()) / DAY);
  if (overdue)
    return {
      text:
        late >= 1
          ? t('inboxPage.row.overdueDays', { count: late })
          : t('inboxPage.row.overdue'),
      overdue: true,
    };
  const days = Math.round((localDay(due.getTime()) - localDay(now)) / DAY);
  if (days === 0)
    return {
      text: t('inboxPage.row.dueToday', { time: clock(due, language) }),
      overdue: false,
    };
  return {
    text: t('inboxPage.row.due', { when: shortDate(due) }),
    overdue: false,
  };
}

/** One line of a document as the drawer's table shows it. */
export interface LineRow {
  readonly key: string;
  readonly name: string;
  readonly qty: string | null;
  /** The id of the line's unit, for a caller that has the catalog at hand. */
  readonly uom: string | null;
  readonly amount: number | null;
  /** The catalog item the line is for, when it names one: its picture stands beside the name. */
  readonly item?: string;
  /** As the document's own table prints it: the list price beside its discount, else the price. Absent without the price group. */
  readonly rate?: number;
  readonly discount?: number;
}

const NAME_FIELDS = ['itemName', 'description', 'name', 'title'] as const;
const QTY_FIELDS = ['qty', 'quantity', 'requiredQty', 'stockQty'] as const;
const AMOUNT_FIELDS = ['amount', 'netAmount', 'total', 'baseAmount'] as const;

function firstOf(
  row: Readonly<Record<string, unknown>>,
  names: readonly string[],
): string | number | undefined {
  for (const name of names) {
    const value = row[name];
    if (typeof value === 'string' && value !== '') return value;
    if (typeof value === 'number') return value;
  }
  return undefined;
}

/**
 * The lines of a document for the drawer's table, read from the record the server returns (`lines` by table name):
 * the first table whose rows name something. A table with no rows, or rows that name nothing, gives no lines and the
 * drawer hides the block rather than showing an empty one.
 */
export function readLines(record: unknown): readonly LineRow[] {
  const tables =
    record && typeof record === 'object'
      ? (record as { lines?: Record<string, unknown> }).lines
      : undefined;
  if (!tables || typeof tables !== 'object') return [];
  for (const rows of Object.values(tables)) {
    if (!Array.isArray(rows) || rows.length === 0) continue;
    const mapped: LineRow[] = [];
    for (const [index, raw] of (rows as Record<string, unknown>[]).entries()) {
      const name = firstOf(raw, NAME_FIELDS);
      if (name === undefined) continue;
      const qty = firstOf(raw, QTY_FIELDS);
      const amount = Number(firstOf(raw, AMOUNT_FIELDS));
      const discount = Number(firstOf(raw, ['discountPercentage']) ?? 0);
      const rate = Number(
        (discount > 0 ? firstOf(raw, ['priceListRate']) : undefined) ??
          firstOf(raw, ['rate']),
      );
      mapped.push({
        ...(Number.isFinite(rate) ? { rate } : {}),
        ...(discount > 0 ? { discount } : {}),
        key: typeof raw.id === 'string' ? raw.id : `line-${index}`,
        uom:
          String(
            firstOf(raw, ['uom', 'uomId', 'stockUom', 'stockUomId']) ?? '',
          ) || null,
        name: String(name),
        ...(typeof raw.itemCode === 'string' ? { item: raw.itemCode } : {}),
        qty: qty === undefined ? null : String(Number(qty)),
        amount:
          firstOf(raw, AMOUNT_FIELDS) !== undefined && Number.isFinite(amount)
            ? amount
            : null,
      });
    }
    if (mapped.length > 0) return mapped;
  }
  return [];
}

/** A click the page handles itself: the main button without a modifier (those open a new tab in the browser). */
export function plainClick(event: ReactMouseEvent): boolean {
  return (
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}
