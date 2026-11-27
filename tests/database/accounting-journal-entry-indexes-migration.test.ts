import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-journal-entry-indexes-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// The two filter indexes moved out of the (already applied) journal entry migration.
describeMigration('202611281110_accounting_journal_entry_indexes', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('journalEntries').toHaveIndex(['writeOffBasedOn']);
    await expectCollection('journalEntryAccounts').toHaveIndex([
      'isAdvance',
      'documentId',
    ]);
  },
  down: async ({ expectCollection }) => {
    await expectCollection('journalEntries').not.toHaveIndex(['writeOffBasedOn']);
    await expectCollection('journalEntryAccounts').not.toHaveIndex([
      'isAdvance',
      'documentId',
    ]);
    await expectCollection('journalEntries').toExist();
  },
});
