import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentRegistry } from './registry.js';

/** The application's record ids: a random UUID. A person is never shown one. */
export const RECORD_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

/** How a person knows each of these documents: by its number, an asset by its number and name. */
export async function recordNames(
  connection: DatabaseConnection,
  registry: DocumentRegistry,
  ids: ReadonlySet<string>,
): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  const assets = registry.get('asset');
  for (const type of registry.list()) {
    const left = [...ids].filter((id) => !names.has(id));
    if (!left.length) break;
    if (type.kind !== 'document') continue;
    const asset = type === assets;
    const found = await connection.query
      .selectFrom(type.collection)
      .select(asset ? ['id', 'number', 'assetName'] : ['id', 'number'])
      .where('id', 'in', left)
      .execute<Record<string, unknown>>();
    for (const row of found)
      names.set(
        String(row.id),
        [row.number, asset ? row.assetName : null]
          .filter((part) => typeof part === 'string' && part)
          .join(' '),
      );
  }
  return names;
}
