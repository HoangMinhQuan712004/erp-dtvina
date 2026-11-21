import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'record-comments-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// Comments of the record page (build-plan.md, phase 11): one table for every type, paged newest first by keyset.
describeMigration('202611221000_create_record_comments', {
  sources,
  up: async ({ connection, expectCollection }) => {
    expect(
      (await expectCollection('recordComments').toExist()).primaryKey,
    ).toEqual(['id']);
    await expectCollection('recordComments').toHaveIndex([
      'type',
      'recordId',
      'createdAt',
      'id',
    ]);
    const now = new Date();
    const row = {
      id: randomUUID(),
      type: 'A',
      recordId: randomUUID(),
      authorId: 'u1',
      body: 'x'.repeat(4000),
      mentions: '|u2|u3|',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    await connection.query.insertInto('recordComments').values(row).execute();
    const read = await connection.query
      .selectFrom('recordComments')
      .selectAll()
      .where('id', '=', row.id)
      .executeTakeFirst<{ body: string; mentions: string }>();
    expect(read?.body).toHaveLength(4000);
    expect(read?.mentions).toBe('|u2|u3|');
    // The body is required.
    await expect(
      connection.query
        .insertInto('recordComments')
        .values({ ...row, id: randomUUID(), body: null })
        .execute(),
    ).rejects.toThrow();
  },
  down: async ({ expectCollection }) => {
    await expectCollection('recordComments').not.toExist();
  },
});
