import type { DatabaseConnection } from '@nocobase/db';

import { RECORD_ID, recordNames } from '../documents/record-names.js';
import type { DocumentRegistry } from '../documents/registry.js';

type Values = Record<string, unknown>;

const text = (value: unknown): string =>
  typeof value === 'string' ? value : '';

/** The header and every line row of a print's data; `id` is the record's own and no paper's words. */
function places(data: Values): Values[] {
  return [
    data,
    ...Object.values(data).flatMap((value) =>
      Array.isArray(value)
        ? value.filter(
            (row): row is Values => Boolean(row) && typeof row === 'object',
          )
        : [],
    ),
  ];
}

/**
 * Some fields hold the id of another record as plain words (`asset` of a movement, `referenceName` of an invoice it was made
 * from): the paper names that record instead, an asset by its number and name, anything else by its number. An id nobody can
 * name prints blank, and so does a `referenceDoctype`, a code of the application that the number already says.
 */
export async function readableIds(
  connection: DatabaseConnection,
  registry: DocumentRegistry,
  data: Values,
): Promise<Values> {
  const rows = places(data);
  const wanted = new Set<string>();
  for (const row of rows)
    for (const [name, value] of Object.entries(row)) {
      if (name !== 'id' && RECORD_ID.test(text(value))) wanted.add(text(value));
      if (name === 'referenceDoctype' && registry.get(text(value)))
        row[name] = '';
    }
  if (!wanted.size) return data;
  const names = await recordNames(connection, registry, wanted);
  for (const row of rows)
    for (const [name, value] of Object.entries(row))
      if (name !== 'id' && RECORD_ID.test(text(value)))
        row[name] = names.get(text(value)) ?? '';
  return data;
}
