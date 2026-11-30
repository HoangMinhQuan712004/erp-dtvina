import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * "Lấy tỷ giá ngay" is gone (the owner's order of 2026-11-30, F30 of the audit): ERPNext has no such button and no job that fetches
 * the rates ahead of time; it asks the source when a voucher needs a rate (`setup/utils.py` `get_exchange_rate`, lines 100-190), which
 * `getExchangeRate` already does. The table that kept the runs of that fetch and the list of them on the settings page go with it.
 * Test data, so the rows are dropped with the table. Self-contained; `down` makes the empty table again, as the foreign currency
 * migration declared it.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611302930_fx_fetch_runs_removed',
  async up({ builder }) {
    await builder.dropCollection('fxFetchRuns');
  },
  async down({ builder }) {
    await builder.createCollection('fxFetchRuns', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.date('runDate').notNull();
      c.string('fromCurrency', { length: 8 }).notNull();
      c.string('toCurrency', { length: 8 }).notNull();
      c.string('status', { length: 16 }).notNull().defaultTo('pending');
      c.datetime('claimedUntil').nullable();
      c.string('claimedBy', { length: 64 }).nullable();
      c.text('reason').nullable();
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_fx_fetch_runs' });
      c.unique(['runDate', 'fromCurrency', 'toCurrency'], {
        name: 'uq_fx_fetch_runs_day_pair',
      });
      c.index(['status'], { name: 'ix_fx_fetch_runs_status' });
    });
  },
});

export default migration;
