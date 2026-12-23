import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * A terms template no longer gives its files to an invoice (chủ dự án 2026-12-22): records have no files of their own
 * any more, only their comments do, and those are not copied. `down` brings the column back with its default; which
 * templates had it on is not restored.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612300400_drop_terms_copy_files',

  async up({ builder }) {
    await builder.alterCollection('termsAndConditions', (c) => {
      c.dropFields('copyAttachmentsToTransaction');
    });
  },

  async down({ builder }) {
    await builder.alterCollection('termsAndConditions', (c) => {
      c.boolean('copyAttachmentsToTransaction').notNull().defaultTo(false);
    });
  },
});

export default migration;
