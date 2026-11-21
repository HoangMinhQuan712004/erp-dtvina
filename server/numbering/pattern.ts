/**
 * Numbering patterns (docs/design/numbering.md, "Mẫu số"; build-plan.md, phase 7): parsing, the checks an
 * administrator's pattern must pass, the period a counter belongs to, and the number itself. Pure functions; the
 * service owns the counters.
 */

export type NumberingReset = 'never' | 'year' | 'month' | 'day';
export const NUMBERING_RESETS: readonly NumberingReset[] = [
  'never',
  'year',
  'month',
  'day',
];

/** What a token is given to render: the document's date in the business time zone and its unit. */
export interface NumberingContext {
  readonly year: string;
  readonly month: string;
  readonly day: string;
  readonly unitId: string | null;
}

interface TokenDefinition {
  /** The date parts the token shows, so a reset by that period is safe. */
  readonly shows: readonly ('year' | 'month' | 'day')[];
  /** The counter is separate per unit. */
  readonly perUnit?: boolean;
  readonly render: (context: NumberingContext) => string;
}

/**
 * The substitution codes, an open list: a branch later adds `{CN}` here without touching the rest. `{###…}` (the
 * counter) is not in it; it is the one token every pattern has exactly once.
 */
export const NUMBERING_TOKENS: Record<string, TokenDefinition> = {
  YYYY: { shows: ['year'], render: (c) => c.year },
  YY: { shows: ['year'], render: (c) => c.year.slice(-2) },
  MM: { shows: ['month'], render: (c) => c.month },
  DD: { shows: ['day'], render: (c) => c.day },
  DV: {
    shows: [],
    perUnit: true,
    render: (c) => {
      if (!c.unitId) throw new PatternError('NUMBERING_UNIT_REQUIRED');
      return c.unitId;
    },
  },
};

export type PatternErrorReason =
  | 'PATTERN_INVALID'
  | 'PATTERN_COUNTER'
  | 'PATTERN_TOKEN'
  | 'PATTERN_PREFIX'
  | 'PATTERN_RESET'
  | 'PATTERN_TOO_LONG'
  | 'NUMBERING_UNIT_REQUIRED';

export class PatternError extends Error {
  constructor(
    readonly reason: PatternErrorReason,
    message: string = reason,
  ) {
    super(message);
    this.name = 'PatternError';
  }
}

export type PatternPart =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'token'; readonly name: string }
  | { readonly kind: 'counter'; readonly digits: number };

export interface ParsedPattern {
  readonly parts: readonly PatternPart[];
  /** The fixed text before the first code; every number of the pattern starts with it. */
  readonly prefix: string;
  readonly digits: number;
  readonly perUnit: boolean;
  readonly shows: ReadonlySet<'year' | 'month' | 'day'>;
}

/** Fixed text: letters, digits and `-` `_` `.` `/`, the characters a number is read aloud and typed with. */
const TEXT = /^[A-Za-z0-9._/-]+$/u;
export const MAX_PATTERN = 100;
/** The number column of every document table (`string(64)`). */
export const MAX_NUMBER = 64;
const MAX_DIGITS = 12;

export function parsePattern(pattern: string): ParsedPattern {
  if (!pattern || pattern.length > MAX_PATTERN)
    throw new PatternError(
      'PATTERN_INVALID',
      `A pattern has 1 to ${MAX_PATTERN} characters.`,
    );
  const parts: PatternPart[] = [];
  let rest = pattern;
  while (rest) {
    const open = rest.indexOf('{');
    if (open !== 0) {
      const text = open < 0 ? rest : rest.slice(0, open);
      if (!TEXT.test(text))
        throw new PatternError(
          'PATTERN_INVALID',
          `Fixed text uses letters, digits and - _ . / only: "${text}".`,
        );
      parts.push({ kind: 'text', text });
      rest = open < 0 ? '' : rest.slice(open);
      continue;
    }
    const close = rest.indexOf('}');
    if (close < 0)
      throw new PatternError('PATTERN_INVALID', 'A code is not closed with }.');
    const name = rest.slice(1, close);
    rest = rest.slice(close + 1);
    if (/^#+$/u.test(name)) {
      if (name.length > MAX_DIGITS)
        throw new PatternError(
          'PATTERN_COUNTER',
          `The counter has at most ${MAX_DIGITS} digits.`,
        );
      parts.push({ kind: 'counter', digits: name.length });
    } else if (name in NUMBERING_TOKENS) parts.push({ kind: 'token', name });
    else throw new PatternError('PATTERN_TOKEN', `Unknown code {${name}}.`);
  }
  const counters = parts.filter((part) => part.kind === 'counter');
  if (counters.length !== 1)
    throw new PatternError(
      'PATTERN_COUNTER',
      'A pattern has exactly one counter, such as {####}.',
    );
  const first = parts[0];
  const prefix = first?.kind === 'text' ? first.text : '';
  const tokens = parts.flatMap((part) =>
    part.kind === 'token' ? [NUMBERING_TOKENS[part.name]] : [],
  );
  return {
    parts,
    prefix,
    digits: counters[0].kind === 'counter' ? counters[0].digits : 0,
    perUnit: tokens.some((token) => token.perUnit),
    shows: new Set(tokens.flatMap((token) => token.shows)),
  };
}

/**
 * Checks a pattern with its reset for saving: a reset by a period needs the pattern to show that period (and the
 * larger ones), otherwise a new period would issue the numbers of the last one again.
 */
export function checkPattern(
  pattern: string,
  reset: NumberingReset,
): ParsedPattern {
  const parsed = parsePattern(pattern);
  if (!parsed.prefix)
    throw new PatternError(
      'PATTERN_PREFIX',
      'A pattern starts with fixed text, such as "A-", so two patterns never issue the same number.',
    );
  const needs: Record<NumberingReset, ('year' | 'month' | 'day')[]> = {
    never: [],
    year: ['year'],
    month: ['year', 'month'],
    day: ['year', 'month', 'day'],
  };
  const missing = needs[reset].filter((part) => !parsed.shows.has(part));
  if (missing.length)
    throw new PatternError(
      'PATTERN_RESET',
      `A pattern reset by ${reset} must show the ${missing.join(' and ')}.`,
    );
  // The shortest number it issues; a long unit code or a counter past its width is checked again when numbering.
  const shortest = parsed.parts.reduce(
    (sum, part) =>
      sum +
      (part.kind === 'text'
        ? part.text.length
        : part.kind === 'counter'
          ? part.digits
          : part.name === 'DV'
            ? 1
            : part.name.length),
    0,
  );
  if (shortest > MAX_NUMBER)
    throw new PatternError(
      'PATTERN_TOO_LONG',
      `A number has at most ${MAX_NUMBER} characters.`,
    );
  return parsed;
}

/**
 * Two patterns of one type could issue the same number when the fixed text of one starts the other's (or they are
 * equal). Every number of a pattern starts with its prefix, so prefixes that differ before either ends keep the
 * numbers apart, whatever the codes after them produce.
 */
export function prefixesOverlap(a: string, b: string): boolean {
  return a.startsWith(b) || b.startsWith(a);
}

/** The counter's period: `''`, `2026`, `2026-11` or `2026-11-21`. */
export function periodKey(
  reset: NumberingReset,
  context: NumberingContext,
): string {
  switch (reset) {
    case 'never':
      return '';
    case 'year':
      return context.year;
    case 'month':
      return `${context.year}-${context.month}`;
    case 'day':
      return `${context.year}-${context.month}-${context.day}`;
  }
}

export function renderNumber(
  parsed: ParsedPattern,
  context: NumberingContext,
  value: number,
): string {
  const number = parsed.parts
    .map((part) =>
      part.kind === 'text'
        ? part.text
        : part.kind === 'counter'
          ? String(value).padStart(part.digits, '0')
          : NUMBERING_TOKENS[part.name].render(context),
    )
    .join('');
  if (number.length > MAX_NUMBER)
    throw new PatternError(
      'PATTERN_TOO_LONG',
      `The number ${number} is longer than ${MAX_NUMBER} characters.`,
    );
  return number;
}

/** The document's date parts in the business time zone; a `date` field (`YYYY-MM-DD`) is taken as written. */
export function dateParts(
  value: unknown,
  timeZone: string,
): Omit<NumberingContext, 'unitId'> {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(value))
    return {
      year: value.slice(0, 4),
      month: value.slice(5, 7),
      day: value.slice(8, 10),
    };
  const date =
    value instanceof Date
      ? value
      : typeof value === 'string' || typeof value === 'number'
        ? new Date(value)
        : new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(Number.isNaN(date.getTime()) ? new Date() : date);
  const part = (type: string) =>
    parts.find((entry) => entry.type === type)?.value ?? '';
  return { year: part('year'), month: part('month'), day: part('day') };
}
