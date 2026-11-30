import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  // The permission set tables belong to the authorization plugin; an earlier migration of the chain reads them.
  {
    packageName: '@nocobase/app-plugin-authorization',
    directory: path.resolve(
      import.meta.dirname,
      '../../node_modules/@nocobase/app-plugin-authorization/dist/database/migrations',
    ),
  },
  {
    packageName: 'auto-email-reports-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// Auto Email Report: the table of the reports sent by email on a schedule.
describeMigration('202612010200_auto_email_reports', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('autoEmailReports').toExist();
    for (const field of [
      'report',
      'userId',
      'emailTo',
      'frequency',
      'format',
      'lastSentOn',
    ])
      await expectCollection('autoEmailReports').toHaveField(field);
    await expectCollection('autoEmailReports').toHaveIndex([
      'enabled',
      'frequency',
    ]);
  },
  down: async ({ expectCollection }) => {
    await expectCollection('autoEmailReports').not.toExist();
  },
});
