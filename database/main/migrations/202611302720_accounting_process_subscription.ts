import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';

/**
 * Process Subscription is a document to approve, as in ERPNext (accounts/doctype/process_subscription/process_subscription.json:
 * `is_submittable 1`, `posting_date` required, `subscription` optional), not a log of runs (the owner's order of 2026-11-30, "cứ xoá
 * đi, data test không ấy mà").
 *
 * `processSubscriptions` was the log (one row for each run of the daily job or of "Chạy tất cả": counts, errors, trigger). It is
 * dropped and made again as the table of the document: the document columns of every document type, `postingDate` and `subscription`.
 * The old rows are not kept (test data). Self-contained: every column is written out. `down` drops the document table and makes the
 * log table again as the first version of this table had it, empty.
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

const migration: MigrationDefinition = defineMigration({
  name: '202611302720_accounting_process_subscription',
  async up({ builder }) {
    await builder.dropCollection('processSubscriptions');
    await builder.createCollection('processSubscriptions', (c) => {
      documentColumns(c);
      c.date('postingDate').notNull();
      c.string('subscription', { length: 64 }).nullable();
      c.primary('id', { name: 'pk_process_subscriptions' });
      c.index(['createdAt', 'id'], { name: 'ix_process_subscriptions_created' });
      c.index(['status'], { name: 'ix_process_subscriptions_status' });
      c.index(['number'], { name: 'ix_process_subscriptions_number' });
      c.index(['ownerId'], { name: 'ix_process_subscriptions_owner' });
      c.index(['unitId'], { name: 'ix_process_subscriptions_unit' });
      c.index(['postingDate'], { name: 'ix_process_subscriptions_posting' });
      c.index(['subscription'], { name: 'ix_process_subscriptions_subscription' });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('processSubscriptions');
    await builder.createCollection('processSubscriptions', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.date('postingDate').notNull();
      c.string('subscription', { length: 64 }).nullable();
      c.integer('processed').notNull().defaultTo(0);
      c.integer('invoicesMade').notNull().defaultTo(0);
      c.integer('failed').notNull().defaultTo(0);
      c.text('errorLog').nullable();
      c.string('trigger', { length: 16 }).notNull().defaultTo('daily');
      c.string('createdById', { length: 64 }).nullable();
      c.datetime('startedAt').notNull();
      c.datetime('finishedAt').nullable();
      c.primary('id', { name: 'pk_process_subscriptions' });
      c.index(['startedAt'], { name: 'ix_process_subscriptions_started' });
    });
  },
});

export default migration;
