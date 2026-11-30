import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-asset-adjustments-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const TABLES = [
  'assetValueAdjustments',
  'assetRepairs',
  'assetRepairInvoices',
  'assetCapitalizations',
  'assetCapitalizationAssetItems',
  'assetCapitalizationServiceItems',
];

// B20-4: the value adjustment, the repair and the capitalisation with their rows are made and dropped as one; the card stays.
describeMigration('202611302000_accounting_asset_adjustments', {
  sources,
  up: async ({ expectCollection }) => {
    for (const name of TABLES) await expectCollection(name).toExist();
    await expectCollection('assetValueAdjustments').toHaveIndex(['asset']);
    await expectCollection('assetRepairs').toHaveIndex(['asset']);
    await expectCollection('assetRepairs').toHaveField('postingDate');
    await expectCollection('assetRepairInvoices').toHaveIndex(['purchaseInvoice']);
    await expectCollection('assetCapitalizations').toHaveIndex(['targetAsset']);
    await expectCollection('assetCapitalizationAssetItems').toHaveIndex(['asset']);
  },
  down: async ({ expectCollection }) => {
    for (const name of TABLES) await expectCollection(name).not.toExist();
    await expectCollection('assets').toExist();
  },
});
