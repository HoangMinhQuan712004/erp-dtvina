import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-asset-schedule-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const TABLES = [
  'depreciationScheduleRows',
  'assetDepreciationSchedules',
  'assetShiftAllocationRows',
  'assetShiftAllocations',
  'depreciationRuns',
];

// B20-2: the schedule, its rows, the shift allocation and the run table of the job are made and dropped as one, with the five dimension
// columns of the card; the card and its books stay.
describeMigration('202611301100_accounting_asset_schedule', {
  sources,
  up: async ({ expectCollection }) => {
    for (const name of TABLES) await expectCollection(name).toExist();
    await expectCollection('depreciationRuns').toHaveIndex(['lockKey']);
    await expectCollection('depreciationScheduleRows').toHaveIndex([
      'journalEntry',
      'scheduleDate',
    ]);
    await expectCollection('assetDepreciationSchedules').toHaveIndex([
      'asset',
      'financeBookId',
      'status',
    ]);
    await expectCollection('assetShiftAllocations').toHaveIndex(['asset']);
  },
  down: async ({ expectCollection }) => {
    for (const name of TABLES) await expectCollection(name).not.toExist();
    await expectCollection('assets').toExist();
    await expectCollection('assetFinanceBooks').toExist();
  },
});

// B20-2: the index of the shift of an allocation row, made after the first migration was applied on the development database.
describeMigration('202611301110_accounting_asset_schedule_indexes', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('assetShiftAllocationRows').toHaveIndex(['shift']);
    for (const field of [
      'dimension1',
      'dimension2',
      'dimension3',
      'dimension4',
      'dimension5',
    ])
      await expectCollection('assets').toHaveField(field);
  },
  down: async ({ expectCollection }) => {
    await expectCollection('assetShiftAllocationRows').not.toHaveIndex(['shift']);
    for (const field of ['dimension1', 'dimension5'])
      await expectCollection('assets').not.toHaveField(field);
    await expectCollection('assetShiftAllocationRows').toExist();
  },
});
