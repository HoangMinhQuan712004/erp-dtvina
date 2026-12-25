import type { DocumentType } from './registry.js';

/**
 * Searching a list (table.md, "Tìm trong danh sách"; build-plan.md, phase 6h). Every record keeps a `searchText` column:
 * its number and reference (documents) or code (catalogs), then the fields declared `searchable`, each without
 * accents and in lower case, between `|` separators: `|po-0001|ref-7|cong ty an phat|`.
 *
 * The column is rewritten with the record, in the same transaction. A word of the query matches when it is contained
 * in the column ("LIKE %word%"), which works the same on SQLite and PostgreSQL; on PostgreSQL a trigram GIN index on the
 * column serves it. The separators let the ranking tell "the number is exactly this" (`|q|` first) and "a field starts
 * with this" (`|q` anywhere) from "it is somewhere".
 */

/** At most this many words of a query count; more add nothing a person would notice. */
export const MAX_SEARCH_WORDS = 8;
export const MAX_SEARCH_LENGTH = 200;

/** Lower case, without accents, "đ" as "d", separators and runs of space as one space. */
export function normalizeSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replace(/[đĐ]/gu, 'd')
    .toLowerCase()
    .replace(/[|\s]+/gu, ' ')
    .trim();
}

/** Fields a person types with spaces, dots or dashes, or without: both forms are kept. */
const NUMBERS = new Set(['phone', 'mobile', 'taxId']);
const SEPARATORS = /[\s.\-()]/gu;

/** A whole query that is one telephone or tax number: eight digits or more, starting as those do. */
const TYPED_NUMBER = /^\(?[+0][\d\s.\-()]+$/u;

/**
 * The words of a query, each to be contained in `searchText`; empty when there is nothing to search. A typed number is
 * joined into one only for a `type` whose text keeps numbers joined: elsewhere a code such as "01-000-1234" is kept as
 * it is written.
 */
export function searchWords(
  q: string | undefined,
  type?: DocumentType,
): string[] {
  const normalized = normalizeSearch((q ?? '').slice(0, MAX_SEARCH_LENGTH));
  if (!normalized) return [];
  const joins =
    type !== undefined &&
    searchSourcesOf(type).some((name) => NUMBERS.has(name));
  if (joins && TYPED_NUMBER.test(normalized)) {
    const digits = normalized.replace(SEPARATORS, '');
    if (digits.length >= 8) return [digits];
  }
  return [...new Set(normalized.split(' '))].slice(0, MAX_SEARCH_WORDS);
}

/** The leading parts of `searchText`: what "the number is exactly" compares with. */
function leadOf(type: DocumentType): string[] {
  return type.kind === 'document' ? ['number', 'referenceNo'] : ['code'];
}

/** The fields `searchText` is made of, in order. */
export function searchSourcesOf(type: DocumentType): string[] {
  return [...leadOf(type), ...type.searchFields];
}

/** `searchText` for a record's values; empty values keep their place so the number stays first. */
export function searchTextOf(
  type: DocumentType,
  record: Readonly<Record<string, unknown>>,
): string {
  const parts = searchSourcesOf(type).map((name) => {
    const value = record[name];
    return typeof value === 'string' || typeof value === 'number'
      ? normalizeSearch(String(value))
      : '';
  });
  // After the fields themselves, so that the number or the code stays first.
  const compact = searchSourcesOf(type).flatMap((name, index) => {
    if (!NUMBERS.has(name)) return [];
    const whole = parts[index];
    const joined = whole.replace(SEPARATORS, '');
    return joined && joined !== whole ? [joined] : [];
  });
  return `|${[...parts, ...compact].join('|')}|`;
}
