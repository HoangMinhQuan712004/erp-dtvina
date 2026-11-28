import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-opening-invoice-runs-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// B8: the run of the opening invoice tool that goes to the background, made and dropped as one.
describeMigration('202611281600_accounting_opening_invoice_runs', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('openingInvoiceRuns').toExist();
    await expectCollection('openingInvoiceRuns').toHaveIndex([
      'ownerId',
      'createdAt',
    ]);
  },
  down: async ({ expectCollection }) => {
    await expectCollection('openingInvoiceRuns').not.toExist();
    // The invoices it made stay.
    await expectCollection('salesInvoices').toExist();
  },
});
