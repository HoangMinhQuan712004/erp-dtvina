import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'audit-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// The audit trail of docs/design/audit.md and its retention per group (server/audit/service.ts).
describeMigration('202611211000_create_audit', {
  sources,
  up: async ({ connection, expectCollection }) => {
    const events = await expectCollection('auditEvents').toExist();
    expect(events.primaryKey).toEqual(['id']);
    for (const field of [
      'occurredAt',
      'category',
      'actorType',
      'action',
      'result',
      'source',
    ])
      await expectCollection('auditEvents').toHaveField(field, {
        nullable: false,
      });
    for (const field of [
      'actorId',
      'objectId',
      'changes',
      'ip',
      'sessionId',
      'requestId',
      'importId',
    ])
      await expectCollection('auditEvents').toHaveField(field, {
        nullable: true,
      });
    const retention = await expectCollection('auditRetention').toExist();
    expect(retention.primaryKey).toEqual(['category']);

    await connection.query
      .insertInto('auditEvents')
      .values({
        id: '1',
        occurredAt: new Date(),
        category: 'data',
        actorType: 'system',
        action: 'record.create',
        result: 'success',
        source: 'system',
        changes: JSON.stringify({ fields: { a: { from: null, to: 1 } } }),
      })
      .execute();
    await connection.query
      .insertInto('auditRetention')
      .values({ category: 'data', days: null })
      .execute();
    // One retention row per group.
    await expect(
      connection.query
        .insertInto('auditRetention')
        .values({ category: 'data', days: 30 })
        .execute(),
    ).rejects.toThrow();
  },
  down: async ({ expectCollection }) => {
    await expectCollection('auditEvents').not.toExist();
    await expectCollection('auditRetention').not.toExist();
  },
});
