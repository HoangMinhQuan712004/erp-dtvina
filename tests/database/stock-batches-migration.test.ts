import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'stock-batches-test',
    directory: path.resolve(import.meta.dirname, '../../database/main/migrations'),
  },
];

// K1c: the batches, their bins and the batch columns of the ledger, the item and the stock vouchers are made and dropped as one.
describeMigration('202612161700_stock_batches', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('batches').toExist();
    await expectCollection('batches').toHaveIndex(['itemCode', 'name'], { unique: true });
    await expectCollection('stockBatchBins').toHaveIndex(['itemCode', 'warehouse', 'batchNo'], { unique: true });
    await expectCollection('items').toHaveField('hasBatchNo');
    await expectCollection('stockLedgerEntries').toHaveIndex(['itemCode', 'batchNo', 'postingDatetime', 'seq']);
    await expectCollection('stockEntryItems').toHaveField('batchNo');
    await expectCollection('stockReconciliationItems').toHaveField('batchNo');
  },
  down: async ({ expectCollection }) => {
    await expectCollection('batches').not.toExist();
    await expectCollection('stockBatchBins').not.toExist();
    await expectCollection('items').not.toHaveField('hasBatchNo');
    await expectCollection('stockLedgerEntries').toHaveField('batchNo');
    await expectCollection('stockEntryItems').not.toHaveField('batchNo');
    await expectCollection('stockReconciliationItems').not.toHaveField('batchNo');
  },
});
