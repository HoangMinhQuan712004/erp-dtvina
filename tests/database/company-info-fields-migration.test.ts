import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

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
    packageName: 'company-info-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// company.json: the country, the founding date, phone, email, website, registration, description, logo and reporting currency.
describeMigration('202612010100_company_info_fields', {
  sources,
  up: async ({ expectCollection }) => {
    for (const field of [
      'country',
      'dateOfEstablishment',
      'phoneNo',
      'email',
      'website',
      'registrationDetails',
      'companyDescription',
      'companyLogo',
      'reportingCurrency',
    ])
      await expectCollection('companies').toHaveField(field);
  },
  down: async ({ expectCollection }) => {
    for (const field of ['country', 'companyLogo', 'reportingCurrency'])
      await expectCollection('companies').not.toHaveField(field);
    await expectCollection('companies').toExist();
  },
});
