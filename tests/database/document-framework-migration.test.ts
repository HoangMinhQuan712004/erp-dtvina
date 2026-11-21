import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'document-framework-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// The chain tables of server/documents/chain.ts.
describeMigration('202611211300_create_document_framework', {
  sources,
  up: async ({ connection, expectCollection }) => {
    expect(
      (await expectCollection('docRegistry').toExist()).primaryKey,
    ).toEqual(['key']);
    expect((await expectCollection('docLinks').toExist()).primaryKey).toEqual([
      'id',
    ]);
    expect(
      (await expectCollection('docChainClosure').toExist()).primaryKey,
    ).toEqual(['ancestorKey', 'descendantKey']);
    const now = new Date();
    await connection.query
      .insertInto('docRegistry')
      .values({
        key: 'A:1',
        type: 'A',
        recordId: '1',
        scopeUserIds: ['u1'],
        scopeUnitIds: [],
        createdAt: now,
      })
      .execute();
    const row = await connection.query
      .selectFrom('docRegistry')
      .select(['scopeUserIds', 'number', 'status'])
      .where('key', '=', 'A:1')
      .executeTakeFirst<Record<string, unknown>>();
    expect(row?.number ?? null).toBeNull();
    expect(JSON.stringify(row?.scopeUserIds)).toContain('u1');
    const pair = { ancestorKey: 'A:1', descendantKey: 'B:2', depth: 1 };
    await connection.query.insertInto('docChainClosure').values(pair).execute();
    // One row per pair: the shortest depth is kept by the writer, not duplicated.
    await expect(
      connection.query.insertInto('docChainClosure').values(pair).execute(),
    ).rejects.toThrow();
  },
  down: async ({ expectCollection }) => {
    for (const name of ['docRegistry', 'docLinks', 'docChainClosure'])
      await expectCollection(name).not.toExist();
  },
});
