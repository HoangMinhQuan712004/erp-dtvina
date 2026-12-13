import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: '@nocobase/app-plugin-authorization',
    directory: path.resolve(
      import.meta.dirname,
      '../../node_modules/@nocobase/app-plugin-authorization/dist/database/migrations',
    ),
  },
  {
    packageName: 'company-brand-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

describeMigration('202612131300_company_brand_color', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('companies').toHaveField('brandColor');
  },
  down: async ({ expectCollection }) => {
    await expectCollection('companies').not.toHaveField('brandColor');
    await expectCollection('companies').toExist();
  },
});
