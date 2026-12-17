/**
 * The fields a switched-off part hides from the types that stay open (`FeatureDefinition.hiddenFields`). Pure functions:
 * what is read leaves them out, what a client writes may not name them.
 */
import type { HiddenFields } from './manifest.js';

type Row = Record<string, unknown>;

export const hiddenHeader = (
  hidden: HiddenFields | undefined,
  name: string,
): boolean => hidden?.fields.includes(name) === true;

export const hiddenTable = (
  hidden: HiddenFields | undefined,
  line: string,
): boolean => hidden?.lines[line] === '*';

export const hiddenColumn = (
  hidden: HiddenFields | undefined,
  line: string,
  name: string,
): boolean => {
  const fields = hidden?.lines[line];
  return fields === '*' || fields?.includes(name) === true;
};

const without = (row: Row, drop: (name: string) => boolean): Row =>
  Object.fromEntries(Object.entries(row).filter(([name]) => !drop(name)));

/** A record, with its `lines` when it has them, without what is hidden. */
export function withoutHidden<T extends Row>(
  hidden: HiddenFields | undefined,
  record: T,
): T {
  if (!hidden) return record;
  const shown = without(record, (name) => hiddenHeader(hidden, name));
  const lines = record.lines as Record<string, readonly Row[]> | undefined;
  if (lines)
    shown.lines = Object.fromEntries(
      Object.entries(lines)
        .filter(([key]) => !hiddenTable(hidden, key))
        .map(([key, rows]) => [
          key,
          rows.map((row) =>
            without(row, (name) => hiddenColumn(hidden, key, name)),
          ),
        ]),
    );
  return shown as T;
}

/**
 * The first hidden thing a client's write names, or `undefined`. `field` is the path the answer reports; `name` what the
 * message calls it, as an unknown field or table is called.
 */
export function namedHidden(
  hidden: HiddenFields | undefined,
  values: Readonly<Row>,
  lines?: Readonly<Record<string, readonly { readonly values: Row }[]>>,
): { readonly message: string; readonly field: string } | undefined {
  if (!hidden) return undefined;
  const header = Object.keys(values).find((name) => hiddenHeader(hidden, name));
  if (header) return { message: `Unknown field ${header}.`, field: header };
  for (const [key, rows] of Object.entries(lines ?? {})) {
    if (hiddenTable(hidden, key))
      return { message: `Unknown line table ${key}.`, field: `lines.${key}` };
    for (const [index, row] of rows.entries()) {
      const name = Object.keys(row.values).find((item) =>
        hiddenColumn(hidden, key, item),
      );
      if (name)
        return {
          message: `Unknown field ${name} of ${key}.`,
          field: `lines.${key}.${index}.${name}`,
        };
    }
  }
  return undefined;
}

/** What says which stored row a written row is, in a table without line ids: the item of a row, else its description. */
const rowKey = (row: Row): string => {
  const value = row.itemCode ?? row.description;
  return typeof value === 'string' ? value : '';
};

/**
 * Line tables are written anew, so a hidden value of a stored row is carried to the row that replaces it: the same item
 * (or description), in the order they come.
 */
export function carryHidden<T extends { readonly values: Readonly<Row> }>(
  hidden: HiddenFields,
  key: string,
  stored: readonly Row[],
  rows: readonly T[],
): T[] {
  const names = hidden.lines[key];
  if (!names || names === '*') return [...rows];
  const left = new Map<string, Row[]>();
  for (const row of stored) {
    const list = left.get(rowKey(row)) ?? [];
    list.push(row);
    left.set(rowKey(row), list);
  }
  return rows.map((row) => {
    const old = left.get(rowKey(row.values))?.shift();
    if (!old) return row;
    const kept = names.filter(
      (name) => old[name] !== null && old[name] !== undefined,
    );
    return {
      ...row,
      values: {
        ...row.values,
        ...Object.fromEntries(kept.map((name) => [name, old[name]])),
      },
    };
  });
}

/** `hidden` with the header and line fields of `groups` as well: the information groups a person may not see or edit. */
export function withGroups(
  hidden: HiddenFields | undefined,
  groups: readonly {
    readonly fields: readonly string[];
    readonly lines?: Readonly<Record<string, readonly string[]>>;
  }[],
): HiddenFields | undefined {
  if (!groups.length) return hidden;
  const fields = new Set(hidden?.fields ?? []);
  const lines: Record<string, readonly string[] | '*'> = {
    ...(hidden?.lines ?? {}),
  };
  for (const group of groups) {
    for (const name of group.fields) fields.add(name);
    for (const [key, names] of Object.entries(group.lines ?? {})) {
      const own = lines[key];
      if (own !== '*') lines[key] = [...new Set([...(own ?? []), ...names])];
    }
  }
  return { fields: [...fields], lines };
}
