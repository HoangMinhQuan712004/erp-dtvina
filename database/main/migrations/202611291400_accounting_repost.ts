import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';

/**
 * Step B12 of the accounting completion plan, repost part (docs/design/accounting-completion-plan.md; docs/design/accounting-fields/
 * gd2-so-ky-chieu.md, sections 5.1 to 5.5 and 11.1): the two repost documents, their voucher tables, and the list of document types
 * that may be reposted.
 *
 * - `repostAccountingLedgers` (a document, approved to start and cancelled to stop, like ERPNext's submittable one) with its child
 *   `repostAccountingLedgerItems` (`vouchers`). ERPNext's `status` is `repostStatus` here because a document's own `status` column is
 *   its lifecycle (draft, approved, cancelled). `amended_from`, `scheduled_job` and `company` are not made (Frappe's own, an RQ link,
 *   one company). The item rows carry `claimedAt` and `attempts`, erp2's: a voucher is claimed by an atomic update and a claim older
 *   than the job timeout is taken again, so a process that died leaves nothing stuck (`status` also holds `running`).
 * - `repostPaymentLedgers` with its child `repostPaymentLedgerItems` (`repost_vouchers`), the same claim columns.
 * - `accountSettings.repostAllowedTypes`: the document types that may be reposted, one key per line (`repost_allowed_types`, a table of
 *   doctype names in ERPNext; the four types of stage 1 that post are the default, `hooks.py` without Purchase Receipt).
 *
 * Nothing has a foreign key (the framework's convention); every column a list or the job filters on is indexed. Self-contained: every
 * field is written out, never imported from the declarations. `down` drops the tables and the column.
 */

const DEFAULT_TYPES = 'salesInvoice\npurchaseInvoice\njournalEntry\npaymentEntry';

/** The columns every document table has (the framework's), as `costCenterAllocations` writes them. */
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

/** The voucher row of both documents: the voucher, what the job did with it, and the claim. */
const voucherColumns = (c: CollectionDefinitionBuilder): void => {
  c.string('id', { length: 64 }).notNull();
  c.string('documentId', { length: 64 }).notNull();
  c.integer('sort').nullable();
  c.string('voucherType', { length: 64 }).notNull();
  c.string('voucherNo', { length: 64 }).notNull();
  // The number a person reads (`voucherNo` is the record's id, as the ledger's `voucher_no` is).
  c.string('voucherNumber', { length: 64 }).nullable();
  c.string('status', { length: 16 }).notNull().defaultTo('pending');
  c.text('traceback').nullable();
  c.datetime('claimedAt').nullable();
  c.integer('attempts').notNull().defaultTo(0);
};

const migration: MigrationDefinition = defineMigration({
  name: '202611291400_accounting_repost',
  async up({ builder }) {
    await builder.createCollection('repostAccountingLedgerItems', (c) => {
      voucherColumns(c);
      c.primary('id', { name: 'pk_repost_accounting_ledger_items' });
      c.index(['documentId'], {
        name: 'ix_repost_accounting_ledger_items_document',
      });
      c.index(['status', 'claimedAt'], {
        name: 'ix_repost_accounting_ledger_items_status',
      });
    });
    await builder.createCollection('repostAccountingLedgers', (c) => {
      documentColumns(c);
      c.boolean('deleteCancelledEntries').notNull().defaultTo(false);
      c.text('errorLog').nullable();
      c.string('repostStatus', { length: 24 }).nullable();
      c.hasMany('vouchers', 'repostAccountingLedgerItems', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.primary('id', { name: 'pk_repost_accounting_ledgers' });
      documentIndexes(c, 'repost_accounting_ledgers');
      c.index(['repostStatus'], {
        name: 'ix_repost_accounting_ledgers_repost_status',
      });
    });
    await builder.createCollection('repostPaymentLedgerItems', (c) => {
      voucherColumns(c);
      c.primary('id', { name: 'pk_repost_payment_ledger_items' });
      c.index(['documentId'], {
        name: 'ix_repost_payment_ledger_items_document',
      });
      c.index(['status', 'claimedAt'], {
        name: 'ix_repost_payment_ledger_items_status',
      });
    });
    await builder.createCollection('repostPaymentLedgers', (c) => {
      documentColumns(c);
      c.date('postingDate').nullable();
      c.string('voucherType', { length: 64 }).nullable();
      c.boolean('addManually').notNull().defaultTo(false);
      c.string('repostStatus', { length: 24 }).nullable();
      c.text('repostErrorLog').nullable();
      c.hasMany('repostVouchers', 'repostPaymentLedgerItems', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.primary('id', { name: 'pk_repost_payment_ledgers' });
      documentIndexes(c, 'repost_payment_ledgers');
      c.index(['repostStatus'], {
        name: 'ix_repost_payment_ledgers_repost_status',
      });
    });
    await builder.alterCollection('accountSettings', (c) => {
      c.string('repostAllowedTypes', { length: 1000 })
        .notNull()
        .defaultTo(DEFAULT_TYPES);
    });
  },
  async down({ builder }) {
    await builder.alterCollection('accountSettings', (c) => {
      c.dropFields('repostAllowedTypes');
    });
    await builder.dropCollection('repostPaymentLedgers');
    await builder.dropCollection('repostPaymentLedgerItems');
    await builder.dropCollection('repostAccountingLedgers');
    await builder.dropCollection('repostAccountingLedgerItems');
  },
});

export default migration;
