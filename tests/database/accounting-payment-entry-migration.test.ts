import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-payment-entry-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const TABLES = [
  'paymentEntries',
  'paymentEntryReferences',
  'paymentEntryDeductions',
  'advanceTaxesAndCharges',
  'advancePaymentLedgerEntries',
];

// B7a: the payment entry, its three line tables and the advance ledger, made and dropped as one.
describeMigration('202611281400_accounting_payment_entry', {
  sources,
  up: async ({ expectCollection }) => {
    for (const table of TABLES) await expectCollection(table).toExist();
    await expectCollection('paymentEntries').toHaveIndex(['postingStatus']);
    await expectCollection('paymentEntryReferences').toHaveIndex([
      'documentId',
    ]);
    await expectCollection('advancePaymentLedgerEntries').toHaveIndex([
      'againstVoucherType',
      'againstVoucherNo',
    ]);
  },
  down: async ({ expectCollection }) => {
    for (const table of TABLES) await expectCollection(table).not.toExist();
    // The ledgers and the invoices it points at stay.
    await expectCollection('paymentLedgerEntries').toExist();
    await expectCollection('salesInvoices').toExist();
  },
});
