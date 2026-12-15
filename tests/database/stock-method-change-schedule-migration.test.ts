import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'stock-method-change-schedule-test',
    directory: path.resolve(import.meta.dirname, '../../database/main/migrations'),
  },
];

// K2u-b: a method change set for a day to come keeps `appliedAt` empty until its day; the column goes away on down.
describeMigration('202612161600_stock_method_change_schedule', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('inventoryMethodChanges').toHaveField('appliedAt');
  },
  down: async ({ expectCollection }) => {
    await expectCollection('inventoryMethodChanges').not.toHaveField('appliedAt');
  },
});
