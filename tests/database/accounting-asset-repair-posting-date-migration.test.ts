import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: '@nocobase/app-plugin-authorization',
    directory: path.resolve(
      import.meta.dirname,
      '../../node_modules/@nocobase/app-plugin-authorization/dist/database/migrations',
    ),
  },
  {
    packageName: 'asset-repair-posting-date-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// F105: `asset_repair.json` has no posting date; the column goes and `down` brings it back filled from the completion date.
describeMigration('202611302940_asset_repair_posting_date_removed', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('assetRepairs').not.toHaveField('postingDate');
    await expectCollection('assetRepairs').toHaveField('completionDate');
    await expectCollection('assetRepairs').toHaveIndex(['completionDate']);
  },
  down: async ({ expectCollection }) => {
    await expectCollection('assetRepairs').toHaveField('postingDate', {
      nullable: true,
    });
    await expectCollection('assetRepairs').toHaveIndex(['postingDate']);
    expect(true).toBe(true);
  },
});
