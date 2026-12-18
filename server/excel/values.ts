import type { DocumentFieldDefinition } from '../documents/registry.js';

/**
 * Cell values of the Excel files (permissions.md, "Xuất Excel", "Nhập Excel"): what a record's value becomes in a cell,
 * and what a typed cell means for a field. Pure; the service passes the translated words.
 */

export type ExcelValueKind = DocumentFieldDefinition['type'] | 'status';

/** A column of a file: a field of the record, or `<line>.<field>` of its first line table. */
export interface ExcelColumn {
  /** The field, or `<line>.<field>`; the hidden first row of an editable file. */
  readonly key: string;
  readonly field: string;
  readonly line?: string;
  readonly kind: ExcelValueKind;
  readonly ref?: 'user' | 'unit';
  /** A catalog field: the catalog it names. A file writes the record's name, an editable one its code. */
  readonly catalog?: string;
  /** A choice field: the values a cell takes. */
  readonly options?: readonly string[];
  /** A choice field: each value's words in the language of the person asking; a file writes these, not the codes. */
  readonly labels?: Readonly<Record<string, string>>;
  readonly title: string;
  readonly required?: boolean;
  /** The import's key: the code of a catalog, the reference number of a document. */
  readonly isKey?: boolean;
  readonly maxLength?: number;
}

/** The words a file uses for values; the server's locale files hold them (`excel.*`). */
export interface ExcelWords {
  readonly yes: string;
  readonly no: string;
  readonly status: (status: string) => string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** A date-only value as the Excel date of that day (midnight UTC, which Excel shows without a shift). */
function dateOf(value: unknown): Date | undefined {
  if (value instanceof Date) return value;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/u.test(value)) {
    const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
    return Number.isNaN(date.getTime()) ? undefined : date;
  }
  if (typeof value === 'number') return new Date(value);
  return undefined;
}

/**
 * A stored value as text: strings as they are, numbers, booleans and dates written out, anything else as JSON. Rows read
 * back from the database are `unknown`; this keeps `[object Object]` out of a file, a label or a key.
 */
export function textOf(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (
    typeof value === 'number' ||
    typeof value === 'bigint' ||
    typeof value === 'boolean'
  )
    return String(value);
  if (value instanceof Date) return value.toISOString();
  return JSON.stringify(value) ?? '';
}

/** Vietnam time, as the people of the application read times (approval notices do the same). */
const TIME_ZONE_OFFSET_MS = 7 * 60 * 60 * 1000;

/** A record's value as the cell of an export. People and units are named through `names`; the rest keep their type. */
export function toCell(
  column: ExcelColumn,
  value: unknown,
  words: ExcelWords,
  names: (ref: 'user' | 'unit', id: string) => string,
  catalogName: (catalog: string, id: string) => string = (_, id) => id,
): string | number | boolean | Date | null {
  if (value === null || value === undefined || value === '') return null;
  if (column.ref && typeof value === 'string') return names(column.ref, value);
  if (column.catalog && typeof value === 'string')
    return catalogName(column.catalog, value);
  if (column.labels && typeof value === 'string')
    return column.labels[value] ?? value;
  switch (column.kind) {
    case 'status':
      return words.status(textOf(value));
    case 'boolean':
      return value === true || value === 1 || value === '1'
        ? words.yes
        : words.no;
    case 'integer':
    case 'decimal': {
      const number = typeof value === 'number' ? value : Number(value);
      return Number.isFinite(number) ? number : textOf(value);
    }
    case 'date':
      return dateOf(value) ?? textOf(value);
    case 'datetime': {
      const date = value instanceof Date ? value : new Date(textOf(value));
      // The cell shows the local time of the people reading it; Excel has no time zone.
      return Number.isNaN(date.getTime())
        ? textOf(value)
        : new Date(date.getTime() + TIME_ZONE_OFFSET_MS);
    }
    default:
      return typeof value === 'string' ? value : JSON.stringify(value);
  }
}

/** The number format of a column's cells. */
export function numberFormat(column: ExcelColumn): string | undefined {
  if (column.kind === 'date') return 'dd/mm/yyyy';
  if (column.kind === 'datetime') return 'dd/mm/yyyy hh:mm';
  if (column.kind === 'decimal') return '#,##0.########';
  if (column.kind === 'integer') return '#,##0';
  return undefined;
}

export type ParseProblem =
  | 'NOT_A_NUMBER'
  | 'NOT_A_WHOLE_NUMBER'
  | 'NOT_A_DATE'
  | 'NOT_A_DATETIME'
  | 'NOT_YES_NO'
  | 'TOO_LONG';

/** What a cell of an import says: nothing (keep the old value), a value in the form the service takes, or a problem. */
export type Parsed =
  | { readonly empty: true }
  | { readonly empty?: false; readonly value: unknown }
  | { readonly empty?: false; readonly problem: ParseProblem };

const YES = new Set(['có', 'co', 'yes', 'y', 'true', '1', 'x', '是', 'đúng']);
const NO = new Set(['không', 'khong', 'no', 'n', 'false', '0', '否', 'sai']);

/** A cell's raw content as exceljs reads it: rich text, a formula's result and a hyperlink's text become plain. */
export function plainCell(raw: unknown): unknown {
  if (raw === null || raw === undefined) return undefined;
  if (raw instanceof Date) return raw;
  if (typeof raw === 'object') {
    const object = raw as Record<string, unknown>;
    if (Array.isArray(object.richText))
      return (object.richText as { text?: string }[])
        .map((part) => part.text ?? '')
        .join('');
    if ('result' in object) return plainCell(object.result);
    if ('text' in object) return plainCell(object.text);
    if ('error' in object) return undefined;
    return undefined;
  }
  return raw;
}

/** "1.234.567,5", "1,234,567.5", "1234567.5" and "1234567,5" all read as 1234567.5. */
export function parseNumber(text: string): number | undefined {
  const compact = text.replace(/[\s\u00a0]/gu, '');
  if (!compact) return undefined;
  let normalized = compact;
  const dots = (compact.match(/\./gu) ?? []).length;
  const commas = (compact.match(/,/gu) ?? []).length;
  if (dots && commas)
    normalized =
      compact.lastIndexOf(',') > compact.lastIndexOf('.')
        ? compact.replace(/\./gu, '').replace(',', '.')
        : compact.replace(/,/gu, '');
  else if (commas === 1 && !/^-?\d{1,3},\d{3}$/u.test(compact))
    normalized = compact.replace(',', '.');
  else if (commas > 1) normalized = compact.replace(/,/gu, '');
  else if (dots > 1) normalized = compact.replace(/\./gu, '');
  if (!/^-?\d+(\.\d+)?$/u.test(normalized)) return undefined;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : undefined;
}

const pad = (value: number) => String(value).padStart(2, '0');

/** dd/mm/yyyy, d/m/yyyy, yyyy-mm-dd, or an Excel date, as YYYY-MM-DD. */
function parseDate(raw: unknown): string | undefined {
  if (raw instanceof Date)
    return Number.isNaN(raw.getTime())
      ? undefined
      : raw.toISOString().slice(0, 10);
  if (typeof raw === 'number') {
    // An Excel serial day number (1900 system).
    const date = new Date(Date.UTC(1899, 11, 30) + Math.round(raw) * DAY_MS);
    return date.toISOString().slice(0, 10);
  }
  const text = String(raw).trim();
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/u.exec(text);
  const valid = (year: number, month: number, day: number) => {
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
      ? `${year}-${pad(month)}-${pad(day)}`
      : undefined;
  };
  if (match) return valid(+match[1], +match[2], +match[3]);
  match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/u.exec(text);
  if (match) return valid(+match[3], +match[2], +match[1]);
  return undefined;
}

/** A date and time typed in Vietnam time (or an Excel date-time, which carries none), as an ISO instant. */
function parseDatetime(raw: unknown): string | undefined {
  if (raw instanceof Date)
    return Number.isNaN(raw.getTime())
      ? undefined
      : new Date(raw.getTime() - TIME_ZONE_OFFSET_MS).toISOString();
  const text = String(raw).trim();
  const match =
    /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/u.exec(
      text,
    );
  if (match) {
    const utc = Date.UTC(
      +match[3],
      +match[2] - 1,
      +match[1],
      +(match[4] ?? 0),
      +(match[5] ?? 0),
      +(match[6] ?? 0),
    );
    return new Date(utc - TIME_ZONE_OFFSET_MS).toISOString();
  }
  const parsed = Date.parse(text);
  return Number.isNaN(parsed) ? undefined : new Date(parsed).toISOString();
}

/** The meaning of one cell for its column. An empty cell keeps the old value (permissions.md, "Ô trống"). */
export function parseCell(column: ExcelColumn, raw: unknown): Parsed {
  const plain = plainCell(raw);
  if (
    plain === undefined ||
    plain === null ||
    (typeof plain === 'string' && !plain.trim())
  )
    return { empty: true };
  switch (column.kind) {
    case 'integer':
    case 'decimal': {
      const value =
        typeof plain === 'number' ? plain : parseNumber(textOf(plain));
      if (value === undefined || !Number.isFinite(value))
        return { problem: 'NOT_A_NUMBER' };
      if (column.kind === 'integer' && !Number.isSafeInteger(value))
        return { problem: 'NOT_A_WHOLE_NUMBER' };
      return { value };
    }
    case 'boolean': {
      if (typeof plain === 'boolean') return { value: plain };
      const text = textOf(plain).trim().toLowerCase();
      if (YES.has(text)) return { value: true };
      if (NO.has(text)) return { value: false };
      return { problem: 'NOT_YES_NO' };
    }
    case 'date': {
      const value = parseDate(plain);
      return value ? { value } : { problem: 'NOT_A_DATE' };
    }
    case 'datetime': {
      const value = parseDatetime(plain);
      return value ? { value } : { problem: 'NOT_A_DATETIME' };
    }
    default: {
      const text =
        plain instanceof Date
          ? plain.toISOString().slice(0, 10)
          : typeof plain === 'number'
            ? String(plain)
            : textOf(plain).trim();
      // A choice cell holds the words the file wrote; the code is taken too.
      const wanted = text.toLowerCase();
      const code = Object.entries(column.labels ?? {}).find(
        ([, label]) => label.toLowerCase() === wanted,
      )?.[0];
      if (code !== undefined) return { value: code };
      if (column.maxLength && text.length > column.maxLength)
        return { problem: 'TOO_LONG' };
      return { value: text };
    }
  }
}

/** A stored value in the form `parseCell` yields, so "không đổi" compares like with like. */
export function comparable(kind: ExcelValueKind, value: unknown): unknown {
  if (value === null || value === undefined || value === '') return null;
  switch (kind) {
    case 'integer':
    case 'decimal': {
      const number = typeof value === 'number' ? value : Number(value);
      return Number.isFinite(number) ? number : textOf(value);
    }
    case 'boolean':
      return value === true || value === 1 || value === '1';
    case 'date':
      return value instanceof Date
        ? value.toISOString().slice(0, 10)
        : textOf(value).slice(0, 10);
    case 'datetime': {
      const date = value instanceof Date ? value : new Date(textOf(value));
      return Number.isNaN(date.getTime()) ? textOf(value) : date.toISOString();
    }
    default:
      return textOf(value);
  }
}
