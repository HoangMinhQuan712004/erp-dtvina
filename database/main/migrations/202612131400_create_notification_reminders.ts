import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * `notificationReminders`: when a reminder to the whole company last went out, one row per kind of reminder
 * (`erp2.push.reminder`: "turn on push notices on this device", System settings › Thông báo › Kênh gửi).
 *
 * The row is the limit itself: a reminder is let through only by a conditional update of `lastSentAt`
 * (older than a day) or by the first insert of the kind, so two processes, or two clicks, never both send.
 * `lastSentById` and `lastCount` say who sent it and to how many people, for the page.
 *
 * Written out here, never imported, since the table may change after this migration.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612131400_create_notification_reminders',
  async up({ builder }) {
    await builder.createCollection('notificationReminders', (c) => {
      c.string('kind', { length: 128 }).notNull();
      c.datetimeTz('lastSentAt').notNull();
      c.string('lastSentById', { length: 64 }).nullable();
      c.integer('lastCount').notNull();
      c.primary(['kind'], { name: 'pk_notification_reminders' });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('notificationReminders');
  },
});
export default migration;
