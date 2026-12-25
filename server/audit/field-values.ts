import type { DatabaseConnection } from '@nocobase/db';

import type {
  DocumentFieldDefinition,
  DocumentRegistry,
} from '../documents/registry.js';

/**
 * What the values of a record's own boxes are called, for one audit row: a box naming a catalog record holds its id (a
 * warehouse, a price list), a choice holds its code (`grandTotal`). The record's page shape cannot be relied on for it:
 * the short form leaves boxes out. Only values the row itself holds are looked up.
 */
export async function fieldValues(
  connection: DatabaseConnection,
  registry: DocumentRegistry,
  objectType: string | null | undefined,
  changes: unknown,
): Promise<{
  records: Record<string, string>;
  options: Record<string, Record<string, string>>;
}> {
  const records: Record<string, string> = {};
  const options: Record<string, Record<string, string>> = {};
  const type = objectType ? registry.get(objectType) : undefined;
  if (!type) return { records, options };
  const boxes = new Map<string, DocumentFieldDefinition>([
    ...(type.lines ?? []).flatMap((line) => Object.entries(line.fields)),
    ...Object.entries(type.fields),
  ]);
  const wanted = new Map<string, Set<string>>();
  const walk = (value: unknown, key: string, depth: number) => {
    if (depth > 6) return;
    if (typeof value === 'string') {
      const box = boxes.get(key);
      if (!box || !value) return;
      if (box.options)
        options[key] = Object.fromEntries(
          box.options.map((option) => [option.value, option.title]),
        );
      for (const target of box.catalog
        ? [box.catalog]
        : (box.dynamicLink?.targets ?? [])) {
        const ids = wanted.get(target) ?? new Set<string>();
        wanted.set(target, ids.add(value));
      }
    } else if (value && typeof value === 'object')
      // "from" and "to" are the two values of the box they sit under.
      for (const [name, item] of Object.entries(value))
        walk(item, name === 'from' || name === 'to' ? key : name, depth + 1);
  };
  walk(changes, '', 0);
  for (const [target, ids] of wanted) {
    const catalog = registry.get(target);
    if (!catalog) continue;
    const found = await connection.query
      .selectFrom(catalog.collection)
      .select(['id', 'name'])
      .where('id', 'in', [...ids].slice(0, 500))
      .execute<Record<string, unknown>>();
    for (const row of found)
      if (typeof row.name === 'string' && row.name)
        records[String(row.id)] = row.name;
  }
  return { records, options };
}
