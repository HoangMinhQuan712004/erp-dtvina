import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The first setup on the home page is open, put off ("Làm sau") or finished, and remembers the steps that were skipped
 * ("Bỏ qua"), one answer for the whole application: `systemSettings.setupState` and `setupSkippedSteps` (step keys joined
 * by commas) take the place of `setupGuideHidden`. An application with entries in its books was in use already and starts
 * finished; one without starts open, even where the old block had been hidden. `down` brings `setupGuideHidden` back,
 * hidden wherever the setup was no longer open.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612111100_setup_guide_state',
  async up({ builder, query }) {
    await builder.alterCollection('systemSettings', (c) => {
      c.string('setupState', { length: 16 }).notNull().defaultTo('open');
      c.string('setupSkippedSteps', { length: 255 }).notNull().defaultTo('');
    });
    const used = await query
      .selectFrom('glEntries')
      .select(['id'])
      .limit(1)
      .executeTakeFirst();
    if (used)
      await query
        .updateTable('systemSettings')
        .set({ setupState: 'finished' })
        .where('id', '=', 'main')
        .execute();
    await builder.alterCollection('systemSettings', (c) => {
      c.dropFields('setupGuideHidden');
    });
  },
  async down({ builder, query }) {
    await builder.alterCollection('systemSettings', (c) => {
      c.boolean('setupGuideHidden').notNull().defaultTo(false);
    });
    await query
      .updateTable('systemSettings')
      .set({ setupGuideHidden: true })
      .where('setupState', '!=', 'open')
      .execute();
    await builder.alterCollection('systemSettings', (c) => {
      c.dropFields('setupState', 'setupSkippedSteps');
    });
  },
});

export default migration;
