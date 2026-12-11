import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-return-advance-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

describeMigration('202612111500_return_advance_amount', {
  sources,
  up: async ({ expectCollection }) => {
    for (const name of ['salesInvoices', 'purchaseInvoices'])
      await expectCollection(name).toHaveField('advanceRateReturned');
  },
  down: async ({ expectCollection }) => {
    for (const name of ['salesInvoices', 'purchaseInvoices']) {
      await expectCollection(name).not.toHaveField('advanceRateReturned');
      await expectCollection(name).toHaveField('returnAgainst');
    }
  },
});
