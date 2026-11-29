import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-tax-rules-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const WITH_CATEGORY = [
  'customers',
  'suppliers',
  'salesInvoices',
  'purchaseInvoices',
  'salesTaxesAndChargesTemplates',
  'purchaseTaxesAndChargesTemplates',
] as const;

// B12 tax part: the tax category, the tax rule, and the `taxCategory` column of the parties, invoices and templates.
describeMigration('202611291300_accounting_tax_rules', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('taxCategories').toExist();
    await expectCollection('taxCategories').toHaveIndex(['name']);
    await expectCollection('taxRules').toExist();
    for (const field of [
      'taxType',
      'salesTaxTemplate',
      'purchaseTaxTemplate',
      'customer',
      'supplier',
      'item',
      'taxCategory',
      'customerGroup',
      'supplierGroup',
      'itemGroup',
      'fromDate',
      'toDate',
      'priority',
    ])
      await expectCollection('taxRules').toHaveField(field);
    await expectCollection('taxRules').toHaveIndex(['taxType', 'active']);
    for (const table of WITH_CATEGORY)
      await expectCollection(table).toHaveField('taxCategory');
  },
  down: async ({ expectCollection }) => {
    await expectCollection('taxCategories').not.toExist();
    await expectCollection('taxRules').not.toExist();
    for (const table of WITH_CATEGORY) {
      await expectCollection(table).toExist();
      await expectCollection(table).not.toHaveField('taxCategory');
    }
  },
});
