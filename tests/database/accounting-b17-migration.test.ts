import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-b17-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// B17: the foreign currency tables and columns are made and dropped as one; the entries and invoices stay.
describeMigration('202611300010_accounting_foreign_currency', {
  sources,
  up: async ({ expectCollection }) => {
    for (const name of [
      'currencies',
      'currencyExchanges',
      'financeBooks',
      'currencyExchangeSettings',
      'fxFetchRuns',
      'revaluationRuns',
      'exchangeRateRevaluations',
      'exchangeRateRevaluationAccounts',
      'bankGuarantees',
    ])
      await expectCollection(name).toExist();
    await expectCollection('currencyExchanges').toHaveIndex([
      'fromCurrency',
      'toCurrency',
      'date',
    ]);
    await expectCollection('journalEntries').toHaveIndex(['financeBook']);
    await expectCollection('bankGuarantees').toHaveIndex(['bgType']);
  },
  down: async ({ expectCollection }) => {
    for (const name of [
      'currencies',
      'currencyExchanges',
      'financeBooks',
      'currencyExchangeSettings',
      'fxFetchRuns',
      'revaluationRuns',
      'exchangeRateRevaluations',
      'exchangeRateRevaluationAccounts',
      'bankGuarantees',
    ])
      await expectCollection(name).not.toExist();
    await expectCollection('journalEntries').toExist();
    await expectCollection('salesInvoiceItems').toExist();
    await expectCollection('accountSettings').toExist();
  },
});
