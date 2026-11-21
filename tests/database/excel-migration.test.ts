import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { loadMigrations, type MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect, test } from 'vitest';

const directory = path.resolve(
  import.meta.dirname,
  '../../database/main/migrations',
);
const sources: readonly MigrationSource[] = [
  { packageName: 'excel-test', directory },
];

// Excel import and export (build-plan.md, phase 12): tasks, the records an import wrote, and the settings.
describeMigration('202611221000_create_excel', {
  sources,
  up: async ({ connection, expectCollection }) => {
    expect((await expectCollection('excelTasks').toExist()).primaryKey).toEqual(
      ['id'],
    );
    expect(
      (await expectCollection('excelImportRecords').toExist()).primaryKey,
    ).toEqual(['id']);
    expect(
      (await expectCollection('excelSettings').toExist()).primaryKey,
    ).toEqual(['key']);
    await expectCollection('excelTasks').toHaveIndex(['kind', 'seq'], {
      unique: true,
    });
    await expectCollection('excelTasks').toHaveIndex(['userId', 'createdAt']);
    await expectCollection('excelImportRecords').toHaveIndex([
      'taskId',
      'sort',
    ]);
    // `up` runs again after `down`, on fresh tables: ids of this run only.
    const task = (seq: number | null) => ({
      id: randomUUID(),
      kind: 'import',
      seq,
      typeKey: 'A',
      status: 'completed',
      userId: 'u1',
      processed: 0,
      createdAt: new Date(),
    });
    await connection.query.insertInto('excelTasks').values(task(1)).execute();
    // One number per import.
    await expect(
      connection.query.insertInto('excelTasks').values(task(1)).execute(),
    ).rejects.toThrow();
    // Previews and exports carry no number, as many as there are.
    await connection.query
      .insertInto('excelTasks')
      .values([task(null), task(null)])
      .execute();
  },
  down: async ({ expectCollection }) => {
    await expectCollection('excelTasks').not.toExist();
    await expectCollection('excelImportRecords').not.toExist();
    await expectCollection('excelSettings').not.toExist();
  },
});

// Two migrations share the timestamp 202611221000. The loader orders by the whole file name, so `create_excel` always
// runs before `create_record_comments`; neither reads the other's table, so the order only has to be stable.
test('migrations sharing 202611221000 apply in a fixed order', async () => {
  const names = (await loadMigrations({ directory })).map(
    (migration) => migration.name,
  );
  const shared = names.filter((name) => name.startsWith('202611221000_'));
  expect(shared).toEqual([
    '202611221000_create_excel',
    '202611221000_create_record_comments',
  ]);
  expect(names.indexOf('202611221000_create_excel')).toBeLessThan(
    names.indexOf('202611221000_create_record_comments'),
  );
});
