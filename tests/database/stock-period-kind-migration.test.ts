import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  // The `user` table the earlier migrations of the foreign currency work look at.
  {
    packageName: '@nocobase/app-plugin-authentication',
    directory: path.resolve(
      import.meta.dirname,
      '../../node_modules/@nocobase/app-plugin-authentication/dist/database/migrations',
    ),
  },
  {
    packageName: 'stock-period-kind-test',
    directory: path.resolve(import.meta.dirname, '../../database/main/migrations'),
  },
];

// Loại công ty, đợt 3: the period of the average price is a column of the company, and each stored price period says what kind it is.
describeMigration('202612220130_stock_period_kind', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('companies').toHaveField('valuationPeriodKind');
    await expectCollection('stockValuationPeriods').toHaveField('periodKind');
  },
  down: async ({ expectCollection }) => {
    await expectCollection('companies').not.toHaveField('valuationPeriodKind');
    await expectCollection('stockValuationPeriods').not.toHaveField('periodKind');
    await expectCollection('companies').toHaveField('vatMethod');
  },
});
