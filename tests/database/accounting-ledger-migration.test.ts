import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-ledger-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

/** The two partial indexes of the live ledger rows: created on PostgreSQL only (SQLite and MySQL have no `INCLUDE`/partial form here). */
async function partialIndexes(connection: {
  client<T>(): Promise<T>;
}): Promise<{ name: string; definition: string }[]> {
  const knex = await connection.client<Knex>();
  const result = await knex.raw(
    `SELECT indexname AS name, indexdef AS definition FROM pg_indexes
     WHERE schemaname = current_schema() AND tablename = 'gl_entries' AND indexname LIKE 'gle_active_%' ORDER BY indexname`,
  );
  return result.rows;
}

const GL_COLUMNS = [
  'postingDate',
  'transactionDate',
  'account',
  'partyType',
  'party',
  'costCenter',
  'debit',
  'credit',
  'accountCurrency',
  'debitInAccountCurrency',
  'creditInAccountCurrency',
  'against',
  'againstVoucherType',
  'againstVoucher',
  'voucherType',
  'voucherNo',
  'voucherNumber',
  'voucherDetailNo',
  'project',
  'remarks',
  'isOpening',
  'isAdvance',
  'fiscalYear',
  'financeBook',
  'dueDate',
  'isCancelled',
  'transactionCurrency',
  'transactionExchangeRate',
  'debitInTransactionCurrency',
  'creditInTransactionCurrency',
  'voucherSubtype',
  'debitInReportingCurrency',
  'creditInReportingCurrency',
  'reportingCurrencyExchangeRate',
  'dimension1',
  'dimension5',
  'sort',
  'createdAt',
] as const;
const PLE_COLUMNS = [
  'postingDate',
  'accountType',
  'account',
  'partyType',
  'party',
  'voucherType',
  'voucherNo',
  'againstVoucherType',
  'againstVoucherNo',
  'amount',
  'accountCurrency',
  'amountInAccountCurrency',
  'delinked',
  'costCenter',
  'project',
  'dueDate',
  'financeBook',
  'remarks',
  'voucherDetailNo',
  'dimension1',
  'dimension5',
  'createdAt',
] as const;

// The two ledgers of B4 (accounting-plan.md): every column and index of so-va-thanh-toan.md 2.1 and 2.2 that stage 1 keeps,
// and the Accounts Settings check of the immutable ledger. `down` takes them away.
describeMigration('202611281000_accounting_ledger', {
  sources,
  up: async ({ connection, expectCollection }) => {
    for (const field of GL_COLUMNS)
      await expectCollection('glEntries').toHaveField(field);
    for (const field of PLE_COLUMNS)
      await expectCollection('paymentLedgerEntries').toHaveField(field);
    await expectCollection('glEntries').toHaveIndex([
      'voucherType',
      'voucherNo',
    ]);
    await expectCollection('glEntries').toHaveIndex([
      'account',
      'isCancelled',
      'postingDate',
    ]);
    await expectCollection('glEntries').toHaveIndex(['partyType', 'party']);
    await expectCollection('paymentLedgerEntries').toHaveIndex([
      'againstVoucherNo',
      'againstVoucherType',
    ]);
    await expectCollection('paymentLedgerEntries').toHaveIndex([
      'voucherType',
      'voucherNo',
    ]);
    await expectCollection('accountSettings').toHaveField(
      'enableImmutableLedger',
    );
    // The check starts off, on the row that exists.
    const row = await connection.query
      .selectFrom('accountSettings')
      .select(['enableImmutableLedger'])
      .where('id', '=', 'main')
      .executeTakeFirstOrThrow<{ enableImmutableLedger: unknown }>();
    expect(
      row.enableImmutableLedger === false || row.enableImmutableLedger === 0,
    ).toBe(true);
    // A line can be written and read back with its amounts exact to nine decimals.
    await connection.query
      .insertInto('glEntries')
      .values({
        id: 'g1',
        postingDate: '2026-01-02',
        account: 'a',
        voucherType: 'T',
        voucherNo: 'v',
        debit: 1234.5,
        credit: 0,
        createdAt: new Date(),
      })
      .execute();
    const read = await connection.query
      .selectFrom('glEntries')
      .select(['debit', 'isCancelled', 'transactionExchangeRate'])
      .where('id', '=', 'g1')
      .executeTakeFirstOrThrow<Record<string, unknown>>();
    expect(Number(read.debit)).toBe(1234.5);
    expect(read.isCancelled === false || read.isCancelled === 0).toBe(true);
    expect(Number(read.transactionExchangeRate)).toBe(1);
    if (connection.dialect === 'postgres') {
      const found = await partialIndexes(connection);
      expect(found.map((index) => index.name)).toEqual([
        'gle_active_cover',
        'gle_active_detail',
      ]);
      for (const index of found)
        expect(index.definition).toMatch(
          /WHERE \(?\(?"?is_cancelled"?\)? = false\)?/,
        );
      expect(found[0].definition).toMatch(/INCLUDE \(debit, credit\)/);
    }
  },
  down: async ({ connection, expectCollection }) => {
    if (connection.dialect === 'postgres')
      expect(await partialIndexes(connection)).toEqual([]);
    await expectCollection('glEntries').not.toExist();
    await expectCollection('paymentLedgerEntries').not.toExist();
    await expectCollection('accountSettings').not.toHaveField(
      'enableImmutableLedger',
    );
  },
});
