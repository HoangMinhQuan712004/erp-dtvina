import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-deferred-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// B19: the deferral columns of the item, the company, the invoice rows, the accounts settings and the journal entry, and the three tables
// of the run, the marker and the document, are made and dropped as one; the invoices stay.
describeMigration('202611300600_accounting_deferred', {
  sources,
  up: async ({ expectCollection }) => {
    for (const name of [
      'processDeferredAccountings',
      'deferredRuns',
      'deferredBookings',
    ])
      await expectCollection(name).toExist();
    await expectCollection('deferredRuns').toHaveIndex(['lockKey']);
    await expectCollection('deferredBookings').toHaveIndex([
      'voucherType',
      'voucherId',
      'lineId',
      'periodEnd',
    ]);
    for (const field of [
      'enableDeferredRevenue',
      'noOfMonths',
      'enableDeferredExpense',
      'noOfMonthsExp',
    ])
      await expectCollection('items').toHaveField(field);
    for (const table of ['itemDefaultRows', 'itemGroupDefaultRows'])
      for (const field of ['deferredRevenueAccount', 'deferredExpenseAccount'])
        await expectCollection(table).toHaveField(field);
    for (const field of [
      'defaultDeferredRevenueAccount',
      'defaultDeferredExpenseAccount',
    ])
      await expectCollection('companies').toHaveField(field);
    for (const field of [
      'automaticallyProcessDeferredAccountingEntry',
      'bookDeferredEntriesViaJournalEntry',
      'submitJournalEntries',
      'bookDeferredEntriesBasedOn',
    ])
      await expectCollection('accountSettings').toHaveField(field);
    for (const [table, flag] of [
      ['salesInvoiceItems', 'enableDeferredRevenue'],
      ['purchaseInvoiceItems', 'enableDeferredExpense'],
    ] as const) {
      await expectCollection(table).toHaveField(flag);
      for (const field of [
        'serviceStartDate',
        'serviceEndDate',
        'serviceStopDate',
      ])
        await expectCollection(table).toHaveField(field);
      await expectCollection(table).toHaveIndex([flag, 'serviceEndDate']);
    }
    await expectCollection('journalEntries').toHaveField(
      'processDeferredAccounting',
    );
  },
  down: async ({ expectCollection }) => {
    for (const name of [
      'processDeferredAccountings',
      'deferredRuns',
      'deferredBookings',
    ])
      await expectCollection(name).not.toExist();
    await expectCollection('items').not.toHaveField('enableDeferredRevenue');
    await expectCollection('companies').not.toHaveField(
      'defaultDeferredRevenueAccount',
    );
    await expectCollection('accountSettings').not.toHaveField(
      'bookDeferredEntriesBasedOn',
    );
    await expectCollection('salesInvoiceItems').not.toHaveField(
      'serviceStopDate',
    );
    await expectCollection('purchaseInvoiceItems').not.toHaveField(
      'enableDeferredExpense',
    );
    await expectCollection('journalEntries').not.toHaveField(
      'processDeferredAccounting',
    );
    await expectCollection('salesInvoices').toExist();
  },
});

// The follow-up: the marker's mode (and the trigram indexes on PostgreSQL).
describeMigration('202611300610_accounting_deferred_mode', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('deferredBookings').toHaveField('mode');
  },
  down: async ({ expectCollection }) => {
    await expectCollection('deferredBookings').not.toHaveField('mode');
    await expectCollection('deferredBookings').toExist();
  },
});

// The indexes the document list asks of the new filterable columns.
describeMigration('202611300620_accounting_deferred_indexes', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('processDeferredAccountings').toHaveIndex([
      'startDate',
    ]);
    await expectCollection('processDeferredAccountings').toHaveIndex([
      'postingDate',
    ]);
    await expectCollection('budgets').toHaveIndex(['revisionOf']);
  },
  down: async ({ expectCollection }) => {
    await expectCollection('processDeferredAccountings').not.toHaveIndex([
      'startDate',
    ]);
    await expectCollection('budgets').not.toHaveIndex(['revisionOf']);
    await expectCollection('processDeferredAccountings').toExist();
  },
});
