import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * System settings › Tình trạng hệ thống, bản 2 (docs/design/tinh-trang-2.md, mục 3).
 *
 * `systemStatusSamples`: one number per row of the chart and per moment. `series` names the row (`cpu`, `ram`, `errors`…),
 * `sampledAt` is the moment (the end of a five minute slot, or the start of an hour once it is merged) and `value` the
 * number, in the unit of its series. The five minute job writes one row per series; rows older than 7 days are merged
 * into one per hour and rows older than 90 days are deleted. The primary key is the order every read uses (one series,
 * a stretch of time) and also makes a second process writing the same slot a no-op.
 *
 * Written out here, never imported, since the table may change after this migration.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612121300_system_status_samples',
  async up({ builder }) {
    await builder.createCollection('systemStatusSamples', (c) => {
      c.string('series', { length: 24 }).notNull();
      c.datetimeTz('sampledAt').notNull();
      c.decimal('value', { precision: 20, scale: 3 }).notNull();
      c.primary(['series', 'sampledAt'], {
        name: 'pk_system_status_samples',
      });
      // Retention and the merge read by time alone, across every series.
      c.index(['sampledAt'], { name: 'ix_system_status_samples_at' });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('systemStatusSamples');
  },
});

export default migration;
