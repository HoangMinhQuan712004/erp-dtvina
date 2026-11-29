import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-assets-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const TABLES = [
  'locations',
  'assetShiftFactors',
  'assetCategories',
  'assetCategoryFinanceBooks',
  'assetCategoryAccounts',
  'assets',
  'assetFinanceBooks',
  'assetMovements',
  'assetMovementItems',
];
const COMPANY = [
  'accumulatedDepreciationAccount',
  'depreciationExpenseAccount',
  'capitalWorkInProgressAccount',
  'assetReceivedButNotBilled',
  'disposalGainAccount',
  'disposalLossAccount',
  'depreciationCostCenter',
  'seriesForDepreciationEntry',
];
const ITEM = [
  'isFixedAsset',
  'assetCategory',
  'assetNamingSeries',
  'autoCreateAssets',
  'isGroupedAsset',
];
const SETTINGS = [
  'bookAssetDepreciationEntryAutomatically',
  'calculateDeprUsingTotalDays',
  'roleToNotifyOnDepreciationFailure',
];

// B20-1: the nine tables of the fixed assets, the columns they add to the item, the company and the accounts settings, and the
// indexes the document list asks of them are made and dropped as one; the items, the company and the accounts stay.
describeMigration('202611301000_accounting_assets', {
  sources,
  up: async ({ expectCollection }) => {
    for (const name of TABLES) await expectCollection(name).toExist();
    for (const field of ITEM) await expectCollection('items').toHaveField(field);
    for (const field of COMPANY)
      await expectCollection('companies').toHaveField(field);
    for (const field of SETTINGS)
      await expectCollection('accountSettings').toHaveField(field);
    // The list filters and sorts on these (documents-indexes.test.ts has the whole check on the registered types).
    await expectCollection('assets').toHaveIndex(['assetStatus']);
    await expectCollection('assets').toHaveIndex(['location']);
    await expectCollection('assets').toHaveIndex([
      'assetCategory',
      'status',
      'assetStatus',
    ]);
    await expectCollection('assetMovementItems').toHaveIndex(['asset']);
    await expectCollection('assetMovements').toHaveIndex([
      'status',
      'transactionDate',
    ]);
    await expectCollection('locations').toHaveIndex(['lft', 'rgt']);
    await expectCollection('items').toHaveIndex(['assetCategory']);
  },
  down: async ({ expectCollection }) => {
    for (const name of TABLES) await expectCollection(name).not.toExist();
    for (const field of ITEM)
      await expectCollection('items').not.toHaveField(field);
    for (const field of COMPANY)
      await expectCollection('companies').not.toHaveField(field);
    for (const field of SETTINGS)
      await expectCollection('accountSettings').not.toHaveField(field);
    await expectCollection('items').toExist();
    await expectCollection('companies').toExist();
  },
});
