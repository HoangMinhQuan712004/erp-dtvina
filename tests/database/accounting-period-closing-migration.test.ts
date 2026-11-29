import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-period-closing-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const TABLES = [
  'accountingPeriods',
  'accountingPeriodClosedDocuments',
  'periodClosingVouchers',
  'processPeriodClosingVouchers',
  'processPeriodClosingVoucherDetails',
  'accountClosingBalances',
] as const;

// B10: the period, the closing voucher with its job, the closing balances, and two settings; made and dropped as one.
describeMigration('202611291100_accounting_period_closing', {
  sources,
  up: async ({ expectCollection }) => {
    for (const table of TABLES) await expectCollection(table).toExist();
    await expectCollection('accountingPeriods').toHaveIndex(['name']);
    await expectCollection('periodClosingVouchers').toHaveIndex([
      'periodEndDate',
    ]);
    await expectCollection('accountClosingBalances').toHaveIndex([
      'periodClosingVoucher',
      'account',
    ]);
    await expectCollection('accountSettings').toHaveField(
      'ignoreAccountClosingBalance',
    );
    await expectCollection('accountSettings').toHaveField('pcvJobTimeout');
    await expectCollection('accountClosingBalances').toHaveField('dimension5');
  },
  down: async ({ expectCollection }) => {
    for (const table of TABLES) await expectCollection(table).not.toExist();
    await expectCollection('accountSettings').toExist();
    await expectCollection('accountSettings').not.toHaveField('pcvJobTimeout');
    await expectCollection('accountSettings').not.toHaveField(
      'ignoreAccountClosingBalance',
    );
  },
});
