import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  // The permission set tables belong to the authorization plugin; an earlier migration of the chain reads them.
  {
    packageName: '@nocobase/app-plugin-authorization',
    directory: path.resolve(
      import.meta.dirname,
      '../../node_modules/@nocobase/app-plugin-authorization/dist/database/migrations',
    ),
  },
  {
    packageName: 'catalog-masters-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const MASTERS = [
  'languages',
  'countries',
  'marketSegments',
  'industryTypes',
  'uomCategories',
  'letterHeads',
  'printHeadings',
  'termsAndConditions',
];
const INVOICE_FIELDS = [
  'tcName',
  'terms',
  'letterHead',
  'groupSameItems',
  'language',
  'selectPrintHeading',
];

// The masters ERPNext and Frappe give the catalogs to name, and the fields that name them: the eight tables, the links on customer,
// supplier and unit, the six print fields of the two invoices, and the company's country as the id of a record.
describeMigration('202612010300_catalog_masters', {
  sources,
  before: async ({ connection }) => {
    // The company that exists names its country by the two letters; the dunning's free text cannot name a record.
    await connection.query
      .insertInto('companies')
      .values({
        id: 'masters-company',
        companyName: 'Công ty thử',
        country: 'VN',
        updatedAt: new Date(),
      })
      .execute();
  },
  up: async ({ connection, expectCollection }) => {
    for (const name of MASTERS) await expectCollection(name).toExist();
    for (const field of ['languageName', 'flag', 'basedOn', 'dateFormat'])
      await expectCollection('languages').toHaveField(field);
    await expectCollection('countries').toHaveField('countryCode');
    for (const field of ['source', 'footerSource', 'isDefault', 'content'])
      await expectCollection('letterHeads').toHaveField(field);
    await expectCollection('termsAndConditions').toHaveField('terms');
    for (const field of ['language', 'marketSegment', 'industry'])
      await expectCollection('customers').toHaveField(field, { nullable: true });
    for (const field of ['country', 'language'])
      await expectCollection('suppliers').toHaveField(field, { nullable: true });
    await expectCollection('uoms').toHaveField('category', { nullable: true });
    for (const table of ['salesInvoices', 'purchaseInvoices'])
      for (const field of INVOICE_FIELDS)
        await expectCollection(table).toHaveField(field);
    for (const field of [
      'country',
      'defaultLetterHead',
      'defaultSellingTerms',
      'defaultBuyingTerms',
    ])
      await expectCollection('companies').toHaveField(field, { nullable: true });
    const company = await connection.query
      .selectFrom('companies')
      .select(['country'])
      .execute<{ country: string }>();
    for (const row of company) expect(row.country).toBe('country-vn');
    await expectCollection('dunnings').toHaveField('letterHead', { nullable: true });
  },
  down: async ({ connection, expectCollection }) => {
      for (const name of MASTERS) await expectCollection(name).not.toExist();
    for (const field of ['language', 'marketSegment', 'industry'])
      await expectCollection('customers').not.toHaveField(field);
    for (const field of ['country', 'language'])
      await expectCollection('suppliers').not.toHaveField(field);
    await expectCollection('uoms').not.toHaveField('category');
    for (const table of ['salesInvoices', 'purchaseInvoices'])
      for (const field of INVOICE_FIELDS)
        await expectCollection(table).not.toHaveField(field);
    await expectCollection('companies').not.toHaveField('defaultLetterHead');
    await expectCollection('companies').toHaveField('country');
    const company = await connection.query
      .selectFrom('companies')
      .select(['country'])
      .execute<{ country: string }>();
    // The country record the company named is gone with its table, so the two letters of Vietnam come back.
    for (const row of company) expect(row.country).toBe('VN');
  },
});
