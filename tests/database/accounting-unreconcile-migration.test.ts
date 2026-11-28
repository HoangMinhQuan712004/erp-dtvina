import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-unreconcile-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// B7b: the Unreconcile Payment document and its rows, made and dropped as one.
describeMigration('202611281500_accounting_unreconcile_payment', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('unreconcilePayments').toExist();
    await expectCollection('unreconcilePaymentEntries').toExist();
    await expectCollection('unreconcilePayments').toHaveIndex(['status']);
    await expectCollection('unreconcilePaymentEntries').toHaveIndex([
      'documentId',
    ]);
  },
  down: async ({ expectCollection }) => {
    await expectCollection('unreconcilePayments').not.toExist();
    await expectCollection('unreconcilePaymentEntries').not.toExist();
    // The payment it released from stays.
    await expectCollection('paymentEntries').toExist();
  },
});
