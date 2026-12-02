import path from 'node:path';
import { createMigrator, type DatabaseConnection } from '@nocobase/db';
import { createDatabaseTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

// patches/@nocobase__db@1.0.0-beta.29.patch (.agents/rules/database.md): transactions reuse the Collection
// resolutions earlier committed transactions made. These tests prove the shared resolutions never outlive a change of
// the table or its metadata, whichever way the change is made, and that a rolled-back change leaves nothing behind.
const test = createDatabaseTest();

// MySQL, OceanBase and Oracle commit DDL at once, so a schema change inside a transaction survives its rollback there
// (with or without the patch). What the patch owes on them is the cleared shared set: the next transaction resolves the
// table afresh, as an unpatched one always does.
const ddlCommitsAtOnce = (connection: DatabaseConnection) =>
  ['mysql', 'oceanbase', 'oracle'].includes(connection.dialect);

const fixtures = path.resolve(import.meta.dirname, 'fixtures/collection-cache');

interface Patched {
  readonly sharedResolutions: {
    readonly entries: Map<string, { readonly result: unknown }>;
  };
  readonly collections: { readonly cache: Map<string, unknown> };
}
const shared = (connection: DatabaseConnection) =>
  (connection as unknown as Patched).sharedResolutions.entries;
const localCache = (connection: DatabaseConnection) =>
  (connection as unknown as Patched).collections.cache;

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

async function fieldNames(connection: DatabaseConnection) {
  return connection.transaction(async (tx) =>
    Object.keys((await tx.collections.get('cacheProbe'))?.fields ?? {}),
  );
}

test('a transaction reuses what a committed transaction resolved', async ({
  connection,
}) => {
  await createProbe(connection);
  await write(connection, { id: 'a', name: 'A' });
  const entry = shared(connection).get('cacheProbe');
  expect(entry).toBeDefined();
  await connection.transaction(async (tx) => {
    await probe(tx).createOne({ values: { id: 'b', name: 'B' } });
    expect(localCache(tx).get('cacheProbe')).toBe(entry?.result);
  });
  expect((await read(connection, 'b'))?.name).toBe('B');
});

test('a column a migration adds is written by the next transaction', async ({
  connection,
  database,
}) => {
  await createProbe(connection);
  await write(connection, { id: 'a', name: 'A' });
  expect(shared(connection).has('cacheProbe')).toBe(true);
  const migrate = (name: string) =>
    createMigrator({
      database,
      sources: [{ packageName: 'collection-cache-test', directory: fixtures }],
      tableName: 'collection_cache_test_migrations',
      lockTableName: 'collection_cache_test_migration_lock',
      taskFilter: (task) => task.name === name,
    }).latest();
  // Through the Collection Builder: the metadata version changes as well.
  expect((await migrate('209901010000_add_probe_column')).executed).toEqual([
    '209901010000_add_probe_column',
  ]);
  expect(shared(connection).has('cacheProbe')).toBe(false);
  await write(connection, { id: 'b', migrated: 'by builder' });
  expect((await read(connection, 'b'))?.migrated).toBe('by builder');
  // By raw DDL: no metadata changes, so only the migrator's invalidation after the run tells the cache.
  expect(shared(connection).has('cacheProbe')).toBe(true);
  expect((await migrate('209901010100_add_probe_column_raw')).executed).toEqual(
    ['209901010100_add_probe_column_raw'],
  );
  expect(shared(connection).has('cacheProbe')).toBe(false);
  await write(connection, { id: 'c', rawNote: 'by raw DDL' });
  expect(await read(connection, 'c')).toMatchObject({ rawNote: 'by raw DDL' });
});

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

test('a column added inside a committed transaction is seen after it', async ({
  connection,
}) => {
  await createProbe(connection);
  await write(connection, { id: 'a', name: 'A' });
  await connection.transaction(async (tx) => {
    await tx.builder.alterCollection('cacheProbe', (c) => {
      c.string('inside', { length: 50 }).nullable();
    });
    await probe(tx).createOne({ values: { id: 'b', inside: 'tx' } });
  });
  expect(shared(connection).has('cacheProbe')).toBe(false);
  await write(connection, { id: 'c', inside: 'next' });
  expect((await read(connection, 'c'))?.inside).toBe('next');
});

test('a rolled-back schema change leaves no stale resolution', async ({
  connection,
}) => {
  await createProbe(connection);
  await write(connection, { id: 'a', name: 'A' });
  await expect(
    connection.transaction(async (tx) => {
      await tx.builder.alterCollection('cacheProbe', (c) => {
        c.string('ghost', { length: 50 }).nullable();
      });
      await probe(tx).createOne({ values: { id: 'g', ghost: 'boo' } });
      throw new Error('roll back');
    }),
  ).rejects.toThrow('roll back');
  expect(shared(connection).has('cacheProbe')).toBe(false);
  if (ddlCommitsAtOnce(connection)) {
    await write(connection, { id: 'i', name: 'I' });
    expect((await read(connection, 'i'))?.name).toBe('I');
    return;
  }
  expect(await fieldNames(connection)).not.toContain('ghost');
  await expect(write(connection, { id: 'h', ghost: 'boo' })).rejects.toThrow();
  await write(connection, { id: 'i', name: 'I' });
  expect((await read(connection, 'i'))?.name).toBe('I');
  expect(await read(connection, 'g')).toBeFalsy();
});

test('a savepoint that changed the schema keeps its transaction from sharing', async ({
  connection,
}) => {
  await createProbe(connection);
  await write(connection, { id: 'a', name: 'A' });
  await connection.transaction(async (tx) => {
    await probe(tx).findOne({ filter: { id: 'a' } });
    await expect(
      tx.transaction(async (inner) => {
        await inner.builder.alterCollection('cacheProbe', (c) => {
          c.string('nested', { length: 50 }).nullable();
        });
        throw new Error('roll back the savepoint');
      }),
    ).rejects.toThrow('roll back the savepoint');
    await probe(tx).createOne({ values: { id: 'b', name: 'B' } });
  });
  expect(shared(connection).has('cacheProbe')).toBe(false);
  if (!ddlCommitsAtOnce(connection)) {
    expect(await fieldNames(connection)).not.toContain('nested');
    await connection.transaction(async (tx) => {
      await tx.transaction(async (inner) => {
        await inner.builder.alterCollection('cacheProbe', (c) => {
          c.string('nested', { length: 50 }).nullable();
        });
      });
    });
    expect(shared(connection).has('cacheProbe')).toBe(false);
  }
  await write(connection, { id: 'c', nested: 'kept' });
  expect((await read(connection, 'c'))?.nested).toBe('kept');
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

test('an invalidation during a transaction keeps it from publishing', async ({
  connection,
}) => {
  await createProbe(connection);
  await connection.transaction(async (tx) => {
    await probe(tx).createOne({ values: { id: 'a', name: 'A' } });
    // Another part of the process invalidates while this transaction still holds what it loaded.
    connection.collections.invalidate('cacheProbe');
  });
  expect(shared(connection).has('cacheProbe')).toBe(false);
  await write(connection, { id: 'b', name: 'B' });
  expect(shared(connection).has('cacheProbe')).toBe(true);
});

test('concurrent transactions share correctly', async ({ connection }) => {
  await createProbe(connection);
  await Promise.all(
    Array.from({ length: 12 }, (_, at) =>
      write(connection, { id: `c${at}`, name: `C${at}` }),
    ),
  );
  const count = await connection.transaction(
    async (tx) => (await probe(tx).findMany({})).length,
  );
  expect(count).toBe(12);
  expect(shared(connection).has('cacheProbe')).toBe(true);
});

test('a rolled-back transaction publishes nothing', async ({ connection }) => {
  await createProbe(connection);
  await expect(
    connection.transaction(async (tx) => {
      await probe(tx).createOne({ values: { id: 'a', name: 'A' } });
      throw new Error('roll back');
    }),
  ).rejects.toThrow('roll back');
  expect(shared(connection).has('cacheProbe')).toBe(false);
});

test('a savepoint reads what its enclosing transaction resolved', async ({
  connection,
}) => {
  await createProbe(connection);
  await connection.transaction(async (tx) => {
    await probe(tx).createOne({ values: { id: 'a', name: 'A' } });
    const outer = localCache(tx).get('cacheProbe');
    expect(outer).toBeDefined();
    await tx.transaction(async (inner) => {
      await probe(inner).createOne({ values: { id: 'b', name: 'B' } });
      expect(localCache(inner).get('cacheProbe')).toBe(outer);
      await inner.transaction(async (deeper) => {
        await probe(deeper).findOne({ filter: { id: 'a' } });
        expect(localCache(deeper).get('cacheProbe')).toBe(outer);
      });
    });
  });
  expect((await read(connection, 'b'))?.name).toBe('B');
});

test("a released savepoint's loads are published after the outermost commit only", async ({
  connection,
}) => {
  await createProbe(connection);
  await connection.transaction(async (tx) => {
    await tx.transaction(async (inner) => {
      await probe(inner).createOne({ values: { id: 'a', name: 'A' } });
    });
    // Released, not committed: nothing is shared yet, but the transaction knows it.
    expect(shared(connection).has('cacheProbe')).toBe(false);
    expect(localCache(tx).has('cacheProbe')).toBe(true);
  });
  expect(shared(connection).has('cacheProbe')).toBe(true);
  await connection.transaction(async (tx) => {
    await probe(tx).findOne({ filter: { id: 'a' } });
    expect(localCache(tx).get('cacheProbe')).toBe(
      shared(connection).get('cacheProbe')?.result,
    );
  });
});

test('a rolled-back savepoint, or a rolled-back transaction around a released one, publishes nothing', async ({
  connection,
}) => {
  await createProbe(connection);
  await connection.transaction(async (tx) => {
    await expect(
      tx.transaction(async (inner) => {
        await probe(inner).createOne({ values: { id: 'a', name: 'A' } });
        throw new Error('roll back the savepoint');
      }),
    ).rejects.toThrow('roll back the savepoint');
    expect(localCache(tx).has('cacheProbe')).toBe(false);
  });
  expect(shared(connection).has('cacheProbe')).toBe(false);
  await expect(
    connection.transaction(async (tx) => {
      await tx.transaction(async (inner) => {
        await probe(inner).createOne({ values: { id: 'b', name: 'B' } });
      });
      throw new Error('roll back');
    }),
  ).rejects.toThrow('roll back');
  expect(shared(connection).has('cacheProbe')).toBe(false);
  expect(await read(connection, 'a')).toBeFalsy();
  expect(await read(connection, 'b')).toBeFalsy();
});

test('a column added inside a released savepoint is seen after the commit', async ({
  connection,
}) => {
  await createProbe(connection);
  await write(connection, { id: 'a', name: 'A' });
  await connection.transaction(async (tx) => {
    await probe(tx).findOne({ filter: { id: 'a' } });
    await tx.transaction(async (inner) => {
      await inner.builder.alterCollection('cacheProbe', (c) => {
        c.string('released', { length: 50 }).nullable();
      });
      await probe(inner).createOne({ values: { id: 'b', released: 'in' } });
    });
    await probe(tx).createOne({ values: { id: 'c', released: 'out' } });
  });
  expect(shared(connection).has('cacheProbe')).toBe(false);
  await write(connection, { id: 'd', released: 'next' });
  expect((await read(connection, 'd'))?.released).toBe('next');
  expect((await read(connection, 'b'))?.released).toBe('in');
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

test('a definition is frozen; getResolution still hands out a copy', async ({
  connection,
}) => {
  await createProbe(connection);
  const definition = await connection.collections.get('cacheProbe');
  expect(Object.isFrozen(definition)).toBe(true);
  expect(Object.isFrozen(definition?.fields)).toBe(true);
  expect(() => {
    (definition as { title?: string }).title = 'changed';
  }).toThrow(TypeError);
  expect(await connection.collections.get('cacheProbe')).toBe(definition);
  const resolution = await connection.collections.getResolution('cacheProbe');
  expect(Object.isFrozen(resolution)).toBe(false);
  expect(resolution?.collection).toEqual(definition);
});

test('getPhysical answers from the cached resolution, without inspecting the table again', async ({
  connection,
}) => {
  await createProbe(connection);
  await write(connection, { id: 'a', name: 'A' });
  const fresh = await connection.collections.getPhysical('cacheProbe');
  expect(fresh?.tableName).toBeTruthy();
  const knex = await connection.client<{
    on(event: 'query', listener: (query: { sql: string }) => void): void;
    removeListener(event: 'query', listener: (query: { sql: string }) => void): void;
  }>();
  const seen: string[] = [];
  const listener = (query: { sql: string }) => seen.push(query.sql);
  knex.on('query', listener);
  try {
    // Inside a transaction, twice: neither call reads the catalog or the metadata document.
    const inside = await connection.transaction(async (tx) => {
      const first = await tx.collections.getPhysical('cacheProbe');
      const second = await tx.collections.getPhysical('cacheProbe');
      expect(second).not.toBe(first);
      return first;
    });
    expect(inside).toEqual(fresh);
    expect(
      seen.filter((sql) => /information_schema|pg_catalog|pragma_|sqlite_schema|sqlite_master|__nocobase_collection_metadata\b/iu.test(sql)),
    ).toEqual([]);
  } finally {
    knex.removeListener('query', listener);
  }
  // A copy: changing it changes nothing the next caller sees.
  (fresh as { tableName: string }).tableName = 'changed';
  expect((await connection.collections.getPhysical('cacheProbe'))?.tableName).not.toBe('changed');
  // A column the builder adds shows in the next answer.
  await connection.builder.alterCollection('cacheProbe', (c) => {
    c.string('later', { length: 50 }).nullable();
  });
  const columns = (await connection.collections.getPhysical('cacheProbe')) as {
    columns?: { name: string }[];
  };
  expect(JSON.stringify(columns)).toContain('later');
  expect(await connection.collections.getPhysical('noSuchCollection')).toBeUndefined();
});
