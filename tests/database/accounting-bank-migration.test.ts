import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-bank-test',
    directory: path.resolve(import.meta.dirname, '../../database/main/migrations'),
  },
];

// B15: the bank transaction, its rules and balances, the import log, and the clearance date on payment and journal entries.
describeMigration('202611291900_accounting_bank', {
  sources,
  up: async ({ expectCollection }) => {
    for (const name of [
      'bankTransactions',
      'bankTransactionPayments',
      'bankTransactionRules',
      'bankTransactionRuleConditions',
      'bankTransactionRuleAccounts',
      'bankTransactionMappings',
      'bankAccountBalances',
      'bankAccountTypes',
      'bankAccountSubtypes',
      'bankStatementImportLogs',
      'bankStatementImportLogColumnMaps',
    ])
      await expectCollection(name).toExist();
    await expectCollection('bankTransactions').toHaveIndex(['bankAccount']);
    await expectCollection('bankTransactions').toHaveIndex(['transactionId']);
    await expectCollection('bankTransactionPayments').toHaveIndex(['documentId']);
    await expectCollection('paymentEntries').toHaveIndex(['clearanceDate']);
    await expectCollection('journalEntries').toHaveIndex(['clearanceDate']);
  },
  down: async ({ expectCollection }) => {
    for (const name of [
      'bankTransactions',
      'bankTransactionPayments',
      'bankTransactionRules',
      'bankTransactionRuleConditions',
      'bankTransactionRuleAccounts',
      'bankTransactionMappings',
      'bankAccountBalances',
      'bankAccountTypes',
      'bankAccountSubtypes',
      'bankStatementImportLogs',
      'bankStatementImportLogColumnMaps',
    ])
      await expectCollection(name).not.toExist();
    // The vouchers and the bank accounts stay.
    await expectCollection('paymentEntries').toExist();
    await expectCollection('bankAccounts').toExist();
  },
});
