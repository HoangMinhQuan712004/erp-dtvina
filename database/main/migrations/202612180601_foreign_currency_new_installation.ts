import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * A new installation keeps foreign currencies on: `202612180600` finds the company row another migration has just made and
 * switches them off. Accounts are seeded after every migration has run, so an installation with none is a new one.
 */
const KEY = 'foreignCurrency';

const migration: MigrationDefinition = defineMigration({
  name: '202612180601_foreign_currency_new_installation',
  async up({ connection, query }) {
    // An application without the Authentication plugin (a migration test) has no `user` table, and so no installation to keep.
    const knex = await connection.client<Knex>();
    const used = (await knex.schema.hasTable('user'))
      ? await query.selectFrom('user').select(['id']).limit(1).execute()
      : [];
    if (used.length) return;
    const rows = await query
      .selectFrom('featureToggles')
      .select(['disabled', 'version'])
      .where('id', '=', 'main')
      .execute<{ disabled: string; version: number | string }>();
    const row = rows[0];
    if (!row) return;
    const disabled = JSON.parse(row.disabled) as string[];
    if (!disabled.includes(KEY)) return;
    const left = disabled.filter((key) => key !== KEY);
    // Nothing else was ever switched off: the row the migration before made goes with it.
    if (!left.length && Number(row.version) === 1) {
      await query.deleteFrom('featureToggles').where('id', '=', 'main').execute();
      return;
    }
    await query
      .updateTable('featureToggles')
      .set({
        disabled: JSON.stringify(left),
        version: Number(row.version) + 1,
        updatedAt: new Date(),
      })
      .where('id', '=', 'main')
      .execute();
  },
  // Switching off again is `202612180600`'s own work, and its `down` takes the key out: there is nothing to put back.
  async down() {
    await Promise.resolve();
  },
});

export default migration;
