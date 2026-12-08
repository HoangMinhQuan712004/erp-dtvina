import type { DatabaseConnection } from '@nocobase/db';
import { createDatabaseTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

// @nocobase/db 1.0.0-beta.32 shares the Collection resolutions of committed transactions itself
// (TransactionCollectionCache / CommittedCollectionCache), which is what patches/@nocobase__db@1.0.0-beta.29.patch
// added to beta.29; the application's patch is now only the `snakeCase` memo (.agents/rules/database.md). What stays
// tested here is what the application depends on from that sharing: a change of the table or its metadata, whichever
// way it is made, is seen by the next transaction, and sequential transactions do not inspect the table again.
const test = createDatabaseTest();

const ALL = { read: true, create: true, update: true, delete: true } as const;
const probe = (connection: DatabaseConnection) =>
  connection.repository('cacheProbe').withPolicy(ALL);

async function createProbe(connection: DatabaseConnection) {
  await connection.builder.createCollection('cacheProbe', (c) => {
    c.string('id', { length: 64 }).notNull();
    c.string('name', { length: 50 }).nullable();
    c.primary('id', { name: 'pk_cache_probe' });
  });
}

const write = (
  connection: DatabaseConnection,
  values: Record<string, unknown>,
) => connection.transaction((tx) => probe(tx).createOne({ values }));

const read = (connection: DatabaseConnection, id: string) =>
  connection.transaction((tx) => probe(tx).findOne({ filter: { id } }));

test('a column the builder adds outside a migration is written next', async ({
  connection,
}) => {
  await createProbe(connection);
  await write(connection, { id: 'a', name: 'A' });
  await connection.builder.alterCollection('cacheProbe', (c) => {
    c.string('later', { length: 50 }).nullable();
  });
  await write(connection, { id: 'b', later: 'yes' });
  expect((await read(connection, 'b'))?.later).toBe('yes');
});

test('metadata changed in a transaction is read by the next one', async ({
  connection,
}) => {
  await createProbe(connection);
  await write(connection, { id: 'a', name: 'A' });
  await connection.transaction(async (tx) => {
    await tx.collectionMetadata.updateCollection('cacheProbe', {
      title: 'Probe',
    });
  });
  const title = await connection.transaction(
    async (tx) => (await tx.collections.get('cacheProbe'))?.title,
  );
  expect(title).toBe('Probe');
  await connection.collectionMetadata.updateCollection('cacheProbe', {
    title: 'Probe again',
  });
  expect(
    await connection.transaction(
      async (tx) => (await tx.collections.get('cacheProbe'))?.title,
    ),
  ).toBe('Probe again');
});

test('metadata changed in a savepoint is read after the commit', async ({
  connection,
}) => {
  await createProbe(connection);
  await write(connection, { id: 'a', name: 'A' });
  await connection.transaction(async (tx) => {
    await probe(tx).findOne({ filter: { id: 'a' } });
    await tx.transaction(async (inner) => {
      await inner.collectionMetadata.updateCollection('cacheProbe', {
        title: 'In a savepoint',
      });
    });
    expect((await tx.collections.get('cacheProbe'))?.title).toBe(
      'In a savepoint',
    );
  });
  expect(
    await connection.transaction(
      async (tx) => (await tx.collections.get('cacheProbe'))?.title,
    ),
  ).toBe('In a savepoint');
});

test('sequential transactions do not inspect the table again', async ({
  connection,
}) => {
  await createProbe(connection);
  await write(connection, { id: 'a', name: 'A' });
  const knex = await connection.client<{
    on(event: 'query', listener: (query: { sql: string }) => void): void;
    removeListener(
      event: 'query',
      listener: (query: { sql: string }) => void,
    ): void;
  }>();
  const catalog =
    /information_schema|pg_catalog|pragma_|sqlite_schema|sqlite_master|__nocobase_collection_metadata\b/iu;
  const perTransaction: number[] = [];
  for (const id of ['b', 'c', 'd']) {
    const seen: string[] = [];
    const listener = (query: { sql: string }) => seen.push(query.sql);
    knex.on('query', listener);
    try {
      await write(connection, { id, name: id });
    } finally {
      knex.removeListener('query', listener);
    }
    perTransaction.push(seen.filter((sql) => catalog.test(sql)).length);
  }
  // Before the shared resolutions, each transaction read the metadata document and inspected the table for every
  // Collection it touched (17 ms per inspection on PostgreSQL, two per record of an Excel import).
  expect(perTransaction).toEqual([0, 0, 0]);
});
