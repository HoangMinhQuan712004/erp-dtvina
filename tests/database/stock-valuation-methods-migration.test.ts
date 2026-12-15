import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'stock-valuation-methods-test',
    directory: path.resolve(import.meta.dirname, '../../database/main/migrations'),
  },
];

const TABLES = ['stockValuationPeriods', 'stockValuationPeriodItems', 'retailMarginRates', 'itemStandardCosts', 'inventoryMethodChanges'];

// K1b: the price periods, the retail margins, the standard costs and book rates and the log of methods changed are made and dropped as one.
describeMigration('202612161100_stock_valuation_methods', {
  sources,
  up: async ({ expectCollection }) => {
    for (const name of TABLES) await expectCollection(name).toExist();
    await expectCollection('stockValuationPeriods').toHaveIndex(['company', 'period'], { unique: true });
    await expectCollection('stockValuationPeriodItems').toHaveIndex(['period', 'itemCode'], { unique: true });
    await expectCollection('retailMarginRates').toHaveIndex(['warehouse', 'itemGroup', 'effectiveFrom'], { unique: true });
    await expectCollection('itemStandardCosts').toHaveIndex(['itemCode', 'kind', 'effectiveDate'], { unique: true });
    await expectCollection('stockLedgerEntries').toHaveField('periodRate');
  },
  down: async ({ expectCollection }) => {
    for (const name of TABLES) await expectCollection(name).not.toExist();
    await expectCollection('stockLedgerEntries').not.toHaveField('periodRate');
  },
});
