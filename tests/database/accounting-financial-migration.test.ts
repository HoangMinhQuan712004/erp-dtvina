import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-financial-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// B16 part 1: the account category, the financial report template with its rows, the stored runs, and `accountCategory` on accounts.
describeMigration('202611292200_accounting_financial_reports', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('accountCategories').toExist();
    await expectCollection('accountCategories').toHaveIndex(['name']);
    await expectCollection('financialReportTemplates').toExist();
    await expectCollection('financialReportTemplates').toHaveField(
      'reportType',
    );
    await expectCollection('financialReportRows').toExist();
    for (const field of ['referenceCode', 'dataSource', 'calculationFormula'])
      await expectCollection('financialReportRows').toHaveField(field);
    await expectCollection('accountingReportRuns').toExist();
    for (const field of ['report', 'status', 'resultHash', 'locked', 'manual'])
      await expectCollection('accountingReportRuns').toHaveField(field);
    await expectCollection('accounts').toHaveField('accountCategory');
  },
  down: async ({ expectCollection }) => {
    await expectCollection('accountCategories').not.toExist();
    await expectCollection('financialReportTemplates').not.toExist();
    await expectCollection('financialReportRows').not.toExist();
    await expectCollection('accountingReportRuns').not.toExist();
    await expectCollection('accounts').toExist();
    await expectCollection('accounts').not.toHaveField('accountCategory');
  },
});

// B16 part 1, indexes added by a new migration (the first one already ran on development).
describeMigration('202611292330_accounting_financial_indexes', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('accountCategories').toHaveIndex(['active']);
    await expectCollection('accountCategories').toHaveIndex(['ownerId']);
  },
  down: async ({ expectCollection }) => {
    await expectCollection('accountCategories').toExist();
    await expectCollection('accountCategories').not.toHaveIndex(['active']);
    await expectCollection('accountCategories').not.toHaveIndex(['ownerId']);
  },
});

// B16 part 2: the deductible flag on the purchase tax rows and the import flag on the purchase invoice.
describeMigration('202611292340_accounting_vat_return', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('purchaseInvoiceTaxes').toHaveField('vatDeductible');
    await expectCollection('purchaseTaxesAndCharges').toHaveField(
      'vatDeductible',
    );
    await expectCollection('purchaseInvoices').toHaveField('isImport');
    await expectCollection('purchaseInvoices').toHaveIndex(['isImport']);
  },
  down: async ({ expectCollection }) => {
    await expectCollection('purchaseInvoiceTaxes').not.toHaveField(
      'vatDeductible',
    );
    await expectCollection('purchaseTaxesAndCharges').not.toHaveField(
      'vatDeductible',
    );
    await expectCollection('purchaseInvoices').not.toHaveField('isImport');
  },
});

// The trigram indexes of the periods are made on PostgreSQL only; elsewhere the migration is a no-op that must still run both ways.
describeMigration('202611300020_accounting_period_trigram', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('accountingPeriods').toExist();
  },
  down: async ({ expectCollection }) => {
    await expectCollection('accountingPeriods').toExist();
  },
});
