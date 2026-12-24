// Straight from the file, not the barrel (perf-load, 2026-12-14): the barrel would put the whole data table in the first download.
import { markOf, type ContentMark } from '#lib/content-mark';
import { parseConditions } from '#components/data-table/filter-model';
import type {
  DescribedField,
  DocumentTypeDescription,
} from '#components/document-list';

import { LINE_KEYS } from './config.js';
import { holds } from './conditions.js';
import type { CatalogConfig } from './config.js';
import { lineChecks } from './line-checks.js';

/** One line of a draft. `key` names it on screen while it is edited; the server numbers lines itself. */
export interface LineDraft {
  readonly key: string;
  readonly values: Readonly<Record<string, string>>;
}

/** A record's form: every value as text, an amount in the form the server takes ("50000000", "1234.5"). */
export interface CatalogDraft {
  /** Of a draft drawn from a stored record: sent with its save (`#lib/content-mark`). */
  readonly mark?: ContentMark;
  readonly values: Readonly<Record<string, string>>;
  readonly lines: Readonly<Record<string, readonly LineDraft[]>>;
}

/** A translation key and its values, by field path (`name`, `lines.items.0.price`). */
export type FormProblems = Readonly<
  Record<string, { readonly key: string; readonly values?: object }>
>;

/** The code is a common column, but the one the form writes. */
export function formFields(
  description: DocumentTypeDescription,
): readonly DescribedField[] {
  return description.fields.filter(
    (field) => !field.common || field.name === 'code',
  );
}

export function textOf(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean')
    return String(value);
  return '';
}

/** An amount as the server holds it, without a decimal tail of zeros ("3500.000000" is "3500"). */
function plainNumber(value: unknown): string {
  const text = textOf(value);
  return /^-?\d+\.\d+$/u.test(text)
    ? text.replace(/0+$/u, '').replace(/\.$/u, '')
    : text;
}

const isNumber = (field: DescribedField): boolean =>
  field.type === 'integer' || field.type === 'decimal';

const valueOf = (field: DescribedField, value: unknown): string =>
  isNumber(field) ? plainNumber(value) : textOf(value);

/**
 * The form of a record, or of a new one: `prefill` first (the list's one filtered group, what "Thêm tiếp" keeps), then
 * the configured and the declared defaults.
 */
export function draftOf(
  description: DocumentTypeDescription,
  record?: Readonly<Record<string, unknown>>,
  prefill: Readonly<Record<string, string>> = {},
): CatalogDraft {
  const values: Record<string, string> = {};
  for (const field of formFields(description))
    values[field.name] = record
      ? valueOf(field, record[field.name])
      : (prefill[field.name] ?? field.default ?? '');
  const held = (record?.lines ?? {}) as Record<
    string,
    readonly Record<string, unknown>[] | undefined
  >;
  const lines: Record<string, LineDraft[]> = {};
  for (const line of description.lines)
    lines[line.key] = (held[line.key] ?? []).map((row, index) => ({
      key: textOf(row.id) || `held-${index}`,
      values: Object.fromEntries(
        line.fields.map((field) => [
          field.name,
          valueOf(field, row[field.name]),
        ]),
      ),
    }));
  return { values, lines, mark: markOf(record) };
}

// A formatter is built once per language: making one costs about 15 ms at CPU x4, and a line's panel formats a dozen figures
// each time it is worked out (opening a line of an approved 20-line invoice: 80 ms of the 256).
const decimalSigns = new Map<string, string>();
const amountFormats = new Map<string, Intl.NumberFormat>();

/** What an amount typed in the language's own way means ("50.000.000" in Vietnamese); the text itself when nothing. */
export function parseAmount(text: string, language: string): string {
  let decimal = decimalSigns.get(language);
  if (decimal === undefined) {
    decimal =
      new Intl.NumberFormat(language)
        .formatToParts(1.5)
        .find((part) => part.type === 'decimal')?.value ?? '.';
    decimalSigns.set(language, decimal);
  }
  const group = decimal === ',' ? '.' : ',';
  const plain = text
    .replace(/\s/gu, '')
    .split(group)
    .join('')
    .replace(decimal, '.');
  return /^-?\d+(\.\d+)?$/u.test(plain) ? plain : text.trim();
}

/** `digits`: how many decimals at most (a money amount takes 2: a batch's cost is a quotient with a long tail). */
export function formatAmount(
  value: string,
  language: string,
  digits = 6,
): string {
  if (!/^-?\d+(\.\d+)?$/u.test(value)) return value;
  const cacheKey = `${language}:${digits}`;
  let format = amountFormats.get(cacheKey);
  if (!format) {
    format = new Intl.NumberFormat(language, { maximumFractionDigits: digits });
    amountFormats.set(cacheKey, format);
  }
  return format.format(Number(value));
}

/** A line nothing was typed in is left out of the check and of what is saved. */
export const isBlankLine = (line: LineDraft): boolean =>
  Object.values(line.values).every((value) => !value.trim());

/** Whether a field is on the form for these values: its switch is on and its `depends_on` holds (conditions.ts). */
export function fieldShown(
  config: CatalogConfig | undefined,
  name: string,
  values: Readonly<Record<string, string>>,
): boolean {
  const master = config?.showWhen?.[name];
  if (master && values[master] !== 'true') return false;
  return holds(config?.depends?.[name], { values }, true);
}

function problemOf(
  field: DescribedField,
  value: string,
  label: string,
  required = field.required,
): FormProblems[string] | undefined {
  const text = value.trim();
  if (!text) {
    if (!required) return undefined;
    // The code is optional by design: the server numbers it.
    return {
      key:
        field.type === 'catalog'
          ? 'catalogs.errors.choose'
          : 'catalogs.errors.required',
      values: { field: label.toLocaleLowerCase() },
    };
  }
  if (field.type === 'integer' && !/^\d+$/u.test(text))
    return { key: 'catalogs.errors.wholeDays' };
  if (field.type === 'decimal') {
    if (!/^-?\d+(\.\d+)?$/u.test(text))
      return { key: 'catalogs.errors.number' };
    if (field.min !== undefined && Number(text) < field.min)
      return { key: 'catalogs.errors.negative' };
    if (field.max !== undefined && Number(text) > field.max)
      return { key: 'catalogs.errors.tooHigh', values: { max: field.max } };
  }
  if (field.maxLength !== undefined && text.length > field.maxLength)
    return {
      key: 'catalogs.errors.tooLong',
      values: { max: field.maxLength },
    };
  if (field.name === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(text))
    return { key: 'catalogs.errors.email' };
  return undefined;
}

/**
 * What can be told before asking the server. `label` names a field as the form does. The indexes of line problems are
 * those of the lines sent: blank lines are skipped, so `linesOf` gives each line its place on screen.
 */
export function problemsOf(
  description: DocumentTypeDescription,
  draft: CatalogDraft,
  label: (field: DescribedField) => string,
  config?: CatalogConfig,
): FormProblems {
  const problems: Record<string, FormProblems[string]> = {};
  for (const field of formFields(description)) {
    if (field.name === 'code') continue;
    // A buying list names its seller in `sellerName`: a new one has no supplier yet, the server makes it on save
    // (server/purchasing/buying-list.ts), so the supplier is not asked for here.
    if (
      field.name === 'supplier' &&
      draft.values.purchaseKind === 'buyingList' &&
      (draft.values.sellerName ?? '').trim()
    )
      continue;
    // A field that is not on the form is not asked for.
    if (!fieldShown(config, field.name, draft.values)) continue;
    const problem = problemOf(
      field,
      draft.values[field.name] ?? '',
      label(field),
      field.required ||
        holds(config?.mandatory?.[field.name], { values: draft.values }),
    );
    if (problem) problems[field.name] = problem;
  }
  for (const line of description.lines) {
    // Where each value of a field no two lines may share first stands.
    const first = new Map<string, number>();
    const rules = config?.lineRules?.[line.key];
    (draft.lines[line.key] ?? []).forEach((row, index) => {
      if (isBlankLine(row)) return;
      const scope = { values: row.values, parent: draft.values };
      for (const field of line.fields) {
        if (!holds(rules?.depends?.[field.name], scope, true)) continue;
        const problem = problemOf(
          field,
          row.values[field.name] ?? '',
          label(field),
          field.required || holds(rules?.mandatory?.[field.name], scope),
        );
        const path = `lines.${line.key}.${index}.${field.name}`;
        if (problem) problems[path] = problem;
        const value = (row.values[field.name] ?? '').trim();
        const together = config && LINE_KEYS[config.key]?.[line.key];
        const keyed = together?.[0] === field.name;
        if (!value || !(keyed || line.unique?.includes(field.name))) continue;
        const key = keyed
          ? `${field.name}:${together.map((name) => row.values[name] ?? '').join('|')}`
          : `${field.name}:${value}`;
        const seen = first.get(key);
        if (seen === undefined) first.set(key, index);
        else
          problems[path] = {
            key: 'catalogs.errors.duplicateLineAt',
            values: { line: seen + 1 },
          };
      }
    });
    // What no single cell shows: the table as a whole (the shares add to 100, a row refers to an earlier one).
    if (config)
      Object.assign(problems, lineChecks(config.key, line.key, draft));
  }
  return problems;
}

/**
 * A typed value as the server takes it: a whole number as a number (it refuses the text), an amount and everything else
 * as text, nothing as `null`.
 */
function written(
  field: DescribedField | undefined,
  value: string,
): string | number | boolean | null {
  const text = value.trim();
  if (!text) return null;
  // A yes/no goes as true or false: the server refuses the text.
  if (field?.type === 'boolean') return text === 'true';
  return field?.type === 'integer' && /^-?\d+$/u.test(text)
    ? Number(text)
    : text;
}

/**
 * Problems after the form changed from `before` to `after`: a line's problem follows its line when lines are added or
 * removed, and goes with a removed line.
 */
export function movedProblems<T>(
  problems: Readonly<Record<string, T>>,
  before: CatalogDraft,
  after: CatalogDraft,
): Record<string, T> {
  return Object.fromEntries(
    Object.entries(problems).flatMap(([path, problem]): [string, T][] => {
      const match = /^lines\.([^.]+)\.(\d+)\.(.+)$/u.exec(path);
      if (!match) return [[path, problem]];
      const [, key, at, field] = match;
      const row = before.lines[key]?.[Number(at)];
      if (!row) return [[path, problem]];
      const index = (after.lines[key] ?? []).findIndex(
        (item) => item.key === row.key,
      );
      return index < 0 ? [] : [[`lines.${key}.${index}.${field}`, problem]];
    }),
  );
}

/** The problems of the fields left as they were: a field filled in or retyped drops its problem. */
export function untouchedProblems<T>(
  problems: Readonly<Record<string, T>>,
  before: CatalogDraft,
  after: CatalogDraft,
): Record<string, T> {
  return Object.fromEntries(
    Object.entries(problems).flatMap(([path, problem]) =>
      Object.entries(movedProblems({ [path]: problem }, before, after)).filter(
        ([now]) => valueAt(after, now) === valueAt(before, path),
      ),
    ),
  );
}

/** What the form holds at a field path (`name`, `lines.items.0.price`). */
function valueAt(draft: CatalogDraft, path: string): string | undefined {
  const match = /^lines\.([^.]+)\.(\d+)\.(.+)$/u.exec(path);
  return match
    ? draft.lines[match[1]]?.[Number(match[2])]?.values[match[3]]
    : draft.values[path];
}

function writtenInLine(
  field: DescribedField,
  value: string,
): string | number | boolean | null {
  const sent = written(field, value);
  return field.type === 'decimal' &&
    typeof sent === 'string' &&
    /^-?\d+(\.\d+)?$/u.test(sent)
    ? Number(sent)
    : sent;
}

export function linesOf(
  description: DocumentTypeDescription,
  draft: CatalogDraft,
): Record<
  string,
  { values: Record<string, string | number | boolean | null> }[]
> {
  return Object.fromEntries(
    description.lines.map((line) => [
      line.key,
      (draft.lines[line.key] ?? [])
        .filter((row) => !isBlankLine(row))
        .map((row) => ({
          values: Object.fromEntries(
            line.fields.map((field) => [
              field.name,
              // A line's amount (a price) goes as a number, as a whole number does.
              writtenInLine(field, row.values[field.name] ?? ''),
            ]),
          ),
        })),
    ]),
  );
}

/**
 * The server names a line by its place among the lines sent; the form by its place on screen, blank lines included.
 */
export function onScreenPath(path: string, draft: CatalogDraft): string {
  const match = /^lines\.([^.]+)\.(\d+)\.(.+)$/u.exec(path);
  if (!match) return path;
  const [, key, sent, field] = match;
  let count = -1;
  const index = (draft.lines[key] ?? []).findIndex(
    (row) => !isBlankLine(row) && (count += 1) === Number(sent),
  );
  return index < 0 ? path : `lines.${key}.${index}.${field}`;
}

/** The body of `POST …/records`: what the form holds; the server numbers an empty code. */
export function createBody(
  description: DocumentTypeDescription,
  draft: CatalogDraft,
): {
  values: Record<string, string | number | boolean>;
  code?: string;
  lines?: ReturnType<typeof linesOf>;
} {
  const values: Record<string, string | number | boolean> = {};
  const fields = formFields(description);
  for (const [name, value] of Object.entries(draft.values)) {
    const field = fields.find((one) => one.name === name);
    // A figure worked out for a box this project does not have is not sent: the server refuses a field it does not describe.
    if (!field || name === 'code') continue;
    const sent = written(field, value);
    if (sent !== null) values[name] = sent;
  }
  const code = draft.values.code?.trim();
  return {
    values,
    ...(code ? { code } : {}),
    ...(description.lines.length ? { lines: linesOf(description, draft) } : {}),
  };
}

/**
 * The body of `PATCH …/records/:id`: the fields that differ and the line tables that differ, or undefined when nothing
 * does. The code is never sent: it does not change once given.
 */
export function changesOf(
  description: DocumentTypeDescription,
  base: CatalogDraft,
  draft: CatalogDraft,
):
  | {
      values?: Record<string, string | number | boolean | null>;
      lines?: ReturnType<typeof linesOf>;
      mark?: ContentMark;
    }
  | undefined {
  const values: Record<string, string | number | boolean | null> = {};
  const fields = formFields(description);
  for (const [name, value] of Object.entries(draft.values)) {
    const field = fields.find((one) => one.name === name);
    if (
      field &&
      name !== 'code' &&
      value.trim() !== (base.values[name] ?? '').trim()
    )
      values[name] = written(field, value);
  }
  const next = linesOf(description, draft);
  const before = linesOf(description, base);
  const changed = Object.fromEntries(
    Object.entries(next).filter(
      ([key, rows]) => JSON.stringify(rows) !== JSON.stringify(before[key]),
    ),
  );
  const body = {
    ...(Object.keys(values).length ? { values } : {}),
    ...(Object.keys(changed).length ? { lines: changed } : {}),
  };
  return Object.keys(body).length
    ? { ...body, ...(base.mark ? { mark: base.mark } : {}) }
    : undefined;
}

/** The one record a list's condition names for a link field fills that field of a new record. */
export function prefillOf(
  config: CatalogConfig,
  filter: string | null,
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const condition of parseConditions(filter))
    if (
      config.keepOnCreateMore?.includes(condition.field) &&
      condition.op === 'in' &&
      Array.isArray(condition.value) &&
      condition.value.length === 1
    )
      result[condition.field] = String(condition.value[0]);
  return result;
}

/** Whether a new record needs more than a name: a required field besides the name and the code the server numbers. */
export function needsMoreThanName(
  description: DocumentTypeDescription,
): boolean {
  return formFields(description).some(
    (field) => field.required && field.name !== 'name' && field.name !== 'code',
  );
}
