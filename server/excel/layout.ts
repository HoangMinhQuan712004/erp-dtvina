import type { DocumentType } from '../documents/registry.js';
import type { DescribedField } from '../documents/service.js';
import type { ExcelColumn } from './values.js';

/**
 * Which columns a file has (permissions.md, "Xuất Excel", "Nhập Excel"). Every list here is already limited to what the
 * person sees or writes, so a hidden information group never reaches a file or a template.
 */

/** The longest text a key cell takes: a catalog code, a reference number. */
export const KEY_LENGTH = 100;

/** Column titles the browser sends, by field (`<line>.<field>` for lines); the key itself when one is missing. */
export type Titles = Readonly<Record<string, string>>;

const titleOf = (titles: Titles, key: string, fallback: string) =>
  titles[key]?.trim() || fallback;

/** A choice field's words as the client sent them, under `<field>=<value>` among the titles. */
function labelsOf(
  titles: Titles,
  key: string,
  options: readonly { readonly value: string }[] | undefined,
): { labels?: Record<string, string> } {
  const labels: Record<string, string> = {};
  for (const { value } of options ?? []) {
    const label = titles[`${key}=${value}`]?.trim();
    if (label) labels[value] = label;
  }
  return Object.keys(labels).length ? { labels } : {};
}

/**
 * The columns of an export as the table shows them: the columns asked for, in their order, kept to the fields the
 * person reads (a hidden group's column is dropped, not refused, so a saved column choice still exports).
 */
export function displayColumns(
  type: DocumentType,
  fields: readonly DescribedField[],
  requested: readonly { readonly field: string; readonly title?: string }[],
  titles: Titles = {},
): ExcelColumn[] {
  const byName = new Map(fields.map((field) => [field.name, field]));
  const columns: ExcelColumn[] = [];
  const seen = new Set<string>();
  for (const item of requested) {
    const field = byName.get(item.field);
    if (!field || seen.has(field.name)) continue;
    seen.add(field.name);
    columns.push({
      key: field.name,
      field: field.name,
      kind: field.name === 'status' ? 'status' : field.type,
      ...(field.ref ? { ref: field.ref } : {}),
      ...(field.catalog ? { catalog: field.catalog } : {}),
      ...labelsOf(titles, field.name, field.options),
      title: item.title?.trim() || field.name,
    });
  }
  // Nothing asked for, or nothing readable: the number (code) and the business fields the person reads.
  if (!columns.length)
    for (const field of fields)
      if (
        !field.common ||
        field.name === (type.kind === 'catalog' ? 'code' : 'number')
      )
        columns.push({
          key: field.name,
          field: field.name,
          kind: field.type,
          ...(field.ref ? { ref: field.ref } : {}),
          ...(field.catalog ? { catalog: field.catalog } : {}),
          ...labelsOf(titles, field.name, field.options),
          title: field.name,
        });
  return columns;
}

/**
 * The columns of the import template and of "Xuất để sửa" (permissions.md, "Các bước", item 1): the key (the code of a
 * catalog, the reference number of a document), the typed number where the type takes one, a document's unit, the
 * business fields the person may write, then the fields of the first line table, one Excel row per line.
 */
export function editColumns(
  type: DocumentType,
  writable: readonly string[],
  lineFields: readonly string[],
  titles: Titles,
  options: {
    readonly manualNumber: boolean;
    readonly keyTitle: string;
    readonly numberTitle: string;
    readonly unitTitle: string;
  },
): ExcelColumn[] {
  const columns: ExcelColumn[] = [];
  if (type.kind === 'catalog')
    columns.push({
      key: 'code',
      field: 'code',
      kind: 'string',
      title: titleOf(titles, 'code', options.keyTitle),
      isKey: true,
      maxLength: KEY_LENGTH,
    });
  else {
    columns.push({
      key: 'referenceNo',
      field: 'referenceNo',
      kind: 'string',
      title: titleOf(titles, 'referenceNo', options.keyTitle),
      isKey: true,
      required: true,
      maxLength: KEY_LENGTH,
    });
    if (options.manualNumber)
      columns.push({
        key: 'number',
        field: 'number',
        kind: 'string',
        title: titleOf(titles, 'number', options.numberTitle),
        maxLength: 64,
      });
    columns.push({
      key: 'unitId',
      field: 'unitId',
      kind: 'string',
      ref: 'unit',
      title: titleOf(titles, 'unitId', options.unitTitle),
    });
  }
  for (const name of writable) {
    const definition = type.fields[name];
    if (!definition) continue;
    columns.push({
      key: name,
      field: name,
      kind: definition.type,
      ...(definition.ref ? { ref: definition.ref } : {}),
      ...(definition.catalog ? { catalog: definition.catalog } : {}),
      ...(definition.options
        ? {
            options: definition.options.map((option) => option.value),
            ...labelsOf(titles, name, definition.options),
          }
        : {}),
      title: titleOf(titles, name, name),
      ...(definition.required && definition.default === undefined
        ? { required: true }
        : {}),
      ...(definition.maxLength ? { maxLength: definition.maxLength } : {}),
    });
  }
  const line = type.kind === 'document' ? type.lines[0] : undefined;
  if (line)
    for (const [name, definition] of Object.entries(line.fields)) {
      if (!lineFields.includes(name)) continue;
      const key = `${line.key}.${name}`;
      columns.push({
        key,
        field: name,
        line: line.key,
        kind: definition.type,
        ...(definition.ref ? { ref: definition.ref } : {}),
        ...(definition.catalog ? { catalog: definition.catalog } : {}),
        ...(definition.options
          ? {
              options: definition.options.map((option) => option.value),
              ...labelsOf(titles, key, definition.options),
            }
          : {}),
        title: titleOf(titles, key, key),
        ...(definition.required && definition.default === undefined
          ? { required: true }
          : {}),
        ...(definition.maxLength ? { maxLength: definition.maxLength } : {}),
      });
    }
  return columns;
}
