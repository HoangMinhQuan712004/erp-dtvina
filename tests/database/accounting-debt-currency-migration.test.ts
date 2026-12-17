import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-debt-currency-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// `up` adds the columns and the index; the harness rolls back and compares the schema with the one before.
describeMigration('202612170800_debt_currency', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('bankAccounts').toHaveField('currency');
    await expectCollection('glEntries').toHaveField('bankAccount');
    await expectCollection('paymentEntries').toHaveField('partyCurrency');
    await expectCollection('exchangeRateRevaluationAccounts').toHaveField(
      'bankAccount',
    );
    await expectCollection('exchangeRateRevaluationAccounts').toHaveField(
      'isAdvance',
    );
    await expectCollection('exchangeRateRevaluationAccounts').toHaveField(
      'provisionedAmount',
    );
  },
});

describeMigration('202612170810_revaluation_bank_account_index', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('exchangeRateRevaluationAccounts').toHaveIndex([
      'bankAccount',
    ]);
  },
});
