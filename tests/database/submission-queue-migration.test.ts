import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: '@nocobase/app-plugin-authorization',
    directory: path.resolve(
      import.meta.dirname,
      '../../node_modules/@nocobase/app-plugin-authorization/dist/database/migrations',
    ),
  },
  {
    packageName: 'submission-queue-test',
    directory: path.resolve(import.meta.dirname, '../../database/main/migrations'),
  },
];

// Frappe's Submission Queue: one table, indexed by the document it is about, and gone again on the way down.
describeMigration('202612010640_submission_queue', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('submissionQueues').toHaveField('refType');
    await expectCollection('submissionQueues').toHaveField('status');
    await expectCollection('submissionQueues').toHaveField('exception', { nullable: true });
    await expectCollection('submissionQueues').toHaveIndex(['refType', 'refId', 'status']);
  },
  down: async ({ expectCollection }) => {
    await expectCollection('submissionQueues').not.toExist();
  },
});

// The lock of a queued submission: when it was unlocked by hand, and by whom.
describeMigration('202612011100_submission_queue_unlock', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('submissionQueues').toHaveField('unlockedAt', { nullable: true });
    await expectCollection('submissionQueues').toHaveField('unlockedById', { nullable: true });
  },
  down: async ({ expectCollection }) => {
    await expectCollection('submissionQueues').toHaveField('refType');
    await expectCollection('submissionQueues').not.toHaveField('unlockedAt');
    await expectCollection('submissionQueues').not.toHaveField('unlockedById');
  },
});
