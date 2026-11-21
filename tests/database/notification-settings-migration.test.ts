import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'notification-settings-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// System settings › Thông báo: one row per changed switch, one per rewritten kind and language.
describeMigration('202611221300_create_notification_settings', {
  sources,
  up: async ({ connection, expectCollection }) => {
    expect(
      (await expectCollection('notificationChannelSettings').toExist())
        .primaryKey,
    ).toEqual(['scope', 'scenarioId', 'channel']);
    expect(
      (await expectCollection('notificationContentOverrides').toExist())
        .primaryKey,
    ).toEqual(['scenarioId', 'locale']);
    const now = new Date();
    const row = {
      scope: 'scenario',
      scenarioId: 'erp2.approval.assigned',
      channel: 'email',
      enabled: false,
      updatedById: 'u1',
      updatedAt: now,
    };
    await connection.query
      .insertInto('notificationChannelSettings')
      .values(row)
      .execute();
    // One row per switch.
    await expect(
      connection.query
        .insertInto('notificationChannelSettings')
        .values(row)
        .execute(),
    ).rejects.toThrow();
    await connection.query
      .insertInto('notificationChannelSettings')
      .values({ ...row, scope: 'channel', scenarioId: '', updatedById: null })
      .execute();
    const words = {
      scenarioId: 'erp2.approval.assigned',
      locale: 'vi-VN',
      title: 'Cần duyệt {{number}}',
      body: 'x'.repeat(1000),
      updatedById: null,
      updatedAt: now,
    };
    await connection.query
      .insertInto('notificationContentOverrides')
      .values(words)
      .execute();
    await expect(
      connection.query
        .insertInto('notificationContentOverrides')
        .values(words)
        .execute(),
    ).rejects.toThrow();
    const read = await connection.query
      .selectFrom('notificationContentOverrides')
      .selectAll()
      .executeTakeFirst<{ body: string }>();
    expect(read?.body).toHaveLength(1000);
    // The words are required.
    await expect(
      connection.query
        .insertInto('notificationContentOverrides')
        .values({ ...words, locale: 'en-US', title: null })
        .execute(),
    ).rejects.toThrow();
  },
  down: async ({ expectCollection }) => {
    await expectCollection('notificationChannelSettings').not.toExist();
    await expectCollection('notificationContentOverrides').not.toExist();
  },
});
