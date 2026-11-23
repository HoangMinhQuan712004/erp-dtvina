import path from 'node:path';
import type {
  DatabaseConnection,
  MigrationSource,
  QueryAdapter,
} from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  // The `user` table the triggers watch.
  {
    packageName: '@nocobase/app-plugin-authentication',
    directory: path.resolve(
      import.meta.dirname,
      '../../node_modules/@nocobase/app-plugin-authentication/dist/database/migrations',
    ),
  },
  {
    packageName: 'cache-stamps-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const person = (id: string) => ({
  id,
  name: `Người ${id}`,
  username: id,
  email: `${id}@example.test`,
  emailVerified: false,
  kind: 'person',
  createdAt: new Date(),
  updatedAt: new Date(),
});

async function version(query: QueryAdapter): Promise<number> {
  const row = await query
    .selectFrom('erpCacheStamps')
    .select('version')
    .where('key', '=', 'users')
    .executeTakeFirst<{ version: unknown }>();
  return Number(row?.version);
}

// The user directory's stamp (perf-database.md, section 4): a counter the `user` table's triggers raise.
describeMigration('202611231200_create_cache_stamps', {
  sources,
  before: async ({ connection }) => {
    await connection.query
      .insertInto('user')
      .values(person('before'))
      .execute();
  },
  up: async ({ connection, expectCollection }) => {
    expect(
      (await expectCollection('erpCacheStamps').toExist()).primaryKey,
    ).toEqual(['key']);
    const query = connection.query;
    const start = await version(query);
    expect(start).toBe(0);
    // Every change the directory holds raises it, in the writing statement.
    await query.insertInto('user').values(person('a')).execute();
    expect(await version(query)).toBe(start + 1);
    await query
      .updateTable('user')
      .set({ name: 'Trần Thị B' })
      .where('id', '=', 'a')
      .execute();
    expect(await version(query)).toBe(start + 2);
    await query
      .updateTable('user')
      .set({ disabledAt: new Date() })
      .where('id', '=', 'a')
      .execute();
    expect(await version(query)).toBe(start + 3);
    await query
      .updateTable('user')
      .set({ deletedAt: new Date() })
      .where('id', '=', 'before')
      .execute();
    expect(await version(query)).toBe(start + 4);
    // A column the directory does not hold leaves it alone.
    await query
      .updateTable('user')
      .set({ updatedAt: new Date(), description: 'x' })
      .where('id', '=', 'a')
      .execute();
    expect(await version(query)).toBe(start + 4);
    await query.deleteFrom('user').where('id', '=', 'a').execute();
    expect(await version(query)).toBe(start + 5);
    // A rolled-back write leaves the version as it was.
    await expect(
      connection.transaction(async (tx) => {
        await tx.query.insertInto('user').values(person('gone')).execute();
        throw new Error('roll back');
      }),
    ).rejects.toThrow('roll back');
    expect(await version(query)).toBe(start + 5);
    if (connection.dialect === 'postgres') await postgresChecks(connection);
  },
  down: async ({ connection, expectCollection }) => {
    await expectCollection('erpCacheStamps').not.toExist();
    // No trigger is left behind to write into the dropped table.
    await connection.query.insertInto('user').values(person('after')).execute();
    await connection.query
      .updateTable('user')
      .set({ name: 'Sau' })
      .where('id', '=', 'after')
      .execute();
    await connection.query
      .deleteFrom('user')
      .where('id', '=', 'after')
      .execute();
  },
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type KnexRaw = { raw<T = unknown>(sql: string): Promise<T> };
type Knex = KnexRaw & {
  transaction<T>(work: (trx: KnexRaw) => Promise<T>): Promise<T>;
};

/**
 * PostgreSQL's trigger runs at COMMIT, once per transaction, and depends on no column (perf-database.md section 4,
 * review of 2026-11-23).
 */
async function postgresChecks(connection: DatabaseConnection): Promise<void> {
  const query = connection.query;
  const start = await version(query);
  await query
    .insertInto('user')
    .values([person('p1'), person('p2')])
    .execute();
  // One raise for the whole transaction, visible only once it commits: neither the writer nor another session sees a
  // new version while the new rows are not yet visible to everyone.
  await connection.transaction(async (tx) => {
    for (const id of ['p1', 'p2'])
      await tx.query
        .updateTable('user')
        .set({ name: `Đổi ${id}` })
        .where('id', '=', id)
        .execute();
    expect(await version(tx.query)).toBe(start + 1);
    expect(await version(query)).toBe(start + 1);
  });
  expect(await version(query)).toBe(start + 2);

  // Two transactions writing people in opposite orders: the second waits for the first's row, never for the counter.
  // With the counter raised in each writing statement, the first held the counter row and this deadlocked.
  const rename = (tx: DatabaseConnection, id: string, name: string) =>
    tx.query.updateTable('user').set({ name }).where('id', '=', id).execute();
  let second: Promise<unknown> | undefined;
  const first = connection.transaction(async (tx) => {
    await rename(tx, 'p1', 'T1 p1');
    second = connection.transaction(async (other) => {
      await rename(other, 'p2', 'T2 p2');
      await sleep(300);
    });
    second.catch(() => undefined);
    await sleep(100);
    await rename(tx, 'p2', 'T1 p2');
  });
  await expect(first).resolves.toBeUndefined();
  await expect(second).resolves.toBeUndefined();
  expect(await version(query)).toBe(start + 4);

  // A later Authentication plugin migration may retype or drop a watched column. Run in a transaction that is rolled
  // back (PostgreSQL DDL is transactional), so the schema compared after `down` is the plugin's own;
  // `SET CONSTRAINTS ALL IMMEDIATE` fires the deferred trigger before the end.
  const knex = await connection.client<Knex>();
  const stampIn = async (trx: KnexRaw) =>
    Number(
      (
        await trx.raw<{ rows: { version: unknown }[] }>(
          `SELECT version FROM erp_cache_stamps WHERE key = 'users'`,
        )
      ).rows[0]?.version,
    );
  const rolledBack = (work: (trx: KnexRaw) => Promise<void>) =>
    knex
      .transaction(async (trx) => {
        await work(trx);
        throw new Error('undo the DDL');
      })
      .catch((error: Error) => {
        if (error.message !== 'undo the DDL') throw error;
      });
  await rolledBack(async (trx) => {
    await trx.raw('ALTER TABLE "user" ALTER COLUMN "name" TYPE varchar(300)');
    await trx.raw('ALTER TABLE "user" DROP COLUMN "username"');
    await trx.raw('SET CONSTRAINTS ALL IMMEDIATE');
    await trx.raw(
      `UPDATE "user" SET name = 'Sau khi đổi kiểu' WHERE id = 'p1'`,
    );
    await trx.raw(`UPDATE "user" SET name = 'Lần hai' WHERE id = 'p2'`);
    // Once per transaction.
    expect(await stampIn(trx)).toBe(start + 5);
  });
  // TRUNCATE, which row triggers never see.
  await rolledBack(async (trx) => {
    await trx.raw('TRUNCATE "user" CASCADE');
    expect(await stampIn(trx)).toBe(start + 5);
  });
  expect(await version(query)).toBe(start + 4);
  // `up` runs twice (applies, rolls back, applies again).
  await query.deleteFrom('user').where('id', 'in', ['p1', 'p2']).execute();
}
