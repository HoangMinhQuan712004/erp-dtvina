import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * System settings › Tình trạng hệ thống (docs/design/cai-dat-gon.md, mục 5).
 *
 * `systemStatusChecks`: what the ten minute job last found, one row per check.
 * - `level` is `ok`, `warn` or `down`; `detail` is the JSON `{ code, params }` the sentence is made of.
 * - `downStreak` counts the runs in a row that found it down; `alertedAt` is set while an alert is out and cleared when the
 *   recovery notice is written, so each outage is told once.
 * - `version` makes two processes that run the job at once update a row one after the other: only one of them wins.
 *
 * `systemBackupRuns`: the last run of `scripts/deploy/backup.sh`, which writes it with psql (one row, `id` = `latest`). The
 * script names the physical table and columns (`system_backup_runs`, `finished_at`, `size_bytes`): change both together.
 *
 * Written out here, never imported, since the tables may change after this migration.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612121000_system_status',
  async up({ builder }) {
    await builder.createCollection('systemStatusChecks', (c) => {
      c.string('checkKey', { length: 32 }).notNull();
      c.string('level', { length: 8 }).notNull();
      c.text('detail').notNull();
      c.integer('downStreak').notNull();
      c.datetimeTz('checkedAt').notNull();
      c.datetimeTz('levelChangedAt').notNull();
      c.datetimeTz('alertedAt').nullable();
      c.integer('version').notNull();
      c.primary(['checkKey'], { name: 'pk_system_status_checks' });
    });
    await builder.createCollection('systemBackupRuns', (c) => {
      c.string('id', { length: 16 }).notNull();
      c.datetimeTz('finishedAt').notNull();
      c.boolean('ok').notNull();
      c.bigInt('sizeBytes').nullable();
      c.boolean('offsite').notNull();
      c.primary(['id'], { name: 'pk_system_backup_runs' });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('systemBackupRuns');
    await builder.dropCollection('systemStatusChecks');
  },
});

export default migration;
