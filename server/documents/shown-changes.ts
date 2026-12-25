/**
 * What of a stored change a person reads: fields their type declares `derived` are left out when it is shown, never when
 * it is written.
 */
import type { AuditChanges } from '../audit/service.js';
import type { DocumentChanges } from '../approval/changes.js';
import type { DocumentType } from './registry.js';

type Declared = Readonly<Record<string, { readonly derived?: boolean }>>;

const declared = (
  type: DocumentType | undefined,
  table: string,
): Declared | undefined =>
  type?.lines.find((line) => line.key === table)?.fields;

const entered = <T>(
  values: Readonly<Record<string, T>>,
  fields: Declared | undefined,
): Record<string, T> =>
  Object.fromEntries(
    Object.entries(values).filter(([name]) => !fields?.[name]?.derived),
  );

/** The line rows of a trail entry; a changed line with nothing left to say is dropped. */
export function shownRows(
  type: DocumentType | undefined,
  rows: AuditChanges['rows'],
): AuditChanges['rows'] | undefined {
  if (!rows) return undefined;
  const result = Object.entries(rows).flatMap(([table, found]) => {
    const fields = declared(type, table);
    const changed = found.changed
      .map((line) => ({ ...line, fields: entered(line.fields ?? {}, fields) }))
      .filter((line) => Object.keys(line.fields).length);
    return found.added.length || found.removed.length || changed.length
      ? [[table, { ...found, changed }] as const]
      : [];
  });
  return result.length ? Object.fromEntries(result) : undefined;
}

/** The same for header fields of a trail entry. */
export function shownHeader<T>(
  type: DocumentType | undefined,
  fields: Readonly<Record<string, T>>,
): Record<string, T> {
  return entered(fields, type?.fields);
}

/** What changed between two approval rounds, as the sender is said to have changed it. */
export function shownRoundChanges(
  type: DocumentType | undefined,
  changes: DocumentChanges,
): DocumentChanges {
  return {
    ...changes,
    fields: changes.fields.filter(
      (change) => !type?.fields[change.field]?.derived,
    ),
    lines: changes.lines.flatMap((line) => {
      if (line.kind !== 'changed') return [line];
      const fields = declared(type, line.table);
      const left = line.fields.filter((change) => !fields?.[change.field]?.derived);
      return left.length ? [{ ...line, fields: left }] : [];
    }),
  };
}
