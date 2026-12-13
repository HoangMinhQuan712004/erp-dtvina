import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'system-status-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// Tình trạng hệ thống: one row per check, and the one row the backup script writes.
describeMigration('202612121000_system_status', {
  sources,
  up: async ({ connection, expectCollection }) => {
    expect(
      (await expectCollection('systemStatusChecks').toExist()).primaryKey,
    ).toEqual(['checkKey']);
    expect(
      (await expectCollection('systemBackupRuns').toExist()).primaryKey,
    ).toEqual(['id']);
    const now = new Date();
    const check = {
      checkKey: 'backup',
      level: 'down',
      detail: '{"code":"failed","params":{}}',
      downStreak: 1,
      checkedAt: now,
      levelChangedAt: now,
      alertedAt: null,
      version: 1,
    };
    await connection.query
      .insertInto('systemStatusChecks')
      .values(check)
      .execute();
    await expect(
      connection.query.insertInto('systemStatusChecks').values(check).execute(),
    ).rejects.toThrow();
    // A failed run has no size.
    await connection.query
      .insertInto('systemBackupRuns')
      .values({
        id: 'latest',
        finishedAt: now,
        ok: false,
        sizeBytes: null,
        offsite: false,
      })
      .execute();
  },
  down: async ({ expectCollection }) => {
    await expectCollection('systemStatusChecks').not.toExist();
    await expectCollection('systemBackupRuns').not.toExist();
  },
});

// The last time an alert went out: only ever set, so it outlives the outage (`alertedAt` is cleared when it ends).
describeMigration('202612121700_system_status_last_alert', {
  sources,
  up: async ({ connection, expectCollection }) => {
    await expectCollection('systemStatusChecks').toExist();
    const now = new Date();
    // The migration is applied again after the roll back, so the row of the first round may still be there.
    await connection.query
      .deleteFrom('systemStatusChecks')
      .where('checkKey', '=', 'disk')
      .execute();
    await connection.query
      .insertInto('systemStatusChecks')
      .values({
        checkKey: 'disk',
        level: 'ok',
        detail: '{"code":"ok","params":{}}',
        downStreak: 0,
        checkedAt: now,
        levelChangedAt: now,
        alertedAt: null,
        lastAlertedAt: now,
        version: 1,
      })
      .execute();
    const rows = await connection.query
      .selectFrom('systemStatusChecks')
      .select(['checkKey', 'lastAlertedAt'])
      .where('checkKey', '=', 'disk')
      .execute<{ checkKey: string; lastAlertedAt: unknown }>();
    expect(rows[0]?.lastAlertedAt).not.toBeNull();
  },
  down: async ({ connection }) => {
    // The column is gone again; the rows of the earlier migration stay.
    await expect(
      connection.query
        .selectFrom('systemStatusChecks')
        .select(['lastAlertedAt'] as never)
        .execute(),
    ).rejects.toThrow();
  },
});
