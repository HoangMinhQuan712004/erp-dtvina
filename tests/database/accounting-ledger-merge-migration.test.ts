import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-ledger-merge-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// B12 ledger merge: the merge record and its list of accounts.
describeMigration('202611291500_accounting_ledger_merge', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('ledgerMerges').toExist();
    await expectCollection('ledgerMergeAccounts').toExist();
    for (const field of [
      'account',
      'status',
      'rootType',
      'accountName',
      'isGroup',
      'accountType',
      'mergeStartedAt',
    ])
      await expectCollection('ledgerMerges').toHaveField(field);
    for (const field of ['account', 'merged', 'error', 'claimedAt', 'attempts'])
      await expectCollection('ledgerMergeAccounts').toHaveField(field);
  },
  down: async ({ expectCollection }) => {
    await expectCollection('ledgerMerges').not.toExist();
    await expectCollection('ledgerMergeAccounts').not.toExist();
  },
});
