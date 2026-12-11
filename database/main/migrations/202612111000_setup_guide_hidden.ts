import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The "Bắt đầu sử dụng" block of the home page can be hidden for good: `systemSettings.setupGuideHidden`, one flag for the whole
 * application, so it goes on every machine. An application that already has entries in the books was in use before the block
 * existed and starts with it hidden. `down` drops the column.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612111000_setup_guide_hidden',
  async up({ builder, query }) {
    await builder.alterCollection('systemSettings', (c) => {
      c.boolean('setupGuideHidden').notNull().defaultTo(false);
    });
    const used = await query
      .selectFrom('glEntries')
      .select(['id'])
      .limit(1)
      .executeTakeFirst();
    if (used)
      await query
        .updateTable('systemSettings')
        .set({ setupGuideHidden: true })
        .where('id', '=', 'main')
        .execute();
  },
  async down({ builder }) {
    await builder.alterCollection('systemSettings', (c) => {
      c.dropFields('setupGuideHidden');
    });
  },
});

export default migration;
