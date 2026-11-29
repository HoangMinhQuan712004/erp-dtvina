import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'print-templates-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// Print templates: the four tables are made and dropped as one; the rest of the schema stays.
describeMigration('202611300200_print_templates', {
  sources,
  up: async ({ expectCollection }) => {
    for (const name of [
      'printTemplates',
      'printTemplateRevisions',
      'printSettings',
      'printRuns',
    ])
      await expectCollection(name).toExist();
  },
  down: async ({ expectCollection }) => {
    for (const name of [
      'printTemplates',
      'printTemplateRevisions',
      'printSettings',
      'printRuns',
    ])
      await expectCollection(name).not.toExist();
    await expectCollection('journalEntries').toExist();
  },
});
