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
} as const;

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
  paymentEntry: ['phiếu thu', 'phiếu chi', 'thu tiền', 'chi tiền', 'chuyển nội bộ'],
  journalEntry: ['phiếu kế toán', 'bút toán'],
};
