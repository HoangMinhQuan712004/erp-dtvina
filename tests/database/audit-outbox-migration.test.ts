import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'audit-outbox-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// The audit outbox (decisions-summary.md #1): notes of plugin-answered actions, swept oldest first.
describeMigration('202611221200_create_audit_outbox', {
  sources,
  up: async ({ connection, expectCollection }) => {
    expect(
      (await expectCollection('auditOutbox').toExist()).primaryKey,
    ).toEqual(['id']);
    await expectCollection('auditOutbox').toHaveIndex(['createdAt']);
    const row = {
      id: randomUUID(),
      provisional: JSON.stringify({ row: { id: 'x' }, links: [] }),
      final: null,
      createdAt: new Date(),
    };
    await connection.query.insertInto('auditOutbox').values(row).execute();
    const read = await connection.query
      .selectFrom('auditOutbox')
      .selectAll()
      .where('id', '=', row.id)
      .executeTakeFirst<{ provisional: string; final: string | null }>();
    expect(JSON.parse(read!.provisional)).toEqual({
      row: { id: 'x' },
      links: [],
    });
    expect(read?.final).toBeNull();
    // The provisional row is required.
    await expect(
      connection.query
        .insertInto('auditOutbox')
        .values({ ...row, id: randomUUID(), provisional: null })
        .execute(),
    ).rejects.toThrow();
  },
  down: async ({ expectCollection }) => {
    await expectCollection('auditOutbox').not.toExist();
  },
});
