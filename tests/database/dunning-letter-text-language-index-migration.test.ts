import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

// The app's earlier migrations read tables of these plugins (a stored notice), so they are sources too.
const plugin = (name: string): MigrationSource => ({
  packageName: `@nocobase/${name}`,
  directory: path.resolve(
    import.meta.dirname,
    `../../node_modules/@nocobase/${name}/dist/database/migrations`,
  ),
});
const sources: readonly MigrationSource[] = [
  plugin('app-plugin-authorization'),
  plugin('app-plugin-notification'),
  plugin('app-plugin-notification-in-app'),
  {
    packageName: 'dunning-letter-text-language-index-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// The language of a dunning letter text is a filterable catalog column: it has an index.
describeMigration('202612030100_dunning_letter_text_language_index', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('dunningLetterTexts').toHaveIndex(['language']);
  },
  down: async ({ expectCollection }) => {
    await expectCollection('dunningLetterTexts').not.toHaveIndex(['language']);
  },
});
