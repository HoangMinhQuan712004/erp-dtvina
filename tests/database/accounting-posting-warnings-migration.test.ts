import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  // The permission set tables belong to the authorization plugin; an earlier migration reads them.
  {
    packageName: '@nocobase/app-plugin-authorization',
    directory: path.resolve(
      import.meta.dirname,
      '../../node_modules/@nocobase/app-plugin-authorization/dist/database/migrations',
    ),
  },
  {
    packageName: 'accounting-posting-warnings-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// data-2 F3: a budget set to `Warn` is told to the person who submits and is not kept, so the table that kept it goes; `down` makes
// it again, empty. The budgets themselves stay.
describeMigration('202611302710_accounting_posting_warnings_removed', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('postingWarnings').not.toExist();
    await expectCollection('budgets').toExist();
  },
  down: async ({ expectCollection }) => {
    await expectCollection('postingWarnings').toExist();
    await expectCollection('postingWarnings').toHaveIndex([
      'voucherType',
      'voucherId',
    ]);
    await expectCollection('budgets').toExist();
  },
});
