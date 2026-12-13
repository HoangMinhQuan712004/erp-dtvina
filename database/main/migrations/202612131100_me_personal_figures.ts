import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Personal settings (/me), the server figures of ca-nhan-v4 (ghi-chu.md, mục 5).
 *
 * - `notificationPushOpens` (M1): how many times a person opened a push notice of one kind on one day. The browser
 *   reports it once when the person taps the notice; nothing else counts opens of a push. What was sent, and the opens
 *   of the Inbox, are read from the notification plugin's own tables, so there is no counter for them.
 * - `userKnownDevices` (M15): one row per person and "browser and system + /24 block of the address", the first time
 *   such a pair signs in. `answer` is the person's reply to "Đây là bạn?": `baseline` (seen the first time the list was
 *   built, so nobody is asked about every old sign-in), `mine`, or `notMine`; null while unanswered.
 *
 * Written out here, never imported, since the tables may change after this migration.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612131100_me_personal_figures',
  async up({ builder }) {
    await builder.createCollection('notificationPushOpens', (c) => {
      c.string('userId', { length: 64 }).notNull();
      c.string('kind', { length: 200 }).notNull();
      // UTC day, `YYYY-MM-DD`.
      c.string('day', { length: 10 }).notNull();
      c.integer('opened').notNull().defaultTo(0);
      c.primary(['userId', 'kind', 'day'], {
        name: 'pk_notification_push_opens',
      });
      c.index(['day'], { name: 'ix_notification_push_opens_day' });
    });
    await builder.createCollection('userKnownDevices', (c) => {
      c.string('userId', { length: 64 }).notNull();
      // `<browser>|<os>|<a.b.c.0/24>`, lower case; never the whole address.
      c.string('deviceKey', { length: 200 }).notNull();
      c.string('browser', { length: 64 }).nullable();
      c.string('os', { length: 64 }).nullable();
      c.string('place', { length: 64 }).nullable();
      c.datetimeTz('firstSeenAt').notNull();
      c.string('answer', { length: 16 }).nullable();
      c.datetimeTz('answeredAt').nullable();
      c.primary(['userId', 'deviceKey'], { name: 'pk_user_known_devices' });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('userKnownDevices');
    await builder.dropCollection('notificationPushOpens');
  },
});

export default migration;
