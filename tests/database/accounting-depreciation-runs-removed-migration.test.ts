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
    packageName: 'depreciation-runs-removed-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// F107: ERPNext's depreciation job keeps no table of runs; the table goes and `down` makes it again, empty, with its unique key.
describeMigration('202611302950_depreciation_runs_removed', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('depreciationRuns').not.toExist();
    await expectCollection('depreciationScheduleRows').toExist();
  },
  down: async ({ expectCollection }) => {
    await expectCollection('depreciationRuns').toExist();
    await expectCollection('depreciationRuns').toHaveIndex(['lockKey'], {
      unique: true,
    });
  },
});
