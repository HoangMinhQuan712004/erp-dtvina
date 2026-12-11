import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-import-purchase-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const HEAD = [
  'customsDeclarationNo',
  'customsDeclarationDate',
  'customsExchangeRate',
  'importVatPaidDate',
  'importTaxReceiptNo',
];
const ROW = [
  'customsValue',
  'importDutyRate',
  'importDutyAmount',
  'exciseRate',
  'exciseAmount',
  'environmentTaxAmount',
  'importVatRate',
  'importVatAmount',
  'importVatDeductible',
];
const COMPANY = [
  'importDutyAccount',
  'importExciseAccount',
  'importEnvironmentTaxAccount',
  'importVatAccount',
  'importVatDeductibleAccount',
  'importVatAssetAccount',
];

describeMigration('202612111200_import_purchase', {
  sources,
  up: async ({ expectCollection }) => {
    for (const field of HEAD)
      await expectCollection('purchaseInvoices').toHaveField(field);
    await expectCollection('purchaseInvoices').toHaveIndex([
      'importVatPaidDate',
    ]);
    await expectCollection('purchaseInvoices').toHaveIndex([
      'customsDeclarationNo',
    ]);
    for (const field of ROW)
      await expectCollection('purchaseInvoiceItems').toHaveField(field);
    for (const field of COMPANY)
      await expectCollection('companies').toHaveField(field);
  },
  down: async ({ expectCollection }) => {
    for (const field of HEAD)
      await expectCollection('purchaseInvoices').not.toHaveField(field);
    for (const field of ROW)
      await expectCollection('purchaseInvoiceItems').not.toHaveField(field);
    for (const field of COMPANY)
      await expectCollection('companies').not.toHaveField(field);
    await expectCollection('purchaseInvoices').toHaveField('isImport');
  },
});

describeMigration('202612111300_import_vat_amount_index', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('purchaseInvoiceItems').toHaveIndex([
      'importVatAmount',
    ]);
  },
  down: async ({ expectCollection }) => {
    await expectCollection('purchaseInvoiceItems').toHaveField(
      'importVatAmount',
    );
  },
});
