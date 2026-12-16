// @vitest-environment node
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import type { DatabaseConnection, MigrationContext } from '@nocobase/db';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  documentRegistryToken,
  type DocumentType,
  catalogRelation,
} from '../../server/documents/registry.js';
import { filterableColumns, registerFakeTypes } from './documents-fixture.js';
import listIndexes from '../../database/main/migrations/202612162200_stock_list_indexes.js';

/**
 * Every column a list filters on has an index (build-plan.md, phase 6g; `.agents/rules/documents.md`): each registered
 * type's filterable fields, and each line table's foreign key and filterable fields. On PostgreSQL, text fields that
 * filter with "contains" also need a trigram GIN index on `lower(column)`, which is what the repository compiles, and
 * the search column `searchText` a trigram GIN index of its own. Every table also has an index on exactly
 * `(created_at, id)`, the default order of a list (docs/design/perf-database.md 1c).
 *
 * The application registers its real types at start; the fake ones are added afterwards to check the check itself.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const snake = (name: string) =>
  name.replace(/[A-Z]/gu, (letter) => `_${letter.toLowerCase()}`);

async function missingIndexes(
  connection: DatabaseConnection,
  type: DocumentType,
): Promise<string[]> {
  const missing: string[] = [];
  const check = async (
    collection: string,
    columns: readonly { name: string; text: boolean }[],
  ) => {
    const physical = await connection.collections.getPhysical(collection);
    if (!physical) {
      missing.push(`${collection}: no table`);
      return;
    }
    for (const column of columns) {
      const name = snake(column.name);
      const led = physical.indexes.some(
        (index) => index.keys[0]?.columnName === name,
      );
      if (!led) missing.push(`${collection}.${column.name}`);
      if (column.text && connection.dialect === 'postgres') {
        const trigram = physical.indexes.some(
          (index) =>
            index.method === 'gin' &&
            index.keys.some((key) => key.expression?.includes(name)),
        );
        if (!trigram) missing.push(`${collection}.${column.name} (trigram)`);
      }
    }
  };
  const isText = (field?: { type: string }) =>
    field?.type === 'string' || field?.type === 'text';
  // The default order `createdAt`, then `id` (perf-database.md 1c): an index on exactly these two, in this order.
  const table = await connection.collections.getPhysical(type.collection);
  if (
    table &&
    !table.indexes.some(
      (index) =>
        index.keys.length === 2 &&
        index.keys[0]?.columnName === 'created_at' &&
        index.keys[1]?.columnName === 'id',
    )
  )
    missing.push(`${type.collection}: (created_at, id)`);
  // Deleting a catalog record looks up every column naming it, filterable or not.
  const catalogColumns = (fields: DocumentType['fields']) =>
    Object.entries(fields)
      .filter(([, field]) => field.type === 'catalog')
      .map(([name]) => name);
  await check(
    type.collection,
    [
      ...new Set([...filterableColumns(type), ...catalogColumns(type.fields)]),
    ].map((name) => ({
      name,
      // Free text gets "contains"; ids, codes and statuses are chosen from lists.
      text:
        isText(type.fields[name]) &&
        !type.fields[name]?.ref &&
        !['status', 'number', 'code', 'ownerId', 'unitId'].includes(name),
    })),
  );
  // The search column (phase 6h): "contains" on it needs a trigram GIN on PostgreSQL; nothing to check elsewhere.
  if (connection.dialect === 'postgres') {
    const physical = await connection.collections.getPhysical(type.collection);
    const trigram = physical?.indexes.some(
      (index) =>
        index.method === 'gin' &&
        index.keys.some(
          (key) =>
            key.columnName === 'search_text' ||
            key.expression?.includes('search_text'),
        ),
    );
    if (!trigram) missing.push(`${type.collection}.searchText (trigram)`);
  }
  const definition = await connection.collections.get(type.collection);
  // The list sorts a catalog column by the named record's code through this relation.
  for (const name of catalogColumns(type.fields))
    if (
      !definition?.fields?.some((field) => field.name === catalogRelation(name))
    )
      missing.push(`${type.collection}.${name}: no belongsTo relation`);
  for (const line of type.lines) {
    const relation = definition?.fields?.find(
      (field) => field.name === line.key,
    );
    const foreignKey =
      relation && 'foreignKey' in relation ? relation.foreignKey : undefined;
    if (!foreignKey) {
      missing.push(`${type.collection}.${line.key}: no hasMany relation`);
      continue;
    }
    await check(line.collection, [
      { name: foreignKey, text: false },
      ...Object.entries(line.fields)
        .filter(([, field]) => field.filterable || field.type === 'catalog')
        .map(([name, field]) => ({
          name,
          text: isText(field) && !field.ref,
        })),
    ]);
    // A field kept unique within a record has the unique index on `(foreign key, field)`.
    const physical = await connection.collections.getPhysical(line.collection);
    for (const name of line.unique ?? [])
      if (
        !physical?.indexes.some(
          (index) =>
            index.unique &&
            index.keys.map((key) => key.columnName).join() ===
              `${snake(foreignKey)},${snake(name)}`,
        )
      )
        missing.push(`${line.collection}.${name} (unique)`);
  }
  return missing;
}

test('every filterable column of every registered type has an index', async ({
  app,
  database,
  connection,
}) => {
  const registry = app.container.resolve(documentRegistryToken);
  // Every type is checked before the first failure is reported, so that one run lists them all.
  const gaps: { type: string; missing: string[] }[] = [];
  for (const type of registry.list()) {
    const missing = await missingIndexes(connection, type);
    if (missing.length) gaps.push({ type: type.key, missing });
  }
  expect(gaps).toEqual([]);
  // The check finds what it should on the fakes: indexed as the rule asks, apart from Postgres-only trigram indexes.
  const fakes = await registerFakeTypes(app, database);
  // The fake types are tables made at run time without the PostgreSQL-only trigram indexes, so those entries are set aside here;
  // the registered types above are held to them.
  const withoutTrigram = (list: string[]) =>
    list.filter((entry) => !entry.endsWith('(trigram)'));
  for (const type of fakes)
    expect(withoutTrigram(await missingIndexes(connection, type))).toEqual([]);
  // And reports a filterable column without one.
  const a = fakes[0]!;
  expect(
    withoutTrigram(
      await missingIndexes(connection, {
        ...a,
        fields: {
          ...a.fields,
          price: { ...a.fields.price!, filterable: true },
        },
      }),
    ),
  ).toEqual(['testDocA.price']);
  // And a table whose `(created_at, id)` index is a plain `(created_at)` one.
  const physical = (await connection.collections.getPhysical(a.collection))!;
  const created = physical.indexes.find(
    (index) => index.keys[0]?.columnName === 'created_at',
  )!;
  await database.builder().alterCollection(a.collection, (c) => {
    c.index(['createdAt'], { name: `${created.name}_plain` });
  });
  await database.builder().alterCollection(a.collection, (c) => {
    c.dropIndex(created.name);
  });
  expect(withoutTrigram(await missingIndexes(connection, a))).toEqual([
    'testDocA: (created_at, id)',
  ]);
});

test('the stock list indexes go down and up', async ({
  app,
  database,
  connection,
}) => {
  const registry = app.container.resolve(documentRegistryToken);
  const batch = registry.get('batch')!;
  const context = {
    builder: database.builder(),
    connection,
  } as unknown as MigrationContext;
  await listIndexes.down(context);
  expect(await missingIndexes(connection, batch)).toEqual(
    expect.arrayContaining(['batches.name']),
  );
  await listIndexes.up(context);
  expect(await missingIndexes(connection, batch)).toEqual([]);
});
