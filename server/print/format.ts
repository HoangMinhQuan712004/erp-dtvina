import { moneyInWords } from '@erp2/accounting-calc';

import type { PrintLanguage } from './language.js';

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

const ONES = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen',
];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const SCALES = ['', 'thousand', 'million', 'billion', 'trillion'];

function belowThousand(value: number): string {
  const parts: string[] = [];
  const hundreds = Math.floor(value / 100);
  const rest = value % 100;
  if (hundreds) parts.push(`${ONES[hundreds]} hundred`);
  if (rest) {
    parts.push(
      rest < 20
        ? ONES[rest]
        : `${TENS[Math.floor(rest / 10)]}${rest % 10 ? `-${ONES[rest % 10]}` : ''}`,
    );
  }
  return parts.join(' ');
}

/** A whole number in English words (`1250000` is "one million two hundred fifty thousand"). */
export function englishWords(value: number): string {
  if (value === 0) return ONES[0];
  const parts: string[] = [];
  let rest = Math.floor(value);
  for (let scale = 0; rest > 0 && scale < SCALES.length; scale += 1) {
    const group = rest % 1000;
    if (group) parts.unshift(`${belowThousand(group)}${SCALES[scale] ? ` ${SCALES[scale]}` : ''}`);
    rest = Math.floor(rest / 1000);
  }
  return parts.join(' ');
}

/**
 * The amount in words in the language of the print: Vietnamese `Một triệu hai trăm nghìn đồng chẵn`, English `VND One million two
 * hundred thousand only` (the form of `money_in_words`); empty when there is no amount, and in a language that has no words (the
 * template hides the line).
 */
export function wordsText(
  value: unknown,
  currency: string,
  language: PrintLanguage = 'vi-VN',
): string {
  if (value === null || value === undefined || value === '') return '';
  const number = Number(value);
  if (!Number.isFinite(number)) return '';
  if (language === 'vi-VN') return moneyInWords(number, currency || 'VND');
  if (language === 'en-US') {
    const absolute = Math.abs(number);
    const whole = Math.floor(absolute);
    const cents = Math.round((absolute - whole) * 100);
    const words = englishWords(whole);
    const tail = cents ? ` and ${englishWords(cents)} cents` : '';
    const sentence = `${words}${tail}`;
    return `${number < 0 ? 'Minus ' : ''}${currency || 'VND'} ${sentence.charAt(0).toUpperCase()}${sentence.slice(1)} only`;
  }
  return '';
}
