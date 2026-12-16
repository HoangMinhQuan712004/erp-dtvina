import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'stock-period-closing-test',
    directory: path.resolve(import.meta.dirname, '../../database/main/migrations'),
  },
];

const TABLES = ['stockPeriodClosings', 'stockPeriodClosingItems', 'stockPeriodClosingSplits'];

// K1c: the closing voucher of a period and its two kinds of line are made and dropped as one.
describeMigration('202612161800_stock_period_closing', {
  sources,
  up: async ({ expectCollection }) => {
    for (const name of TABLES) await expectCollection(name).toExist();
    await expectCollection('stockPeriodClosingItems').toHaveIndex(['documentId', 'itemCode', 'warehouse'], { unique: true });
    await expectCollection('stockPeriodClosingSplits').toHaveIndex(['documentId', 'stockAccount', 'useAccount'], { unique: true });
    await expectCollection('stockPeriodClosings').toHaveIndex(['createdAt', 'id']);
  },
  down: async ({ expectCollection }) => {
    for (const name of TABLES) await expectCollection(name).not.toExist();
  },
});
