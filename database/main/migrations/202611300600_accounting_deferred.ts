import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';

/**
 * Step B19 of the accounting completion plan (docs/design/accounting-fields/gd3-ngan-sach-phan-bo.md, section 3): deferred revenue
 * and expense, the entries that move an amount booked to a holding account (3387, 242) into income or expense, month by month.
 *
 * - The columns of the specification's section 3 table: `items` (`enableDeferredRevenue`, `noOfMonths`, `enableDeferredExpense`,
 *   `noOfMonthsExp`) and the default rows of an item and an item group (`deferredRevenueAccount`, `deferredExpenseAccount`);
 *   `companies` (`defaultDeferredRevenueAccount`, `defaultDeferredExpenseAccount`); the rows of a sales invoice and of a purchase
 *   invoice (the flag, the holding account, the service start, end and stop dates); `accountSettings` (the four settings of 3.4);
 *   `journalEntries.processDeferredAccounting` (the run a deferred journal belongs to).
 * - `processDeferredAccountings` (process_deferred_accounting.json, a document that is approved and cancelled; `amended_from` is
 *   not made, a wrong run is cancelled and made again).
 * - `deferredRuns`: one row for each run of the hourly job and each run made by hand, with a unique `lockKey`; two processes that
 *   both find a month missing insert the same key and only one does the work. Its `errors` list the rows that could not be booked.
 * - `deferredBookings`: one row for each period of each invoice row, written in the same transaction as the entries; a unique key
 *   on the period makes a second booking of it impossible (3.5), and the last `periodEnd` of a row is where the next one starts.
 * - Indexes: the row tables by (flag, service end) for the choice of the invoices to book (6.1), and the run of a booking.
 *
 * Nothing has a foreign key (the framework's convention). Self-contained: every column is written out, never imported from the
 * declarations. `down` drops what `up` made and nothing else.
 */

const documentColumns = (c: CollectionDefinitionBuilder): void => {
  c.string('id', { length: 64 }).notNull();
  c.string('number', { length: 64 }).nullable();
  c.string('numberingSeriesId', { length: 64 }).nullable();
  c.string('referenceNo', { length: 100 }).nullable();
  c.string('unitId', { length: 64 }).nullable();
  c.string('status', { length: 32 }).notNull().defaultTo('draft');
  c.text('scopeUsers').nullable();
  c.text('scopeUnits').nullable();
  c.text('viewerUsers').nullable();
  c.text('approverUsers').nullable();
  c.text('workUnits').nullable();
  c.string('paramVersionId', { length: 64 }).nullable();
  c.integer('lifecycleVersion').nullable();
  c.datetimeTz('statusChangedAt').nullable();
  c.string('processDefinition', { length: 100 }).nullable();
  c.string('ownerId', { length: 64 }).nullable();
  c.string('createdById', { length: 64 }).nullable();
  c.string('updatedById', { length: 64 }).nullable();
  c.text('searchText').nullable();
  c.datetime('createdAt').notNull();
  c.datetime('updatedAt').notNull();
};

const documentIndexes = (c: CollectionDefinitionBuilder, base: string): void => {
  c.index(['createdAt', 'id'], { name: `ix_${base}_created` });
  c.index(['status'], { name: `ix_${base}_status` });
  c.index(['number'], { name: `ix_${base}_number` });
  c.index(['ownerId'], { name: `ix_${base}_owner` });
  c.index(['unitId'], { name: `ix_${base}_unit` });
};

/** The columns the two invoice row tables get, and the one account column that differs. */
const ROW_TABLES = [
  ['salesInvoiceItems', 'sales_invoice_items', 'Revenue'],
  ['purchaseInvoiceItems', 'purchase_invoice_items', 'Expense'],
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202611300600_accounting_deferred',
  async up({ builder }) {
    await builder.alterCollection('items', (c) => {
      c.boolean('enableDeferredRevenue').notNull().defaultTo(false);
      c.integer('noOfMonths').nullable();
      c.boolean('enableDeferredExpense').notNull().defaultTo(false);
      c.integer('noOfMonthsExp').nullable();
    });
    for (const table of ['itemDefaultRows', 'itemGroupDefaultRows'])
      await builder.alterCollection(table, (c) => {
        c.string('deferredRevenueAccount', { length: 64 }).nullable();
        c.string('deferredExpenseAccount', { length: 64 }).nullable();
      });
    await builder.alterCollection('companies', (c) => {
      c.string('defaultDeferredRevenueAccount', { length: 64 }).nullable();
      c.string('defaultDeferredExpenseAccount', { length: 64 }).nullable();
    });
    await builder.alterCollection('accountSettings', (c) => {
      c.boolean('automaticallyProcessDeferredAccountingEntry').notNull().defaultTo(true);
      c.boolean('bookDeferredEntriesViaJournalEntry').notNull().defaultTo(false);
      c.boolean('submitJournalEntries').notNull().defaultTo(false);
      c.string('bookDeferredEntriesBasedOn', { length: 8 }).notNull().defaultTo('days');
    });
    for (const [collection, table, kind] of ROW_TABLES) {
      await builder.alterCollection(collection, (c) => {
        c.boolean(`enableDeferred${kind}`).notNull().defaultTo(false);
        c.string(`deferred${kind}Account`, { length: 64 }).nullable();
        c.date('serviceStartDate').nullable();
        c.date('serviceEndDate').nullable();
        c.date('serviceStopDate').nullable();
        // The choice of the rows a run books: the flag, then the service that has not ended before the run starts (6.1).
        c.index([`enableDeferred${kind}`, 'serviceEndDate'], {
          name: `ix_${table}_deferred`,
        });
      });
    }
    await builder.alterCollection('journalEntries', (c) => {
      c.string('processDeferredAccounting', { length: 64 }).nullable();
      c.index(['processDeferredAccounting'], {
        name: 'ix_journal_entries_process_deferred',
      });
    });

    await builder.createCollection('processDeferredAccountings', (c) => {
      documentColumns(c);
      c.string('type', { length: 8 }).notNull();
      c.date('startDate').notNull();
      c.date('endDate').notNull();
      c.date('postingDate').notNull();
      c.string('account', { length: 64 }).nullable();
      c.primary('id', { name: 'pk_process_deferred_accountings' });
      documentIndexes(c, 'process_deferred_accountings');
      c.index(['type'], { name: 'ix_process_deferred_accountings_type' });
      c.index(['endDate'], { name: 'ix_process_deferred_accountings_end' });
      c.index(['account'], { name: 'ix_process_deferred_accountings_account' });
    });
    await builder.createCollection('deferredRuns', (c) => {
      c.string('id', { length: 64 }).notNull();
      // `auto:<Income|Expense>:<YYYY-MM>` for the job's run of a month, `manual:<run id>` for one a person made.
      c.string('lockKey', { length: 100 }).notNull();
      c.string('source', { length: 8 }).notNull();
      c.string('type', { length: 8 }).notNull();
      c.date('startDate').notNull();
      c.date('endDate').notNull();
      c.string('processId', { length: 64 }).nullable();
      c.string('status', { length: 16 }).notNull().defaultTo('running');
      c.integer('booked').notNull().defaultTo(0);
      c.text('errors').nullable();
      c.text('notes').nullable();
      c.datetime('startedAt').notNull();
      c.datetime('finishedAt').nullable();
      c.primary('id', { name: 'pk_deferred_runs' });
      c.unique(['lockKey'], { name: 'uq_deferred_runs_lock' });
      c.index(['type', 'endDate'], { name: 'ix_deferred_runs_type_end' });
      c.index(['status'], { name: 'ix_deferred_runs_status' });
      c.index(['processId'], { name: 'ix_deferred_runs_process' });
    });
    await builder.createCollection('deferredBookings', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('voucherType', { length: 32 }).notNull();
      c.string('voucherId', { length: 64 }).notNull();
      c.string('lineId', { length: 64 }).notNull();
      c.date('periodStart').notNull();
      c.date('periodEnd').notNull();
      c.date('bookedOn').notNull();
      c.decimal('amount', { precision: 21, scale: 9 }).notNull().defaultTo(0);
      c.string('processId', { length: 64 }).nullable();
      c.string('runId', { length: 64 }).nullable();
      c.string('journalEntryId', { length: 64 }).nullable();
      c.datetime('createdAt').notNull();
      c.primary('id', { name: 'pk_deferred_bookings' });
      // One period of one row is booked once: a second try finds the key taken (3.5).
      c.unique(['voucherType', 'voucherId', 'lineId', 'periodEnd'], {
        name: 'uq_deferred_bookings_period',
      });
      c.index(['processId'], { name: 'ix_deferred_bookings_process' });
      c.index(['voucherType', 'voucherId'], { name: 'ix_deferred_bookings_voucher' });
    });
  },
  async down({ builder }) {
    for (const table of ['deferredBookings', 'deferredRuns', 'processDeferredAccountings'])
      await builder.dropCollection(table);
    // The index first, in its own change: a column that carries one is dropped after it.
    await builder.alterCollection('journalEntries', (c) => {
      c.dropIndex('ix_journal_entries_process_deferred');
    });
    await builder.alterCollection('journalEntries', (c) => {
      c.dropFields('processDeferredAccounting');
    });
    for (const [collection, table, _kind] of [...ROW_TABLES].reverse())
      await builder.alterCollection(collection, (c) => {
        c.dropIndex(`ix_${table}_deferred`);
      });
    for (const [collection, , kind] of [...ROW_TABLES].reverse())
      await builder.alterCollection(collection, (c) => {
        c.dropFields(
          `enableDeferred${kind}`,
          `deferred${kind}Account`,
          'serviceStartDate',
          'serviceEndDate',
          'serviceStopDate',
        );
      });
    await builder.alterCollection('accountSettings', (c) => {
      c.dropFields(
        'automaticallyProcessDeferredAccountingEntry',
        'bookDeferredEntriesViaJournalEntry',
        'submitJournalEntries',
        'bookDeferredEntriesBasedOn',
      );
    });
    await builder.alterCollection('companies', (c) => {
      c.dropFields('defaultDeferredRevenueAccount', 'defaultDeferredExpenseAccount');
    });
    for (const table of ['itemGroupDefaultRows', 'itemDefaultRows'])
      await builder.alterCollection(table, (c) => {
        c.dropFields('deferredRevenueAccount', 'deferredExpenseAccount');
      });
    await builder.alterCollection('items', (c) => {
      c.dropFields('enableDeferredRevenue', 'noOfMonths', 'enableDeferredExpense', 'noOfMonthsExp');
    });
  },
});

export default migration;
