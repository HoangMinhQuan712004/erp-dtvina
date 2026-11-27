import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-invoices-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const TABLES = [
  'salesInvoices',
  'salesInvoiceItems',
  'salesInvoiceTaxes',
  'salesInvoiceAdvances',
  'salesInvoicePaymentSchedule',
  'salesInvoiceItemWiseTaxDetails',
  'purchaseInvoices',
  'purchaseInvoiceItems',
  'purchaseInvoiceTaxes',
  'purchaseInvoiceAdvances',
  'purchaseInvoicePaymentSchedule',
  'purchaseInvoiceItemWiseTaxDetails',
];

// B6b: the twelve tables of the sales and purchase invoices, made and dropped as one.
describeMigration('202611281300_accounting_invoices', {
  sources,
  up: async ({ expectCollection }) => {
    for (const table of TABLES) await expectCollection(table).toExist();
    await expectCollection('salesInvoices').toHaveIndex(['customer']);
    await expectCollection('salesInvoices').toHaveIndex(['createdAt', 'id']);
    await expectCollection('purchaseInvoices').toHaveIndex(['supplier']);
    await expectCollection('salesInvoiceItems').toHaveIndex(['documentId']);
    await expectCollection('purchaseInvoicePaymentSchedule').toHaveIndex([
      'documentId',
    ]);
  },
  down: async ({ expectCollection }) => {
    for (const table of TABLES) await expectCollection(table).not.toExist();
    // The tables the invoices name stay.
    await expectCollection('journalEntries').toExist();
  },
});

// The rounding method of Accounts Settings: a column of the one settings row, bankers by default.
describeMigration('202611281200_accounting_rounding_method', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('accountSettings').toHaveField('roundingMethod');
  },
  down: async ({ expectCollection }) => {
    await expectCollection('accountSettings').not.toHaveField('roundingMethod');
    await expectCollection('accountSettings').toExist();
  },
});
