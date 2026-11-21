import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * System settings › Thông báo (docs/design/notification-settings.md, "Cách làm ở server").
 *
 * `notificationChannelSettings`: the switches people changed; a switch without a row is on.
 * - `scope` is `channel` for the application switch of a channel (`scenarioId` empty) or `scenario` for one kind.
 * - `channel` is `inbox`, `push` or `email`.
 * - The primary key `(scope, scenarioId, channel)` keeps one row per switch.
 *
 * `notificationContentOverrides`: the rewritten words of a kind, one row per kind and message language; no row means
 * the words of the server locale files. `title` is at most 120 characters, `body` 1,000 (checked before saving).
 *
 * Written out here, never imported, since the tables may change after this migration.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611221300_create_notification_settings',
  async up({ builder }) {
    await builder.createCollection('notificationChannelSettings', (c) => {
      c.string('scope', { length: 16 }).notNull();
      c.string('scenarioId', { length: 128 }).notNull();
      c.string('channel', { length: 16 }).notNull();
      c.boolean('enabled').notNull();
      c.string('updatedById', { length: 64 }).nullable();
      c.datetimeTz('updatedAt').notNull();
      c.primary(['scope', 'scenarioId', 'channel'], {
        name: 'pk_notification_channel_settings',
      });
    });
    await builder.createCollection('notificationContentOverrides', (c) => {
      c.string('scenarioId', { length: 128 }).notNull();
      c.string('locale', { length: 16 }).notNull();
      c.string('title', { length: 200 }).notNull();
      c.text('body').notNull();
      c.string('updatedById', { length: 64 }).nullable();
      c.datetimeTz('updatedAt').notNull();
      c.primary(['scenarioId', 'locale'], {
        name: 'pk_notification_content_overrides',
      });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('notificationContentOverrides');
    await builder.dropCollection('notificationChannelSettings');
  },
});
export default migration;
