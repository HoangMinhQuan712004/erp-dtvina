import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Personal settings › Thông báo: what each person turned off.
 *
 * `notificationUserChoices` holds one row per person, kind and channel that the person switched OFF; a person with no
 * row receives everything the administrator allows. `scenarioId` is the kind (`erp2.approval.assigned`), `channel` is
 * `inbox`, `push` or `email`. A channel the kind requires never has a row (the service refuses it).
 *
 * Written out here, never imported, since the table may change after this migration.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612121400_notification_user_choices',
  async up({ builder }) {
    await builder.createCollection('notificationUserChoices', (c) => {
      c.string('userId', { length: 64 }).notNull();
      c.string('scenarioId', { length: 128 }).notNull();
      c.string('channel', { length: 16 }).notNull();
      c.datetimeTz('updatedAt').notNull();
      c.primary(['userId', 'scenarioId', 'channel'], {
        name: 'pk_notification_user_choices',
      });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('notificationUserChoices');
  },
});
export default migration;
