import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-dimensions-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const TABLES = [
  'accountingDimensions',
  'accountingDimensionDefaults',
  'accountingDimensionFilters',
  'accountingDimensionFilterAccounts',
  'accountingDimensionFilterValues',
  'costCenterAllocations',
  'costCenterAllocationPercentages',
  'projects',
] as const;

const VOUCHER_TABLES = [
  'salesInvoices',
  'salesInvoiceItems',
  'salesInvoiceTaxes',
  'purchaseInvoices',
  'purchaseInvoiceItems',
  'purchaseInvoiceTaxes',
  'paymentEntries',
  'paymentEntryDeductions',
  'advanceTaxesAndCharges',
  'journalEntryAccounts',
  'openingInvoiceRuns',
] as const;

const CELLS = [
  'dimension1',
  'dimension2',
  'dimension3',
  'dimension4',
  'dimension5',
  'project',
] as const;

// B11: the dimension, filter, allocation and project tables, the six cells of every voucher table, and the two settings.
describeMigration('202611291200_accounting_dimensions', {
  sources,
  up: async ({ expectCollection }) => {
    for (const table of TABLES) await expectCollection(table).toExist();
    await expectCollection('accountingDimensions').toHaveIndex(['slot']);
    await expectCollection('accountingDimensions').toHaveIndex([
      'documentType',
    ]);
    await expectCollection('costCenterAllocations').toHaveIndex([
      'mainCostCenter',
      'status',
      'validFrom',
    ]);
    for (const table of VOUCHER_TABLES)
      for (const cell of CELLS) await expectCollection(table).toHaveField(cell);
    await expectCollection('accountSettings').toHaveField(
      'enableAccountingDimensions',
    );
    await expectCollection('accountSettings').toHaveField(
      'disableIncludeDimensions',
    );
  },
  down: async ({ expectCollection }) => {
    for (const table of TABLES) await expectCollection(table).not.toExist();
    for (const table of VOUCHER_TABLES) {
      await expectCollection(table).toExist();
      for (const cell of CELLS)
        await expectCollection(table).not.toHaveField(cell);
    }
    await expectCollection('accountSettings').toExist();
    await expectCollection('accountSettings').not.toHaveField(
      'enableAccountingDimensions',
    );
    await expectCollection('accountSettings').not.toHaveField(
      'disableIncludeDimensions',
    );
  },
});
