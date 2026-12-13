import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * `systemStatusChecks.lastAlertedAt`: when an alert of this check last went to the administrators. `alertedAt` is cleared
 * when the outage ends, so it cannot tell the page when the last alert was; this column is only ever set, never cleared.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612121700_system_status_last_alert',
  async up({ builder }) {
    await builder.alterCollection('systemStatusChecks', (c) => {
      c.datetimeTz('lastAlertedAt').nullable();
    });
  },
  async down({ builder }) {
    await builder.alterCollection('systemStatusChecks', (c) => {
      c.dropFields('lastAlertedAt');
    });
  },
});

export default migration;
