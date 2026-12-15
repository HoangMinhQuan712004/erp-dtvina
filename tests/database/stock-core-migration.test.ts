import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'stock-core-test',
    directory: path.resolve(import.meta.dirname, '../../database/main/migrations'),
  },
];

const TABLES = [
  'stockLedgerEntries',
  'stockBins',
  'repostItemValuations',
  'stockClosingEntries',
  'warehouseTypes',
  'stockRepostingSettings',
];

// K1a: the stock ledger, the bins, the repost orders, the closing vouchers and the columns that read them are made and dropped as one.
describeMigration('202612160900_stock_core', {
  sources,
  up: async ({ expectCollection }) => {
    for (const name of TABLES) await expectCollection(name).toExist();
    await expectCollection('stockLedgerEntries').toHaveIndex(['itemCode', 'warehouse', 'seq'], { unique: true });
    await expectCollection('stockBins').toHaveIndex(['itemCode', 'warehouse'], { unique: true });
    await expectCollection('stockClosingEntries').toHaveIndex(['number'], { unique: true });
    await expectCollection('items').toHaveField('valuationMethod');
    await expectCollection('items').toHaveField('isStockItem');
    await expectCollection('warehouses').toHaveField('account');
    await expectCollection('companies').toHaveField('inventoryAccountingMethod');
    await expectCollection('itemDefaultRows').toHaveField('defaultInventoryAccount');
    await expectCollection('stockSettings').toHaveField('stockFrozenUpto');
  },
  down: async ({ expectCollection }) => {
    for (const name of TABLES) await expectCollection(name).not.toExist();
    await expectCollection('items').not.toHaveField('valuationMethod');
    await expectCollection('warehouses').not.toHaveField('account');
    await expectCollection('companies').not.toHaveField('inventoryAccountingMethod');
    await expectCollection('itemDefaultRows').not.toHaveField('defaultInventoryAccount');
    await expectCollection('stockSettings').not.toHaveField('stockFrozenUpto');
  },
});
