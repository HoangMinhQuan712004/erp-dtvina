import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-delete-linked-ledger-entries-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// `delete_linked_ledger_entries` of Accounts Settings: the row that existed reads ERPNext's default (off), and `down` removes the column.
describeMigration('202612050100_accounting_delete_linked_ledger_entries', {
  sources,
  up: async ({ connection, expectCollection }) => {
    await expectCollection('accountSettings').toHaveField(
      'deleteLinkedLedgerEntries',
    );
    const row = await connection.query
      .selectFrom('accountSettings')
      .select(['deleteLinkedLedgerEntries'])
      .where('id', '=', 'main')
      .executeTakeFirst<{ deleteLinkedLedgerEntries: unknown }>();
    expect(Boolean(row?.deleteLinkedLedgerEntries)).toBe(false);
  },
  down: async ({ expectCollection }) => {
    await expectCollection('accountSettings').not.toHaveField(
      'deleteLinkedLedgerEntries',
    );
    await expectCollection('accountSettings').toExist();
  },
});
