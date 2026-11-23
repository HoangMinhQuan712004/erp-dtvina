import path from 'node:path';
import type { MigrationSource, QueryAdapter } from '@nocobase/db';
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
    await connection.query.insertInto('user').values(person('before')).execute();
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
    await connection.query.deleteFrom('user').where('id', '=', 'after').execute();
  },
});
