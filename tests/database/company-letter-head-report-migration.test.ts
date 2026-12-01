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
    packageName: 'company-letter-head-report-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// company.json `default_letter_head_report`: one nullable column on the company, and it goes again on the way down.
describeMigration('202612010620_company_default_letter_head_report', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('companies').toHaveField('defaultLetterHeadReport', { nullable: true });
  },
  down: async ({ expectCollection }) => {
    await expectCollection('companies').not.toHaveField('defaultLetterHeadReport');
    await expectCollection('companies').toHaveField('defaultLetterHead', { nullable: true });
  },
});
