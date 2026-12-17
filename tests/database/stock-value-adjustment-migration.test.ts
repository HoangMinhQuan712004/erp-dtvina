import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'stock-value-adjustment-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// Purchasing round 2: the columns of a value-only ledger row and of the receipt a FIFO layer came from are added and dropped.
describeMigration('202612180300_stock_value_adjustment', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('stockLedgerEntries').toHaveField('valueAdjustment');
    await expectCollection('stockLedgerEntries').toHaveField('sourceSleId');
    await expectCollection('stockLedgerEntries').toHaveField('consumedLayers');
  },
  down: async ({ expectCollection }) => {
    await expectCollection('stockLedgerEntries').not.toHaveField(
      'valueAdjustment',
    );
    await expectCollection('stockLedgerEntries').not.toHaveField('sourceSleId');
    await expectCollection('stockLedgerEntries').not.toHaveField(
      'consumedLayers',
    );
    await expectCollection('stockLedgerEntries').toHaveField('stockQueue');
  },
});
