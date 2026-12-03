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
    packageName: 'budget-against-length-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// A budget against an Accounting Dimension holds its fieldname (up to 40 characters) in budgetAgainst.
describeMigration('202612030400_budget_against_length', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('budgets').toHaveField('budgetAgainst', {
      length: 64,
    });
  },
  down: async ({ expectCollection }) => {
    await expectCollection('budgets').toHaveField('budgetAgainst', {
      length: 16,
    });
  },
});
