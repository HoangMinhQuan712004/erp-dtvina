import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'notice-outbox-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// The notice outbox (perf-background.md, B1): notices written with the business transaction, sent by a job.
describeMigration('202611231100_create_notice_outbox', {
  sources,
  up: async ({ connection, expectCollection }) => {
    expect(
      (await expectCollection('noticeOutbox').toExist()).primaryKey,
    ).toEqual(['id']);
    await expectCollection('noticeOutbox').toHaveIndex(['status', 'createdAt']);
    await expectCollection('noticeOutbox').toHaveIndex(['scope', 'status']);
    await expectCollection('noticeOutbox').toHaveIndex(['status', 'doneAt']);
    const now = new Date();
    const row = {
      id: randomUUID(),
      source: 'approval',
      scope: 'approval:run:r1',
      notices: JSON.stringify([{ key: 'approval:task:t1' }]),
      status: 'pending',
      attempts: 0,
      abandoned: 0,
      leaseUntil: null,
      leaseToken: null,
      createdAt: now,
      doneAt: null,
    };
    await connection.query.insertInto('noticeOutbox').values(row).execute();
    // The lease: a conditional update takes the row once.
    const lease = {
      leaseUntil: new Date(now.getTime() + 60_000),
      leaseToken: 'token',
      attempts: 1,
    };
    const first = await connection.query
      .updateTable('noticeOutbox')
      .set(lease)
      .where('id', '=', row.id)
      .where('attempts', '=', 0)
      .execute();
    const second = await connection.query
      .updateTable('noticeOutbox')
      .set(lease)
      .where('id', '=', row.id)
      .where('attempts', '=', 0)
      .execute();
    expect([first.updatedCount, second.updatedCount]).toEqual([1, 0]);
    const read = await connection.query
      .selectFrom('noticeOutbox')
      .selectAll()
      .where('id', '=', row.id)
      .executeTakeFirst<{ notices: string; attempts: unknown }>();
    expect(JSON.parse(read!.notices)).toEqual([{ key: 'approval:task:t1' }]);
    expect(Number(read!.attempts)).toBe(1);
    // The notices are required.
    await expect(
      connection.query
        .insertInto('noticeOutbox')
        .values({ ...row, id: randomUUID(), notices: null })
        .execute(),
    ).rejects.toThrow();
  },
  down: async ({ expectCollection }) => {
    await expectCollection('noticeOutbox').not.toExist();
  },
});
