import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const directory = path.resolve(
  import.meta.dirname,
  '../../database/main/migrations',
);
const sources: readonly MigrationSource[] = [
  { packageName: 'excel-dispatched-test', directory },
];

// `excelTasks.dispatchedAt` (`.agents/rules/import-export.md`, "Submission keys"): a task that existed before is
// marked handed over, so a retry answered from its receipt never queues it a second time.
describeMigration('202611231000_excel_task_dispatched', {
  sources,
  before: async ({ connection }) => {
    await connection.query
      .insertInto('excelTasks')
      .values({
        id: 'before-dispatched',
        kind: 'export',
        seq: null,
        typeKey: 'A',
        status: 'queued',
        userId: 'u1',
        processed: 0,
        createdAt: new Date(),
      })
      .execute();
  },
  up: async ({ connection, expectCollection }) => {
    await expectCollection('excelTasks').toHaveField('dispatchedAt', {
      nullable: true,
    });
    const row = await connection.query
      .selectFrom('excelTasks')
      .select(['dispatchedAt'])
      .where('id', '=', 'before-dispatched')
      .executeTakeFirst<{ dispatchedAt: unknown }>();
    expect(row?.dispatchedAt).not.toBeNull();
  },
  down: async ({ expectCollection }) => {
    await expectCollection('excelTasks').not.toHaveField('dispatchedAt');
  },
});
