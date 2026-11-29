import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-repost-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const TABLES = [
  'repostAccountingLedgers',
  'repostAccountingLedgerItems',
  'repostPaymentLedgers',
  'repostPaymentLedgerItems',
] as const;

// B12 repost: the two repost documents with their voucher rows, and the setting of the allowed types.
describeMigration('202611291400_accounting_repost', {
  sources,
  up: async ({ expectCollection }) => {
    for (const table of TABLES) await expectCollection(table).toExist();
    for (const field of ['deleteCancelledEntries', 'errorLog', 'repostStatus'])
      await expectCollection('repostAccountingLedgers').toHaveField(field);
    for (const field of [
      'postingDate',
      'voucherType',
      'addManually',
      'repostStatus',
      'repostErrorLog',
    ])
      await expectCollection('repostPaymentLedgers').toHaveField(field);
    for (const table of ['repostAccountingLedgerItems', 'repostPaymentLedgerItems'])
      for (const field of [
        'voucherType',
        'voucherNo',
        'status',
        'traceback',
        'claimedAt',
        'attempts',
      ])
        await expectCollection(table).toHaveField(field);
    await expectCollection('accountSettings').toHaveField('repostAllowedTypes');
  },
  down: async ({ expectCollection }) => {
    for (const table of TABLES) await expectCollection(table).not.toExist();
    await expectCollection('accountSettings').toExist();
    await expectCollection('accountSettings').not.toHaveField(
      'repostAllowedTypes',
    );
  },
});
