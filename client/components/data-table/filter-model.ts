import { companyDate } from '#lib/company-day';
import type { ReactNode } from 'react';

import {
  isPeriod,
  parseDay,
  PERIOD_GROUPS,
  periodRange,
  type PeriodGroup,
} from './date-periods.js';

/** A field's stored type, as `GET /api/documents/:type` describes it. */
export type FilterFieldKind =
  'string' | 'text' | 'integer' | 'decimal' | 'boolean' | 'date' | 'datetime';

export interface FilterOption {
  readonly value: string;
  readonly label: string;
}

/** Choices looked up as the person types, such as people by name; the list never loads a whole directory. */
export interface FilterOptionSource {
  readonly search: (
    text: string,
    signal: AbortSignal,
  ) => Promise<readonly FilterOption[]>;
}

/** One field a table's advanced filter offers (docs/design/table.md, "Lọc nâng cao"). */
export interface DataTableFilterField {
  /** What the endpoint filters on; a line field is `<line>.<field>`. */
  readonly name: string;
  readonly label: string;
  readonly kind: FilterFieldKind;
  /**
   * The group the field picker lists it under, such as a line table's title. Fields without one come first, under
   * `DataTableConditions.mainGroup`.
   */
  readonly group?: string;
  /** Fixed choices, such as the statuses: the field then takes "is one of" and "is none of". */
  readonly options?: readonly FilterOption[];
  /** Searched choices, such as people or units: as `options`, looked up as the person types. */
  readonly source?: FilterOptionSource;
  /** Offers "Me", stored as {@link ME} so a shared link means whoever opens it. */
  readonly me?: boolean;
  /** A unit field: offers "include sub-units", on by default. */
  readonly hierarchy?: boolean;
  /** Draws one choice in the picker, such as a status in its own colour. */
  readonly renderOption?: (option: FilterOption) => ReactNode;
  /**
   * The operators offered, the first being the default, when the endpoint takes fewer than the field's kind has, such
   * as only "is one of" on the audit trail. Operators the kind does not have are ignored.
   */
  readonly operators?: readonly FilterOp[];
  /** At most this many choices; with 1, picking another replaces the first (an endpoint taking one value). */
  readonly maxChoices?: number;
  /** The groups of ready-made ranges a date field offers, such as `past` and `current` for a log; all by default. */
  readonly periodGroups?: readonly PeriodGroup[];
  /**
   * "Hay dùng": the field is listed first in "Lọc", in the order of these numbers (lowest first), the rest under "Thêm N
   * trường" (docs/design/accounting-ui.md, "Làm lại 3"). Without it on any field the list is the plain one.
   */
  readonly common?: number;
}

/**
 * The operators a person picks. `between` and `period` are the interface's own: each is sent as a "from" and a "to"
 * condition, and `period` keeps only the range's name on the URL.
 */
export type FilterOp =
  | 'contains'
  | 'eq'
  | 'ne'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'between'
  | 'period'
  | 'empty'
  | 'notEmpty'
  | 'in'
  | 'notIn';

/** A condition as the URL holds it. Values are text, as typed or picked: days as `yyyy-mm-dd`. */
export interface FilterCondition {
  readonly field: string;
  readonly op: FilterOp;
  /** A list for `in`, `notIn` and `between` (`[from, to]`), a range name for `period`, a boolean on a yes/no field. */
  readonly value?: string | boolean | readonly string[];
  /** On a unit field: include every unit below the chosen ones. */
  readonly descendants?: boolean;
}

/** A condition as `GET /api/documents/:type/records` takes it in `filter`. */
export interface ServerCondition {
  readonly field: string;
  readonly op:
    | 'contains'
    | 'eq'
    | 'ne'
    | 'gt'
    | 'gte'
    | 'lt'
    | 'lte'
    | 'empty'
    | 'notEmpty'
    | 'in'
    | 'notIn';
  readonly value?: string | number | boolean | readonly string[];
  readonly descendants?: boolean;
}

/** "Me" in a person condition; the server reads it as the caller. */
export const ME = '@me';
/** The most values one `in` or `notIn` condition takes (the server's limit). */
export const MAX_CHOICES = 100;
/** The most conditions the URL keeps; the server takes 50 after `between` and `period` become two each. */
export const MAX_CONDITIONS = 25;

export type FieldCategory = 'text' | 'number' | 'date' | 'choice' | 'boolean';

export function categoryOf(field: DataTableFilterField): FieldCategory {
  if (field.options || field.source || field.me) return 'choice';
  switch (field.kind) {
    case 'boolean':
      return 'boolean';
    case 'integer':
    case 'decimal':
      return 'number';
    case 'date':
    case 'datetime':
      return 'date';
    default:
      return 'text';
  }
}

/** The operators of each kind of field, the default first (table.md, "Lọc nâng cao", item 4). */
export const OPERATORS: Readonly<Record<FieldCategory, readonly FilterOp[]>> = {
  text: ['contains', 'eq', 'ne', 'empty', 'notEmpty'],
  number: [
    'eq',
    'ne',
    'gt',
    'gte',
    'lt',
    'lte',
    'between',
    'empty',
    'notEmpty',
  ],
  date: [
    'period',
    'eq',
    'ne',
    'gt',
    'gte',
    'lt',
    'lte',
    'between',
    'empty',
    'notEmpty',
  ],
  choice: ['in', 'notIn'],
  boolean: ['eq'],
};

export function operatorsOf(field: DataTableFilterField): readonly FilterOp[] {
  const all = OPERATORS[categoryOf(field)];
  const own = field.operators?.filter((op) => all.includes(op));
  return own?.length ? own : all;
}

/** The ready-made ranges a date field offers, in its groups' order. */
export function periodsOf(field: DataTableFilterField): readonly string[] {
  const groups =
    field.periodGroups ?? (Object.keys(PERIOD_GROUPS) as PeriodGroup[]);
  return groups.flatMap((group) => PERIOD_GROUPS[group]);
}

/** A number as typed: digits, an optional sign and one decimal point (a comma counts as one). */
export function parseNumber(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value.trim().replace(',', '.');
  return /^-?\d+(\.\d+)?$/u.test(text) ? text : undefined;
}

function validScalar(category: FieldCategory, value: unknown): boolean {
  switch (category) {
    case 'number':
      return parseNumber(value) !== undefined;
    case 'date':
      return parseDay(value) !== undefined;
    case 'boolean':
      return typeof value === 'boolean';
    default:
      return typeof value === 'string' && value.trim().length > 0;
  }
}

/**
 * "is" and "is not" on a choice field, as a list declares its quick tabs and a dashboard writes its links, mean "is one
 * of" and "is none of" that one value. A choice field offers only those two, so without this the condition was dropped
 * and the tab showed every row.
 */
function asChoice<C extends Partial<FilterCondition>>(
  condition: C,
  field: DataTableFilterField | undefined,
): C {
  const { op, value } = condition;
  if (!field || categoryOf(field) !== 'choice' || typeof value !== 'string')
    return condition;
  if (op !== 'eq' && op !== 'ne') return condition;
  return { ...condition, op: op === 'eq' ? 'in' : 'notIn', value: [value] };
}

/**
 * Whether a condition can be sent: its field and operator fit, and it has every value it needs. A row that is not
 * complete stays in the popover, marked as unfinished, and is never sent (table.md, "Lọc nâng cao", item 2).
 */
export function isComplete(
  condition: Partial<FilterCondition>,
  field: DataTableFilterField | undefined,
): condition is FilterCondition {
  if (!field || condition.field !== field.name || !condition.op) return false;
  const category = categoryOf(field);
  if (!operatorsOf(field).includes(condition.op)) return false;
  const { value } = condition;
  switch (condition.op) {
    case 'empty':
    case 'notEmpty':
      return true;
    case 'in':
    case 'notIn':
      return (
        Array.isArray(value) &&
        value.length > 0 &&
        value.length <= (field.maxChoices ?? MAX_CHOICES) &&
        value.every((item) => typeof item === 'string' && item.length > 0)
      );
    case 'between':
      return (
        Array.isArray(value) &&
        value.length === 2 &&
        value.every((item) => validScalar(category, item))
      );
    case 'period':
      return isPeriod(value) && periodsOf(field).includes(value);
    default:
      return validScalar(category, value);
  }
}

/** The condition with only what its operator uses, so equal filters write equal URLs. */
export function normalizeCondition(
  condition: FilterCondition,
  field: DataTableFilterField,
): FilterCondition {
  const { op } = condition;
  const base = { field: condition.field, op };
  if (op === 'empty' || op === 'notEmpty') return base;
  const value =
    typeof condition.value === 'string' && categoryOf(field) === 'text'
      ? condition.value.trim()
      : condition.value;
  return field.hierarchy && (op === 'in' || op === 'notIn')
    ? { ...base, value, descendants: condition.descendants !== false }
    : { ...base, value };
}

/** The URL's `filter` value for these conditions, or `null` for none. */
export function serializeConditions(
  conditions: readonly FilterCondition[],
): string | null {
  return conditions.length ? JSON.stringify(conditions) : null;
}

/**
 * The conditions a URL's `filter` holds. Anything that is not a list of conditions, a field the table does not offer
 * and an unfinished condition is dropped, so a hand-edited or outdated link never reaches the server as a 400.
 */
export function parseConditions(
  raw: string | null | undefined,
  fields?: readonly DataTableFilterField[],
): FilterCondition[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const result: FilterCondition[] = [];
  for (const item of parsed.slice(0, MAX_CONDITIONS)) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Partial<FilterCondition>;
    if (typeof candidate.field !== 'string') continue;
    if (!fields) {
      if (typeof candidate.op === 'string')
        result.push(candidate as FilterCondition);
      continue;
    }
    const field = fields.find((entry) => entry.name === candidate.field);
    const accepted = asChoice(candidate, field);
    if (field && isComplete(accepted, field))
      result.push(normalizeCondition(accepted, field));
  }
  return result;
}

/** Local midnight of a `yyyy-mm-dd` day, as an instant. */
function startOf(day: string): string {
  return parseDay(day)!.toISOString();
}

/** The last millisecond of a local `yyyy-mm-dd` day, as an instant. */
function endOf(day: string): string {
  const date = parseDay(day)!;
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + 1,
    0,
    0,
    0,
    -1,
  ).toISOString();
}

/**
 * The server's conditions for the ones on the URL. A range becomes "from" and "to"; a day on a date-and-time field
 * becomes the instants that day starts and ends in the viewer's time zone; `period` is worked out on `now`, so the
 * same link always means the same range relative to today.
 */
export function toServerConditions(
  conditions: readonly FilterCondition[],
  fields: readonly DataTableFilterField[],
  now: Date = companyDate(),
): ServerCondition[] {
  const result: ServerCondition[] = [];
  for (const declared of conditions) {
    const field = fields.find((entry) => entry.name === declared.field);
    const condition = asChoice(declared, field);
    if (!field || !isComplete(condition, field)) continue;
    const category = categoryOf(field);
    const name = field.name;
    const scalar = (value: unknown): string | number | boolean => {
      if (category === 'number') {
        const number = parseNumber(value)!;
        return field.kind === 'integer' ? Number(number) : number;
      }
      if (typeof value === 'string') return value.trim();
      return value as boolean;
    };
    const instant = category === 'date' && field.kind === 'datetime';
    const range = (from: string, to: string) => {
      result.push(
        { field: name, op: 'gte', value: instant ? startOf(from) : from },
        { field: name, op: 'lte', value: instant ? endOf(to) : to },
      );
    };
    switch (condition.op) {
      case 'empty':
      case 'notEmpty':
        result.push({ field: name, op: condition.op });
        break;
      case 'in':
      case 'notIn':
        result.push({
          field: name,
          op: condition.op,
          value: condition.value,
          ...(field.hierarchy
            ? { descendants: condition.descendants !== false }
            : {}),
        });
        break;
      case 'period': {
        const { from, to } = periodRange(
          condition.value as Parameters<typeof periodRange>[0],
          now,
        );
        range(from, to);
        break;
      }
      case 'between': {
        const [from, to] = condition.value as readonly string[];
        if (category === 'date') range(from, to);
        else
          result.push(
            { field: name, op: 'gte', value: scalar(from) },
            { field: name, op: 'lte', value: scalar(to) },
          );
        break;
      }
      default: {
        const value = condition.value as string;
        if (!instant) {
          result.push({ field: name, op: condition.op, value: scalar(value) });
          break;
        }
        // A picked day on a date-and-time field, in the viewer's time zone.
        if (condition.op === 'eq') range(value, value);
        else if (condition.op === 'gt')
          result.push({ field: name, op: 'gt', value: endOf(value) });
        else if (condition.op === 'gte')
          result.push({ field: name, op: 'gte', value: startOf(value) });
        else if (condition.op === 'lt')
          result.push({ field: name, op: 'lt', value: startOf(value) });
        else if (condition.op === 'lte')
          result.push({ field: name, op: 'lte', value: endOf(value) });
        // "Not on" a day cannot be two conditions joined with AND; the server compares the day itself.
        else result.push({ field: name, op: condition.op, value });
      }
    }
  }
  return result;
}

/**
 * Whether a row a page already holds meets every condition, for a list filtered in the browser (the notice types, the
 * roles, the units, the job queues). `read` gives the row's value of a field: a string or a list of strings for a
 * choice field (a list matches "is one of" when any item is chosen), a boolean or a number. Date fields are not read
 * here; a list that has one filters it on the server.
 */
export function matchesConditions(
  conditions: readonly FilterCondition[],
  fields: readonly DataTableFilterField[],
  read: (field: string) => unknown,
): boolean {
  return conditions.every((declared) => {
    const field = fields.find((entry) => entry.name === declared.field);
    const condition = asChoice(declared, field);
    if (!field || !isComplete(condition, field)) return true;
    const actual = read(condition.field);
    const wanted = condition.value;
    // A read value as text: a string, number or yes/no as written, anything else as nothing.
    const textOf = (value: unknown): string =>
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean'
        ? String(value)
        : '';
    const list = (Array.isArray(actual) ? (actual as unknown[]) : [actual])
      .map(textOf)
      .filter((item) => item !== '');
    const number = (value: unknown) => Number(parseNumber(String(value)));
    switch (condition.op) {
      case 'in':
        return list.some((item) =>
          (wanted as readonly string[]).includes(item),
        );
      case 'notIn':
        return !list.some((item) =>
          (wanted as readonly string[]).includes(item),
        );
      case 'empty':
        return list.length === 0;
      case 'notEmpty':
        return list.length > 0;
      case 'eq':
        return typeof wanted === 'boolean'
          ? Boolean(actual) === wanted
          : categoryOf(field) === 'number'
            ? Number(actual) === number(wanted)
            : textOf(actual).toLowerCase() ===
              String(wanted).trim().toLowerCase();
      case 'ne':
        return categoryOf(field) === 'number'
          ? Number(actual) !== number(wanted)
          : textOf(actual).toLowerCase() !==
              String(wanted).trim().toLowerCase();
      case 'contains':
        return textOf(actual)
          .toLowerCase()
          .includes(String(wanted).trim().toLowerCase());
      case 'gt':
        return Number(actual) > number(wanted);
      case 'gte':
        return Number(actual) >= number(wanted);
      case 'lt':
        return Number(actual) < number(wanted);
      case 'lte':
        return Number(actual) <= number(wanted);
      case 'between': {
        const [from, to] = wanted as readonly string[];
        return Number(actual) >= number(from) && Number(actual) <= number(to);
      }
      default:
        return true;
    }
  });
}
