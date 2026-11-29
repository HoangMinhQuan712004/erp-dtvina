import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';

/**
 * Step B13 of the accounting completion plan, automatic reconciliation part (docs/design/accounting-completion-plan.md;
 * docs/design/accounting-fields/gd2-so-ky-chieu.md, sections 7.1 to 7.3 and 8.1): the process payment reconciliation (a document
 * that is approved and cancelled) with its log and the log's allocations, and the three settings of Accounts Settings that drive it.
 *
 * - `processPaymentReconciliations`: ERPNext's `status` is `reconciliationStatus` here because a document's own `status` column is its
 *   lifecycle. `company` is the one company, `amended_from` is Frappe's own. `runToken` and `runClaimedAt` are erp2's: the lease with
 *   which one process at a time works on a document (a lease older than the timeout is taken again by another process).
 * - `processPaymentReconciliationLogs`: one row for each process (`processPr` is unique), with the counters of its allocations.
 * - `processPaymentReconciliationLogAllocations`: the pairs the FIFO allocation made. `costCenter` (the payment's, which the manual
 *   reconciliation takes for the difference row) and `attempts` and `lastError` (a batch that fails is tried again up to three times)
 *   are erp2's.
 * - `accountSettings`: `autoReconcilePayments` (off), `autoReconciliationJobTrigger` (minutes between runs of the schedule, 15) and
 *   `reconciliationQueueSize` (how many different filters one run takes, 5); the ranges are checked by the settings code.
 *
 * Nothing has a foreign key (the framework's convention). Self-contained: every field is written out, never imported from the
 * declarations. `down` drops what `up` made.
 */

const money = (c: CollectionDefinitionBuilder, name: string): void => {
  c.decimal(name, { precision: 21, scale: 9 }).nullable();
};

/** The columns every document table has (the framework's), as the repost migration writes them. */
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

const migration: MigrationDefinition = defineMigration({
  name: '202611291800_accounting_auto_reconciliation',
  async up({ builder }) {
    await builder.createCollection('processPaymentReconciliationLogAllocations', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('referenceType', { length: 32 }).notNull();
      c.string('referenceName', { length: 64 }).notNull();
      c.string('referenceRow', { length: 64 }).nullable();
      c.string('invoiceType', { length: 32 }).notNull();
      c.string('invoiceNumber', { length: 64 }).notNull();
      money(c, 'allocatedAmount');
      money(c, 'unreconciledAmount');
      money(c, 'amount');
      c.boolean('isAdvance').notNull().defaultTo(false);
      money(c, 'differenceAmount');
      c.string('differenceAccount', { length: 64 }).nullable();
      money(c, 'exchangeRate');
      c.string('currency', { length: 8 }).nullable();
      c.boolean('reconciled').notNull().defaultTo(false);
      c.date('gainLossPostingDate').nullable();
      c.string('costCenter', { length: 64 }).nullable();
      c.integer('attempts').notNull().defaultTo(0);
      c.text('lastError').nullable();
      c.primary('id', {
        name: 'pk_process_payment_reconciliation_log_allocations',
      });
      c.index(['documentId', 'reconciled'], {
        name: 'ix_ppr_log_allocations_document',
      });
    });
    await builder.createCollection('processPaymentReconciliationLogs', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('processPr', { length: 64 }).notNull();
      c.string('status', { length: 24 }).notNull().defaultTo('running');
      c.boolean('reconciled').notNull().defaultTo(false);
      c.integer('totalAllocations').notNull().defaultTo(0);
      c.boolean('allocated').notNull().defaultTo(false);
      c.integer('reconciledEntries').notNull().defaultTo(0);
      c.text('errorLog').nullable();
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      c.hasMany('allocations', 'processPaymentReconciliationLogAllocations', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.primary('id', { name: 'pk_process_payment_reconciliation_logs' });
      c.unique(['processPr'], { name: 'uq_ppr_logs_process' });
    });
    await builder.createCollection('processPaymentReconciliations', (c) => {
      documentColumns(c);
      c.string('partyType', { length: 16 }).nullable();
      c.string('party', { length: 64 }).nullable();
      c.string('receivablePayableAccount', { length: 64 }).nullable();
      c.date('fromInvoiceDate').nullable();
      c.date('toInvoiceDate').nullable();
      c.date('fromPaymentDate').nullable();
      c.date('toPaymentDate').nullable();
      c.string('costCenter', { length: 64 }).nullable();
      c.string('bankCashAccount', { length: 64 }).nullable();
      c.text('errorLog').nullable();
      c.string('defaultAdvanceAccount', { length: 64 }).nullable();
      // `status` of ERPNext: draft, queued, running, paused, completed, partially reconciled, failed, cancelled.
      c.string('reconciliationStatus', { length: 24 })
        .notNull()
        .defaultTo('draft');
      // The lease of the process that works on the document now.
      c.string('runToken', { length: 64 }).nullable();
      c.datetimeTz('runClaimedAt').nullable();
      c.primary('id', { name: 'pk_process_payment_reconciliations' });
      documentIndexes(c, 'process_payment_reconciliations');
      c.index(['reconciliationStatus'], {
        name: 'ix_process_payment_reconciliations_reconciliation_status',
      });
      c.index(['partyType', 'party'], {
        name: 'ix_process_payment_reconciliations_party',
      });
    });
    await builder.alterCollection('accountSettings', (c) => {
      c.boolean('autoReconcilePayments').notNull().defaultTo(false);
      c.integer('autoReconciliationJobTrigger').notNull().defaultTo(15);
      c.integer('reconciliationQueueSize').notNull().defaultTo(5);
    });
  },
  async down({ builder }) {
    await builder.alterCollection('accountSettings', (c) => {
      c.dropFields(
        'autoReconcilePayments',
        'autoReconciliationJobTrigger',
        'reconciliationQueueSize',
      );
    });
    await builder.dropCollection('processPaymentReconciliations');
    await builder.dropCollection('processPaymentReconciliationLogs');
    await builder.dropCollection('processPaymentReconciliationLogAllocations');
  },
});

export default migration;
