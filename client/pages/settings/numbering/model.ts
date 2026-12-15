import { companyToday } from '#lib/company-day';
import { ApiClientError } from '@nocobase/app-client';

/**
 * System settings › Document numbering (docs/design/numbering.md; storage/ui-workflow/numbering-ui/design.md): the
 * shapes `/api/numbering/*` answers with and the pure helpers the page and its dialogs share.
 */

export const NUMBERING_SETTINGS = {
  type: 'settings',
  id: 'numbering.series',
} as const;

export type NumberingReset = 'never' | 'year' | 'month' | 'day';
export const NUMBERING_RESETS: readonly NumberingReset[] = [
  'never',
  'year',
  'month',
  'day',
];

export type ConditionOp = 'eq' | 'ne' | 'in';
export const CONDITION_OPS: readonly ConditionOp[] = ['eq', 'ne', 'in'];

export interface NumberingCondition {
  readonly field: string;
  readonly op: ConditionOp;
  readonly value: string | number | boolean | null | readonly string[];
}

export interface NumberingTypeSummary {
  readonly type: string;
  readonly kind: 'document' | 'catalog';
  /** A translation key. */
  readonly title: string;
  readonly subsystem: string;
}

export interface NumberingSeries {
  readonly id: string;
  readonly type: string;
  readonly pattern: string;
  readonly conditions: readonly NumberingCondition[];
  readonly sortOrder: number;
  readonly reset: NumberingReset;
  readonly active: boolean;
  readonly isDefault: boolean;
  /** It has issued a number: its pattern and reset are fixed and it is never deleted. */
  readonly used: boolean;
  /** The number it issues next on the date asked about; null when it counts per unit and no unit was named. */
  readonly next: string | null;
  readonly nextValue: number;
  /** `''`, `2026`, `2026-11` or `2026-11-21`. */
  readonly periodKey: string;
  /** Numbers issued in the current period (with {DV}: for the unit asked for, else 0). */
  readonly usedInPeriod: number;
  /** The most the counter can reach (10^digits - 1); null when the pattern has no counter. */
  readonly capacity: number | null;
  /** At least 90% of the capacity is used: the page warns before the counter runs out. */
  readonly nearlyFull: boolean;
  /** The number issued last in this period and when; null while nothing was issued. */
  readonly lastIssued: { readonly number: string; readonly at: string } | null;
}

export interface NumberingTypeState extends NumberingTypeSummary {
  /** Whether a number may be typed by hand now. */
  readonly manualNumber: boolean;
  /** The administrator's choice; null follows the default (documents off, catalogs on). */
  readonly manualSetting: boolean | null;
  readonly series: readonly NumberingSeries[];
}

/** Where the page keeps its state in the URL. */
export const PARAM = {
  type: 'type',
  search: 'q',
  date: 'date',
  unit: 'unit',
  /** The pattern a new one replaces ("Đổi mẫu số"). */
  replace: 'replace',
  /** "Chứng từ / Danh mục": absent for documents, `catalog` for catalogs. */
  kind: 'kind',
} as const;

/** What the filter of the page reads from a type (docs/design/vong-3-day-dan.md): one value or a list of choices. */
export interface NumberingFilterFacts {
  readonly module: string;
  readonly resets: readonly NumberingReset[];
  readonly manual: 'on' | 'off';
  readonly status: readonly NumberingStatus[];
}
export type NumberingStatus =
  'nearlyFull' | 'several' | 'inactive' | 'used' | 'unused';
/** The order the "Tình trạng" choices are listed in. */
export const NUMBERING_STATUS_ORDER: readonly NumberingStatus[] = [
  'nearlyFull',
  'several',
  'inactive',
  'used',
  'unused',
];
/** The order the "Đặt lại" choices are listed in: the rhythm from the longest to none. */
export const NUMBERING_RESET_ORDER: readonly NumberingReset[] = [
  'year',
  'month',
  'day',
  'never',
];

/**
 * The facts the filter tests, from the overview alone. "Đã dùng kỳ này" is the sum over the patterns; a type whose
 * patterns all count per unit has no figure without a unit, so it is neither used nor unused.
 */
export function filterFactsOf(type: NumberingTypeState): NumberingFilterFacts {
  const series = type.series;
  const status: NumberingStatus[] = [];
  if (series.some((item) => item.nearlyFull)) status.push('nearlyFull');
  if (series.length > 1) status.push('several');
  if (series.some((item) => !item.active)) status.push('inactive');
  if (series.some((item) => item.usedInPeriod > 0)) status.push('used');
  else if (
    !series.length ||
    series.some((item) => !countsPerUnit(item.pattern))
  )
    status.push('unused');
  return {
    module: type.subsystem,
    resets: [...new Set(series.map((item) => item.reset))],
    manual: type.manualNumber ? 'on' : 'off',
    status,
  };
}

export const typePath = (type: string): string =>
  `numbering/types/${encodeURIComponent(type)}`;
export const seriesPath = (id: string): string =>
  `numbering/series/${encodeURIComponent(id)}`;

/** The substitution codes an administrator can insert, in the order the editor offers them. */
export const PATTERN_CODES = ['YYYY', 'YY', 'MM', 'DD', 'DV'] as const;
export type PatternCode = (typeof PATTERN_CODES)[number];

export type PatternPart =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'code'; readonly code: string }
  | { readonly kind: 'counter'; readonly digits: number };

/**
 * A pattern split for display: fixed text, codes and the counter. Lenient on purpose: the server checks the pattern
 * (`checkPattern` in `server/numbering/pattern.ts`); an unclosed brace is shown as text.
 */
export function splitPattern(pattern: string): readonly PatternPart[] {
  const parts: PatternPart[] = [];
  const expression = /\{([^{}]*)\}/gu;
  let last = 0;
  for (const match of pattern.matchAll(expression)) {
    if (match.index > last)
      parts.push({ kind: 'text', text: pattern.slice(last, match.index) });
    const name = match[1];
    if (/^#+$/u.test(name))
      parts.push({ kind: 'counter', digits: name.length });
    else parts.push({ kind: 'code', code: name });
    last = match.index + match[0].length;
  }
  if (last < pattern.length)
    parts.push({ kind: 'text', text: pattern.slice(last) });
  return parts;
}

/** The pattern counts separately per unit. */
export const countsPerUnit = (pattern: string): boolean =>
  pattern.includes('{DV}');

/** Today in the company's calendar, `YYYY-MM-DD`. */
export const today = (now?: Date): string => companyToday(now);

/** A condition's value as the editor shows it: a list joined by commas. */
export function valueText(value: NumberingCondition['value']): string {
  if (Array.isArray(value)) return value.join(', ');
  if (value === null || value === undefined) return '';
  return String(value);
}

/** The value the API takes for an operator: `in` a list, the others one value, compared as text by the server. */
export function conditionValue(
  op: ConditionOp,
  text: string,
): NumberingCondition['value'] {
  return op === 'in' ? listOf(text) : text.trim();
}

/** The values of an `in` condition, typed separated by commas. */
export function listOf(text: string): string[] {
  return text
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

/** Refusal reasons the page explains in `numbering.errors.*`. */
export const NUMBERING_REASONS = new Set([
  'NUMBERING_TYPE_NOT_FOUND',
  'NUMBERING_SERIES_NOT_FOUND',
  'NUMBERING_NO_SERIES',
  'NUMBERING_PREFIX_TAKEN',
  'NUMBERING_SERIES_USED',
  'NUMBERING_SERIES_CHANGED',
  'NUMBERING_DEFAULT_LOCKED',
  'NUMBERING_CONDITION_INVALID',
  'NUMBERING_ORDER_INVALID',
  'NUMBERING_NEXT_TOO_LOW',
  'NUMBERING_UNIT_REQUIRED',
  'NUMBERING_EXHAUSTED',
  'MANUAL_NUMBER_DISABLED',
  'NUMBER_TAKEN',
  'PATTERN_INVALID',
  'PATTERN_COUNTER',
  'PATTERN_TOKEN',
  'PATTERN_PREFIX',
  'PATTERN_RESET',
  'PATTERN_TOO_LONG',
]);

/** Which field of a form each refusal belongs under; the others are shown at the top of the form. */
const REASON_FIELDS: Readonly<Record<string, string>> = {
  NUMBERING_PREFIX_TAKEN: 'pattern',
  NUMBERING_SERIES_USED: 'pattern',
  PATTERN_INVALID: 'pattern',
  PATTERN_COUNTER: 'pattern',
  PATTERN_TOKEN: 'pattern',
  PATTERN_PREFIX: 'pattern',
  PATTERN_TOO_LONG: 'pattern',
  // The server names the pattern, but the fix may as well be the reset: shown under the reset, next to both.
  PATTERN_RESET: 'reset',
  NUMBERING_CONDITION_INVALID: 'conditions',
  NUMBERING_NEXT_TOO_LOW: 'next',
  NUMBERING_UNIT_REQUIRED: 'unitId',
};

export interface Refusal {
  readonly reason?: string;
  /** The translation key that explains it. */
  readonly key?: string;
  /** The form field it belongs under, when there is one. */
  readonly field?: string;
}

/** What a failed request means for a form: the explained reason and the field it is shown under. */
export function refusalOf(error: unknown): Refusal {
  if (!(error instanceof ApiClientError)) return {};
  const reason = error.reason;
  if (!reason || !NUMBERING_REASONS.has(reason)) return { reason };
  const payload = (error.payload ?? {}) as {
    error?: { fieldViolations?: readonly { field?: string }[] };
  };
  const named = payload.error?.fieldViolations?.[0]?.field;
  return {
    reason,
    key: `numbering.errors.${reason}`,
    field: REASON_FIELDS[reason] ?? named,
  };
}

/**
 * Other names a person looks a type up by. A receipt and a payment voucher are one type, "Chứng từ thanh toán", told
 * apart by its payment type, so a search for "phiếu thu" has to find it (docs/design/lam-lai-chung-tu.md, mục 3).
 */
export const TYPE_ALIASES: Readonly<Record<string, readonly string[]>> = {
  paymentEntry: [
    'phiếu thu',
    'phiếu chi',
    'thu tiền',
    'chi tiền',
    'chuyển nội bộ',
  ],
  journalEntry: ['phiếu kế toán', 'bút toán'],
};

/**
 * The pieces a pattern is built from in the add and edit drawer (docs/design/lam-lai-5-module.md, "Đánh số chứng từ"):
 * a prefix, the date parts, the unit code and the running number, joined by one separator character.
 */
export interface Pieces {
  readonly prefix: string;
  readonly year: 'none' | 'YYYY' | 'YY';
  readonly month: boolean;
  readonly day: boolean;
  readonly unit: boolean;
  readonly digits: number;
  readonly sep: string;
}

export const SEPARATORS = ['-', '/', '.', ''] as const;
export const COUNTER_DIGITS = [3, 4, 5, 6, 7, 8] as const;

export const DEFAULT_PIECES: Pieces = {
  prefix: '',
  year: 'YYYY',
  month: false,
  day: false,
  unit: false,
  digits: 5,
  sep: '-',
};

/** The pattern text the pieces make: `PT-{YYYY}-{#####}`. */
export function buildPattern(pieces: Pieces): string {
  const parts = [
    pieces.prefix,
    pieces.year === 'none' ? '' : `{${pieces.year}}`,
    pieces.month ? '{MM}' : '',
    pieces.day ? '{DD}' : '',
    pieces.unit ? '{DV}' : '',
  ].filter(Boolean);
  const counter = `{${'#'.repeat(pieces.digits)}}`;
  return parts.length
    ? `${parts.join(pieces.sep)}${pieces.sep}${counter}`
    : counter;
}

const escapeRegExp = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\/]/gu, '\\$&');

/**
 * The pieces of a pattern the builder can make again, or `undefined` for one it cannot (`HX-{YY}{MM}-{###}`): the drawer
 * then opens in "Gõ mẫu" so nothing typed is lost.
 */
export function parsePieces(pattern: string): Pieces | undefined {
  for (const sep of SEPARATORS) {
    const s = escapeRegExp(sep);
    const match = new RegExp(
      `^(.*?)(?:${s}\\{(YYYY|YY)\\})?(?:${s}\\{MM\\})?(?:${s}\\{DD\\})?(?:${s}\\{DV\\})?${s}\\{(#{3,8})\\}$`,
      'u',
    ).exec(pattern);
    if (!match) continue;
    const pieces: Pieces = {
      prefix: match[1] ?? '',
      year: (match[2] as 'YYYY' | 'YY' | undefined) ?? 'none',
      month: pattern.includes(`${sep}{MM}`),
      day: pattern.includes(`${sep}{DD}`),
      unit: pattern.includes(`${sep}{DV}`),
      digits: (match[3] ?? '').length,
      sep,
    };
    if (buildPattern(pieces) === pattern) return pieces;
  }
  return undefined;
}

/** When the counter starts again, as the date parts of the pattern say. */
export function resetOfPieces(pieces: Pieces): NumberingReset {
  if (pieces.day) return 'day';
  if (pieces.month) return 'month';
  return pieces.year === 'none' ? 'never' : 'year';
}

/**
 * A pattern written out for `date` (`YYYY-MM-DD`) at counter 1: the number a person will see first. The unit code is not
 * known here and reads `DV`; the server's preview names it once a unit is chosen.
 */
export function samplePattern(
  pattern: string,
  date: string,
  counter = 1,
): string {
  const [year = '', month = '', day = ''] = date.split('-');
  return pattern
    .replace(/\{YYYY\}/gu, year)
    .replace(/\{YY\}/gu, year.slice(-2))
    .replace(/\{MM\}/gu, month)
    .replace(/\{DD\}/gu, day)
    .replace(/\{DV\}/gu, 'DV')
    .replace(/\{(#+)\}/gu, (_all, hashes: string) =>
      String(counter).padStart(hashes.length, '0'),
    );
}
