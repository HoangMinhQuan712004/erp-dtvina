import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'stock-vouchers-test',
    directory: path.resolve(import.meta.dirname, '../../database/main/migrations'),
  },
];

const TABLES = [
  'stockEntryTypes',
  'stockEntries',
  'stockEntryItems',
  'stockEntryAdditionalCosts',
  'stockReconciliations',
  'stockReconciliationItems',
];

// K2s: the vouchers of stock (entries, counts, types of entry) are made with their keys and dropped as one.
describeMigration('202612161400_stock_vouchers', {
  sources,
  up: async ({ expectCollection }) => {
    for (const name of TABLES) await expectCollection(name).toExist();
    await expectCollection('stockEntryTypes').toHaveIndex(['name'], { unique: true });
    await expectCollection('stockEntryTypes').toHaveIndex(['code'], { unique: true });
    await expectCollection('stockEntries').toHaveIndex(['createdAt', 'id']);
    await expectCollection('stockEntries').toHaveIndex(['outgoingStockEntry']);
    await expectCollection('stockEntries').toHaveField('postingStatus');
    await expectCollection('stockEntryItems').toHaveIndex(['againstStockEntry', 'steDetail']);
    await expectCollection('stockReconciliations').toHaveField('shortageAccount');
    await expectCollection('stockSettings').toHaveField('stockCountSurplusAccount');
    await expectCollection('stockSettings').toHaveField('validateMaterialTransferWarehouses');
  },
  down: async ({ expectCollection }) => {
    for (const name of TABLES) await expectCollection(name).not.toExist();
    await expectCollection('stockSettings').not.toHaveField('stockCountShortageAccount');
    await expectCollection('stockSettings').not.toHaveField('validateMaterialTransferWarehouses');
  },
});
