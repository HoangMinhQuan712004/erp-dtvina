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
    packageName: 'language-link-columns-length-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// The language of a dunning and of a letter text links to a Language record, whose id is 64 characters wide.
describeMigration('202612030300_language_link_columns_length', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('dunningLetterTexts').toHaveField('language', {
      length: 64,
    });
    await expectCollection('dunnings').toHaveField('language', { length: 64 });
  },
  down: async ({ expectCollection }) => {
    await expectCollection('dunningLetterTexts').toHaveField('language', {
      length: 16,
    });
    await expectCollection('dunnings').toHaveField('language', { length: 16 });
  },
});
