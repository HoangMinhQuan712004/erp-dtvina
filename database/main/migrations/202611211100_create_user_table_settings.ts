import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Each person's column settings of each table: order, widths, hidden and pinned columns (docs/design/table.md, "Lưu
 * theo người dùng"). One row per person and table; the settings follow the account across devices.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611211100_create_user_table_settings',
  async up({ builder }) {
    await builder.createCollection('userTableSettings', (collection) => {
      collection.string('userId', { length: 64 }).notNull();
      collection.string('tableId', { length: 100 }).notNull();
      collection.json('config').notNull();
      collection.datetime('updatedAt').notNull();
      collection.primary(['userId', 'tableId'], {
        name: 'pk_user_table_settings',
      });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('userTableSettings');
  },
});
export default migration;
