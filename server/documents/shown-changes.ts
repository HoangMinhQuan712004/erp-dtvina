/**
 * What of a stored change a person reads: fields their type declares `derived` are left out when it is shown, never when
 * it is written.
 */
import type { AuditChanges } from '../audit/service.js';
import type { DocumentChanges } from '../approval/changes.js';
import type { DocumentType } from './registry.js';

type Field = { readonly derived?: true | 'shortEntry' };
type Declared = Readonly<Record<string, Field>>;

/** `short`: "Ô nhập đầy đủ" is off (`isShortEntry`). */
const worked = (field: Field | undefined, short: boolean): boolean =>
  field?.derived === true || (short && field?.derived === 'shortEntry');

const declared = (
  type: DocumentType | undefined,
  table: string,
): Declared | undefined =>
  type?.lines.find((line) => line.key === table)?.fields;

const built = (type: DocumentType | undefined, table: string): boolean =>
  type?.lines.find((line) => line.key === table)?.derived === true;

const entered = <T>(
  values: Readonly<Record<string, T>>,
  fields: Declared | undefined,
  short: boolean,
): Record<string, T> =>
  Object.fromEntries(
    Object.entries(values).filter(([name]) => !worked(fields?.[name], short)),
  );

/** The line rows of a trail entry; a changed line with nothing left to say is dropped. */
export function shownRows(
  type: DocumentType | undefined,
  rows: AuditChanges['rows'],
  short: boolean,
): AuditChanges['rows'] | undefined {
  if (!rows) return undefined;
  const result = Object.entries(rows).flatMap(([table, found]) => {
    if (built(type, table)) return [];
    const fields = declared(type, table);
    const changed = found.changed
      .map((line) => ({ ...line, fields: entered(line.fields ?? {}, fields, short) }))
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
  short: boolean,
): Record<string, T> {
  return entered(fields, type?.fields, short);
}

/** What changed between two approval rounds, as the sender is said to have changed it. */
export function shownRoundChanges(
  type: DocumentType | undefined,
  changes: DocumentChanges,
  short: boolean,
): DocumentChanges {
  return {
    ...changes,
    fields: changes.fields.filter(
      (change) => !worked(type?.fields[change.field], short),
    ),
    lines: changes.lines.flatMap((line) => {
      if (built(type, line.table)) return [];
      if (line.kind !== 'changed') return [line];
      const fields = declared(type, line.table);
      const left = line.fields.filter(
        (change) => !worked(fields?.[change.field], short),
      );
      return left.length ? [{ ...line, fields: left }] : [];
    }),
  };
}
