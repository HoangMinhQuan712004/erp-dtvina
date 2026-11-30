import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The table `depreciationRuns` goes (the owner's order of 2026-11-30, F107 of the audit): ERPNext has no such list. Its depreciation
 * job (`depreciation.py:37`, `post_depreciation_entries`) keeps nothing of its own: a schedule row is due while it has no journal
 * entry (`ds.journal_entry.isnull()`, `:98`), the card says how the last run went (`depr_entry_posting_status`, `:225`, `:323`) and the
 * mail on a failure is `notify_depr_entry_posting_error` (`:328`). erp2 does the same: the row's link to its entry, made with one atomic
 * update in the approval of the entry, stops a second entry for the same row. Test data, so the rows go with the table. Self-contained;
 * `down` makes the empty table again as `202611301100_accounting_asset_schedule` declared it.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611302950_depreciation_runs_removed',
  async up({ builder }) {
    await builder.dropCollection('depreciationRuns');
  },
  async down({ builder }) {
    await builder.createCollection('depreciationRuns', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('lockKey', { length: 100 }).notNull();
      c.string('asset', { length: 64 }).notNull();
      c.string('scheduleId', { length: 64 }).notNull();
      c.string('rowId', { length: 64 }).notNull();
      c.date('scheduleDate').notNull();
      c.string('source', { length: 8 }).notNull();
      c.string('status', { length: 16 }).notNull().defaultTo('pending');
      c.datetimeTz('claimedUntil').nullable();
      c.integer('attempts').notNull().defaultTo(0);
      c.string('journalEntry', { length: 64 }).nullable();
      c.text('error').nullable();
      c.datetime('createdAt').notNull();
      c.datetime('finishedAt').nullable();
      c.primary('id', { name: 'pk_depreciation_runs' });
      c.unique(['lockKey'], { name: 'uq_depreciation_runs_lock' });
      c.index(['asset'], { name: 'ix_depreciation_runs_asset' });
      c.index(['status', 'claimedUntil'], { name: 'ix_depreciation_runs_status' });
      c.index(['scheduleDate'], { name: 'ix_depreciation_runs_date' });
    });
  },
});

export default migration;
