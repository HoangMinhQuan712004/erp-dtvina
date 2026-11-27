import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-journal-entry-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const HEADER = [
  'number',
  'status',
  'postingStatus',
  'title',
  'voucherType',
  'postingDate',
  'chequeNo',
  'chequeDate',
  'userRemark',
  'totalDebit',
  'totalCredit',
  'difference',
  'multiCurrency',
  'totalAmountCurrency',
  'totalAmount',
  'totalAmountInWords',
  'remark',
  'customRemark',
  'billNo',
  'billDate',
  'dueDate',
  'writeOffBasedOn',
  'writeOffAmount',
  'payToRecdFrom',
  'modeOfPayment',
  'isOpening',
  'reversalOf',
  'isSystemGenerated',
] as const;
const LINE = [
  'documentId',
  'sort',
  'account',
  'accountType',
  'costCenter',
  'partyType',
  'party',
  'accountCurrency',
  'exchangeRate',
  'debitInAccountCurrency',
  'debit',
  'creditInAccountCurrency',
  'credit',
  'referenceType',
  'referenceName',
  'referenceDueDate',
  'isAdvance',
  'userRemark',
  'againstAccount',
  'bankAccount',
  'referenceDetailNo',
  'advanceVoucherType',
  'advanceVoucherNo',
] as const;

// B5: the journal entry and its account lines (so-va-thanh-toan.md 4.1 and 4.2). `down` drops both.
describeMigration('202611281100_accounting_journal_entry', {
  sources,
  up: async ({ connection, expectCollection }) => {
    for (const field of HEADER)
      await expectCollection('journalEntries').toHaveField(field);
    for (const field of LINE)
      await expectCollection('journalEntryAccounts').toHaveField(field);
    await expectCollection('journalEntries').toHaveIndex(['reversalOf']);
    await expectCollection('journalEntryAccounts').toHaveIndex([
      'referenceType',
      'referenceName',
    ]);
    await connection.query
      .insertInto('journalEntries')
      .values({
        id: 'j1',
        number: 'PKT-1',
        status: 'draft',
        postingDate: '2026-01-02',
        totalDebit: 1234.5,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .execute();
    const read = await connection.query
      .selectFrom('journalEntries')
      .select(['voucherType', 'totalDebit', 'isOpening'])
      .where('id', '=', 'j1')
      .executeTakeFirstOrThrow<Record<string, unknown>>();
    expect(read.voucherType).toBe('journalEntry');
    expect(Number(read.totalDebit)).toBe(1234.5);
    expect(read.isOpening === false || read.isOpening === 0).toBe(true);
  },
  down: async ({ expectCollection }) => {
    await expectCollection('journalEntries').not.toExist();
    await expectCollection('journalEntryAccounts').not.toExist();
  },
});
