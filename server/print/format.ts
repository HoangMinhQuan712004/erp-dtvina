import { moneyInWords } from '@erp2/accounting-calc';

/**
 * How a print writes numbers and dates: as people write them in Vietnam (`1.234.567,5`, `29/11/2026`), never the
 * database's form. Every figure a template can name comes twice: the number itself for a formula, and `<name>Text`
 * written for the page.
 */

export const PRINT_TIMEZONE = 'Asia/Ho_Chi_Minh';

const formats = new Map<number, Intl.NumberFormat>();

/** `1234567.5` as `1.234.567,5`; `null`, `undefined` and text that is no number as an empty string. */
export function numberText(value: unknown, digits = 4): string {
  if (value === null || value === undefined || value === '') return '';
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number)) return '';
  let format = formats.get(digits);
  if (!format) {
    format = new Intl.NumberFormat('vi-VN', {
      minimumFractionDigits: 0,
      maximumFractionDigits: digits,
    });
    formats.set(digits, format);
  }
  return format.format(number);
}

/** A figure of a statement: a dash for nothing, the number grouped, a negative one in the form `(1.234)`. */
export function statementText(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  const number = Number(value);
  if (!Number.isFinite(number)) return '';
  if (number === 0) return '-';
  const text = numberText(Math.abs(number), 2);
  return number < 0 ? `(${text})` : text;
}

const pad = (value: number): string => String(value).padStart(2, '0');

export interface DateParts {
  readonly text: string;
  readonly day: string;
  readonly month: string;
  readonly year: string;
  readonly raw: string;
}

/** `2026-11-29` (or a timestamp) as `29/11/2026` and its parts; `undefined` for anything else. */
export function dateParts(value: unknown): DateParts | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  let year: number;
  let month: number;
  let day: number;
  let raw: string;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(value)) {
    year = Number(value.slice(0, 4));
    month = Number(value.slice(5, 7));
    day = Number(value.slice(8, 10));
    raw = value;
  } else {
    const moment = value instanceof Date ? value : new Date(value as string | number);
    if (Number.isNaN(moment.getTime())) return undefined;
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: PRINT_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(moment);
    const get = (type: string) =>
      Number(parts.find((part) => part.type === type)?.value);
    year = get('year');
    month = get('month');
    day = get('day');
    raw = `${year}-${pad(month)}-${pad(day)}`;
  }
  return {
    text: `${pad(day)}/${pad(month)}/${year}`,
    day: pad(day),
    month: pad(month),
    year: String(year),
    raw,
  };
}

/** A moment as `29/11/2026 14:05` in the application's timezone. */
export function dateTimeText(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  const moment = value instanceof Date ? value : new Date(value as string | number);
  if (Number.isNaN(moment.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: PRINT_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(moment);
  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? '';
  return `${get('day')}/${get('month')}/${get('year')} ${get('hour')}:${get('minute')}`;
}

/** The amount in Vietnamese words, `Một triệu hai trăm nghìn đồng chẵn`; empty when there is no amount. */
export function wordsText(value: unknown, currency: string): string {
  if (value === null || value === undefined || value === '') return '';
  const number = Number(value);
  if (!Number.isFinite(number)) return '';
  return moneyInWords(number, currency || 'VND');
}
