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
    packageName: 'accounting-fx-fetch-removed-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// F30: the table of the rate fetch runs is dropped; `down` makes it again, empty, with its two indexes.
describeMigration('202611302930_fx_fetch_runs_removed', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('fxFetchRuns').not.toExist();
    await expectCollection('currencyExchanges').toExist();
  },
  down: async ({ expectCollection }) => {
    await expectCollection('fxFetchRuns').toExist();
    await expectCollection('fxFetchRuns').toHaveIndex(
      ['runDate', 'fromCurrency', 'toCurrency'],
      { unique: true },
    );
    await expectCollection('fxFetchRuns').toHaveIndex(['status']);
  },
});
