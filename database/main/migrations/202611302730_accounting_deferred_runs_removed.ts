import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The run log of the deferral job goes (the owner's order of 2026-11-30, "cứ xoá đi, data test không ấy mà"). ERPNext has no such
 * table: the monthly job makes a Process Deferred Accounting for each type and approves it (deferred_revenue.py:487-510), and the
 * document is the record of the run. The job here asks the documents whether the month of a type has its document, so
 * `deferredRuns` (a claim row for each run, with its status, its count and its errors) is dropped.
 *
 * Self-contained: the table is written out. `down` makes the table again, empty (the rows were test data).
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611302730_accounting_deferred_runs_removed',
  async up({ builder }) {
    await builder.dropCollection('deferredRuns');
  },
  async down({ builder }) {
    await builder.createCollection('deferredRuns', (c) => {
      c.string('id', { length: 64 }).notNull();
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
  },
});

export default migration;
