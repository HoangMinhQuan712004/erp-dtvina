import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'notification-user-choices-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// Personal settings › Thông báo: one row per person, kind and channel the person turned off (docs/design/vong-2-ca-nhan.md).
describeMigration('202612121400_notification_user_choices', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('notificationUserChoices').toExist();
    for (const field of ['userId', 'scenarioId', 'channel', 'updatedAt']) {
      await expectCollection('notificationUserChoices').toHaveField(field);
    }
  },
  down: async ({ expectCollection }) => {
    await expectCollection('notificationUserChoices').not.toExist();
  },
});
