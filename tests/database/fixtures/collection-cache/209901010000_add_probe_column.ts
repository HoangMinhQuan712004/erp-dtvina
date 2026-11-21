import { defineMigration, type MigrationDefinition } from '@nocobase/db';

// Test fixture (tests/database/collection-cache-patch.test.ts): a column added through the Collection Builder.
const migration: MigrationDefinition = defineMigration({
  name: '209901010000_add_probe_column',
  async up({ builder }) {
    await builder.alterCollection('cacheProbe', (c) => {
      c.string('migrated', { length: 50 }).nullable();
    });
  },
  async down({ builder }) {
    await builder.alterCollection('cacheProbe', (c) => {
      c.dropFields('migrated');
    });
  },
});

export default migration;
