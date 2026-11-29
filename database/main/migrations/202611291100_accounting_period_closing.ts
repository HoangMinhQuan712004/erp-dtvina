import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';

/**
 * Step B10 of the accounting completion plan (docs/design/accounting-completion-plan.md; docs/design/accounting-fields/
 * gd2-so-ky-chieu.md, sections 1.1 to 1.6 and 8.1): the accounting period, the period closing voucher with the process that
 * runs it in the background, the account closing balance, and the two new columns of Accounts Settings.
 *
 * - `accountingPeriods` (catalog: `name` is `period_name`, `active` is `disabled` the other way round) and its child
 *   `accountingPeriodClosedDocuments` (`closed_documents`). The name is unique (autoname `field:period_name`); one company, so
 *   it is not suffixed with the company's abbreviation and there is no `company` column anywhere below.
 * - `periodClosingVouchers`: a document table like `journalEntries` (the framework's columns) with the fields of
 *   period_closing_voucher.json. `fiscalYear` and `closingAccountHead` are ids of catalog rows. `stockValueDifference` is the
 *   Kho field, kept and never written until stock exists.
 * - `processPeriodClosingVouchers` (one row per voucher, `parentPcv` unique) and `processPeriodClosingVoucherDetails` (one row
 *   per day and report type; `parentField` is ERPNext's `normal_balances` or `z_opening_balances`). `claimedAt` and `attempts`
 *   are erp2's: a day is claimed by an atomic update, and a claim older than `pcvJobTimeout` is taken again, so a process that
 *   died does not leave the voucher stuck. The two JSON columns are text.
 * - `accountClosingBalances`: the 16 fields of account_closing_balance.json plus `dimension1..5` (ERPNext adds one column per
 *   dimension) and `createdAt`. No `company`. The reporting-currency columns are phase 3's, stored from now.
 * - `accountSettings.ignoreAccountClosingBalance` (default false) and `pcvJobTimeout` (default 3600 seconds).
 *
 * Nothing here has a foreign key (the framework's convention); every column a list or a report filters on is indexed.
 * Self-contained: every field is written out, never imported from the type declarations. `down` drops the tables and the columns.
 */

const money = (c: CollectionDefinitionBuilder, name: string): void => {
  c.decimal(name, { precision: 21, scale: 9 }).nullable();
};
const amount = (c: CollectionDefinitionBuilder, name: string): void => {
  c.decimal(name, { precision: 21, scale: 9 }).notNull().defaultTo(0);
};

const migration: MigrationDefinition = defineMigration({
  name: '202611291100_accounting_period_closing',
  async up({ builder }) {
    // 1.2 closed_document, then 1.1 accounting_period.
    await builder.createCollection('accountingPeriodClosedDocuments', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('documentType', { length: 64 }).notNull();
      c.boolean('closed').notNull().defaultTo(false);
      c.primary('id', { name: 'pk_accounting_period_closed_documents' });
      c.index(['documentId'], {
        name: 'ix_accounting_period_closed_documents_document',
      });
      c.index(['documentType', 'documentId'], {
        name: 'ix_accounting_period_closed_documents_type',
      });
    });
    await builder.createCollection('accountingPeriods', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('code', { length: 100 }).nullable();
      c.boolean('active').notNull().defaultTo(true);
      c.string('ownerId', { length: 64 }).nullable();
      c.string('createdById', { length: 64 }).nullable();
      c.string('updatedById', { length: 64 }).nullable();
      c.text('searchText').nullable();
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      c.string('name', { length: 255 }).notNull();
      c.date('startDate').notNull();
      c.date('endDate').notNull();
      c.string('exemptedRole', { length: 64 }).nullable();
      c.hasMany('closedDocuments', 'accountingPeriodClosedDocuments', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.primary('id', { name: 'pk_accounting_periods' });
      c.index(['createdAt', 'id'], { name: 'ix_accounting_periods_created' });
      c.unique(['code'], { name: 'uq_accounting_periods_code' });
      c.unique(['name'], { name: 'uq_accounting_periods_name' });
      c.index(['active'], { name: 'ix_accounting_periods_active' });
      c.index(['ownerId'], { name: 'ix_accounting_periods_owner' });
      c.index(['startDate', 'endDate'], {
        name: 'ix_accounting_periods_dates',
      });
    });

    // 1.3 period_closing_voucher.
    await builder.createCollection('periodClosingVouchers', (c) => {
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
      c.date('transactionDate').nullable();
      c.string('fiscalYear', { length: 64 }).nullable();
      c.string('closingAccountHead', { length: 64 }).nullable();
      money(c, 'stockValueDifference');
      c.text('remarks').nullable();
      c.string('gleProcessingStatus', { length: 16 }).nullable();
      c.text('errorMessage').nullable();
      c.date('periodEndDate').nullable();
      c.date('periodStartDate').nullable();
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_period_closing_vouchers' });
      c.index(['createdAt', 'id'], { name: 'ix_period_closing_vouchers_created' });
      c.index(['status'], { name: 'ix_period_closing_vouchers_status' });
      c.index(['number'], { name: 'ix_period_closing_vouchers_number' });
      c.index(['ownerId'], { name: 'ix_period_closing_vouchers_owner' });
      c.index(['unitId'], { name: 'ix_period_closing_vouchers_unit' });
      c.index(['fiscalYear'], { name: 'ix_period_closing_vouchers_fiscal_year' });
      c.index(['closingAccountHead'], {
        name: 'ix_period_closing_vouchers_closing_account',
      });
      c.index(['periodEndDate'], { name: 'ix_period_closing_vouchers_end' });
      c.index(['periodStartDate'], { name: 'ix_period_closing_vouchers_start' });
      c.index(['gleProcessingStatus'], {
        name: 'ix_period_closing_vouchers_processing',
      });
      c.index(['transactionDate'], { name: 'ix_period_closing_vouchers_date' });
    });

    // 1.4 and 1.5 process_period_closing_voucher and its days.
    await builder.createCollection('processPeriodClosingVouchers', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('parentPcv', { length: 64 }).notNull();
      c.string('status', { length: 16 }).notNull().defaultTo('queued');
      c.text('plClosingBalance').nullable();
      c.text('bsClosingBalance').nullable();
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_process_period_closing_vouchers' });
      c.unique(['parentPcv'], { name: 'uq_process_period_closing_vouchers_pcv' });
      c.index(['status'], { name: 'ix_process_period_closing_vouchers_status' });
    });
    await builder.createCollection('processPeriodClosingVoucherDetails', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('parentField', { length: 16 }).notNull().defaultTo('normal');
      c.date('processingDate').notNull();
      c.string('status', { length: 16 }).notNull().defaultTo('queued');
      c.text('closingBalance').nullable();
      c.string('reportType', { length: 16 }).notNull().defaultTo('profitAndLoss');
      c.datetime('claimedAt').nullable();
      c.integer('attempts').notNull().defaultTo(0);
      c.primary('id', { name: 'pk_process_period_closing_voucher_details' });
      c.index(['documentId', 'status'], {
        name: 'ix_process_period_closing_voucher_details_status',
      });
      c.unique(['documentId', 'parentField', 'reportType', 'processingDate'], {
        name: 'uq_process_period_closing_voucher_details_day',
      });
    });

    // 1.6 account_closing_balance.
    await builder.createCollection('accountClosingBalances', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.date('closingDate').notNull();
      c.string('account', { length: 64 }).notNull();
      c.string('costCenter', { length: 64 }).nullable();
      amount(c, 'debit');
      amount(c, 'credit');
      c.string('accountCurrency', { length: 8 }).nullable();
      amount(c, 'debitInAccountCurrency');
      amount(c, 'creditInAccountCurrency');
      c.string('project', { length: 64 }).nullable();
      c.string('financeBook', { length: 64 }).nullable();
      c.string('periodClosingVoucher', { length: 64 }).notNull();
      c.boolean('isPeriodClosingVoucherEntry').notNull().defaultTo(false);
      money(c, 'debitInReportingCurrency');
      money(c, 'creditInReportingCurrency');
      c.decimal('reportingCurrencyExchangeRate', {
        precision: 21,
        scale: 9,
      }).nullable();
      for (const index of [1, 2, 3, 4, 5])
        c.string(`dimension${index}`, { length: 140 }).nullable();
      c.datetime('createdAt').notNull();
      c.primary('id', { name: 'pk_account_closing_balances' });
      // The report reads one voucher's rows (`period_closing_voucher = …`, grouped by account); the cancel deletes by it.
      c.index(['periodClosingVoucher', 'account'], {
        name: 'ix_account_closing_balances_voucher',
      });
      c.index(['closingDate'], { name: 'ix_account_closing_balances_date' });
      c.index(['account'], { name: 'ix_account_closing_balances_account' });
    });

    // 8.1 the settings.
    await builder.alterCollection('accountSettings', (c) => {
      c.boolean('ignoreAccountClosingBalance').notNull().defaultTo(false);
      c.integer('pcvJobTimeout').notNull().defaultTo(3600);
    });
  },
  async down({ builder }) {
    await builder.alterCollection('accountSettings', (c) => {
      c.dropFields('ignoreAccountClosingBalance', 'pcvJobTimeout');
    });
    await builder.dropCollection('accountClosingBalances');
    await builder.dropCollection('processPeriodClosingVoucherDetails');
    await builder.dropCollection('processPeriodClosingVouchers');
    await builder.dropCollection('periodClosingVouchers');
    await builder.dropCollection('accountingPeriods');
    await builder.dropCollection('accountingPeriodClosedDocuments');
  },
});

export default migration;
