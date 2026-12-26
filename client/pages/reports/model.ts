/**
 * The report pages of the five modules (`.agents/rules/components.md`, "Trang Báo cáo"): what a tab is, and the arithmetic
 * shared by the table, the drawer, the print and the Excel file, so all four show the same figures.
 */
export type Fact = Record<string, string | number | boolean | null>;

export interface ReportData {
  readonly rows: readonly Fact[];
  readonly span: { from: string; to: string } | null;
  readonly before: { from: string; to: string } | null;
  readonly today: string;
  readonly can: { money: boolean; cost: boolean; create: boolean };
  readonly truncated?: boolean;
  readonly options?: Record<string, { id: string; name: string }[]>;
}

export type Value = number | string | null;
/** One drawn row: the facts behind it and the figures worked out from them, keyed by column id. */
export interface Line {
  readonly key: string;
  readonly facts: readonly Fact[];
  readonly first: Fact;
  readonly v: Readonly<Record<string, Value>>;
}

export type Kind =
  | 'name'
  | 'text'
  | 'number'
  | 'money'
  | 'percent'
  | 'change'
  | 'date'
  | 'days'
  | 'doc'
  | 'action'
  | 'status';
export type Tone = 'bad' | 'good' | 'warn' | 'muted' | 'draft';

export interface Column {
  readonly id: string;
  /** Translation key. */
  readonly title: string;
  /** Heading of the group of columns it stands under, already worded. */
  readonly group?: string;
  readonly kind: Kind;
  readonly width?: number;
  /** A narrow column whose heading must still be read whole. */
  readonly minWidth?: number;
  /** Shown on group and total lines. */
  readonly total?: boolean;
  /** Draws a pale bar behind the number, against the largest line. */
  readonly bar?: boolean;
  /** Clicking the figure opens the documents behind it. */
  readonly drill?: boolean;
  readonly pinned?: boolean;
  /** A zero is news here (nothing left in stock), not a blank. */
  readonly zero?: boolean;
  readonly tone?: (line: Line) => Tone | undefined;
  /** Words in place of the value. */
  readonly text?: (line: Line) => string | undefined;
  /** The record the cell opens. */
  readonly link?: (line: Line) => { type: string; id: string } | undefined;
  /** Left out until the person turns it on in the column settings. */
  readonly hidden?: boolean;
  /** May give way when the room is short: cut with "…", whole on hover. */
  readonly spill?: boolean;
  /** Takes whatever room its cell has (the drawer's names). */
  readonly fill?: boolean;
  /** A button: what it says and where it goes. */
  readonly action?: (line: Line) => { label: string; to: string } | undefined;
}

export interface GroupBy {
  readonly id: string;
  /** Translation key. */
  readonly label: string;
  readonly key: (fact: Fact) => string;
  readonly title: (fact: Fact) => string;
  /** Item groups carry a coloured mark, the same one on every page (`from-order/group-tone`). */
  readonly dot?: boolean;
  /** Columns the grouping makes redundant: the heading already says them. */
  readonly hides?: readonly string[];
}

export interface FilterSpec {
  readonly id: string;
  /** Translation key of "all of them". */
  readonly all: string;
  /** The fields of a fact that hold the value and its name; or a list sent by the server (`options`). */
  readonly value: (fact: Fact) => string | null;
  readonly name: (fact: Fact) => string | null;
  /** Read by the server: a change asks again. */
  readonly server?: boolean;
}

export const num = (value: unknown): number =>
  typeof value === 'number' ? value : 0;
export const sum = (
  facts: readonly Fact[],
  field: string,
  when?: (fact: Fact) => boolean,
): number => {
  let total = 0;
  for (const fact of facts) if (!when || when(fact)) total += num(fact[field]);
  return Math.round(total * 1e6) / 1e6;
};
/** The sum of a field, `null` when no fact carries it (nothing to show, not zero). */
export const sumKnown = (
  facts: readonly Fact[],
  field: string,
  when?: (fact: Fact) => boolean,
): number | null =>
  facts.some((fact) => (!when || when(fact)) && typeof fact[field] === 'number')
    ? sum(facts, field, when)
    : null;
/** Quantities add up only in one unit. */
export const sameUom = (facts: readonly Fact[]): string | null => {
  const found = new Set(facts.map((fact) => fact.uom));
  return found.size === 1 ? String(facts[0]?.uom ?? '') : null;
};
export const qtySum = (
  facts: readonly Fact[],
  field: string,
  when?: (fact: Fact) => boolean,
): number | null =>
  sameUom(when ? facts.filter(when) : facts) === null
    ? null
    : sumKnown(facts, field, when);
export const ratio = (
  part: number | null,
  whole: number | null,
): number | null => (part === null || !whole ? null : part / whole);
export const latest = (facts: readonly Fact[], field: string): Fact =>
  facts.reduce(
    (best, fact) =>
      String(fact[field] ?? '') >= String(best[field] ?? '') ? fact : best,
    facts[0],
  );

/** Now against before: the share of change, or the word when one side is nothing. */
export type Change =
  | { readonly word: 'new' | 'gone' | 'same' }
  | { readonly share: number }
  | undefined;
export function changeOf(now: number | null, before: number | null): Change {
  const a = now ?? 0;
  const b = before ?? 0;
  if (!a && !b) return undefined;
  if (!b) return { word: 'new' };
  if (!a) return { word: 'gone' };
  if (Math.abs(a - b) < 0.005) return { word: 'same' };
  return { share: (a - b) / Math.abs(b) };
}
/** The number a change column sorts and filters by. */
export const changeValue = (
  now: number | null,
  before: number | null,
): number | null => {
  const found = changeOf(now, before);
  if (!found) return null;
  if ('share' in found) return found.share;
  return found.word === 'new'
    ? Number.MAX_SAFE_INTEGER
    : found.word === 'gone'
      ? -1
      : 0;
};

export interface Formats {
  readonly number: (value: number) => string;
  readonly money: (value: number) => string;
  readonly percent: (value: number) => string;
  readonly date: (value: string) => string;
  readonly years: (value: number) => string;
}
export function formats(language: string): Formats {
  const whole = new Intl.NumberFormat(language, { maximumFractionDigits: 3 });
  const money = new Intl.NumberFormat(language, { maximumFractionDigits: 2 });
  const percent = new Intl.NumberFormat(language, {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const full = new Intl.NumberFormat(language, {
    style: 'percent',
    maximumFractionDigits: 0,
  });
  const tenth = new Intl.NumberFormat(language, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return {
    years: (value) => tenth.format(value),
    number: (value) => whole.format(value),
    money: (value) =>
      money.format(Math.abs(value) >= 1000 ? Math.round(value) : value),
    percent: (value) =>
      (Math.abs(value - 1) < 0.0005 ? full : percent).format(value),
    date: (value) =>
      value ? value.slice(0, 10).split('-').reverse().join('/') : '',
  };
}

/** A column filter, as the head menu sets it. */
export type ColumnFilter =
  | { readonly from?: number; readonly to?: number }
  | { readonly from?: string; readonly to?: string; readonly day: true }
  | { readonly words: string; readonly chosen?: readonly string[] };

export function matches(filter: ColumnFilter, value: Value): boolean {
  if ('words' in filter) {
    const text = String(value ?? '').toLocaleLowerCase('vi');
    if (filter.chosen?.length)
      return filter.chosen.includes(String(value ?? ''));
    return !filter.words || text.includes(filter.words.toLocaleLowerCase('vi'));
  }
  if ('day' in filter) {
    const day = String(value ?? '');
    return (
      !!day &&
      (!filter.from || day >= filter.from) &&
      (!filter.to || day <= filter.to)
    );
  }
  const range = filter as { from?: number; to?: number };
  const n = typeof value === 'number' ? value : null;
  return (
    n !== null &&
    (range.from === undefined || n >= range.from) &&
    (range.to === undefined || n <= range.to)
  );
}

/** Without accents and case, so "khuon" finds "Khuôn". */
export const fold = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/giu, 'd')
    .toLowerCase();
