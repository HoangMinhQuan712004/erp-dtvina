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
    packageName: 'accounting-asset-adjustment-journal-entry-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// An Asset Value Adjustment keeps the id of the journal entry it makes when approved (`asset_value_adjustment.json` `journal_entry`).
describeMigration('202611302840_accounting_asset_adjustment_journal_entry', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('assetValueAdjustments').toHaveField('journalEntry');
  },
  down: async ({ expectCollection }) => {
    await expectCollection('assetValueAdjustments').not.toHaveField('journalEntry');
    await expectCollection('assetValueAdjustments').toExist();
  },
});
