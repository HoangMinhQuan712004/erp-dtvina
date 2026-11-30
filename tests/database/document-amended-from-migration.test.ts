import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  // The permission set tables belong to the authorization plugin; an earlier migration reads them.
  {
    packageName: '@nocobase/app-plugin-authorization',
    directory: path.resolve(
      import.meta.dirname,
      '../../node_modules/@nocobase/app-plugin-authorization/dist/database/migrations',
    ),
  },
  {
    packageName: 'document-amended-from-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// A cancelled document is amended into a new draft that keeps the key of the one it amends (Frappe's `amended_from`).
describeMigration('202611302850_document_amended_from', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('docRegistry').toHaveField('amendedFrom');
  },
  down: async ({ expectCollection }) => {
    await expectCollection('docRegistry').not.toHaveField('amendedFrom');
    await expectCollection('docRegistry').toExist();
  },
});
