import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * "Mặc định tắt" (docs/design/loai-cong-ty-plan.md, đợt 1): `featureToggles.enabled` holds the keys that start off and an
 * administrator switched on; `disabled` keeps its meaning for every other key. Self-contained: it names the one key that
 * changes sides here, `foreignCurrency`, and does not read the manifest.
 *
 * `foreignCurrency` used to start on (`202612180600` and `202612180601` made it off where unused). Now it starts off, so an
 * installation that has users and does not list it in `disabled` is using it and keeps it: it goes into `enabled`. One that
 * lists it in `disabled` is off, which is now the resting state, so it leaves `disabled`. A row left with nothing in either
 * column is deleted. `down` puts the old meaning back: a key off by default is written to `disabled` and the column goes.
 */
const KEY = 'foreignCurrency';

interface Row {
  disabled: string;
  version: number | string;
}

const migration: MigrationDefinition = defineMigration({
  name: '202612220140_feature_toggles_enabled',
  async up({ builder, connection, query }) {
    await builder.alterCollection('featureToggles', (c) => {
      c.text('enabled').notNull().defaultTo('[]');
    });
    const row = (
      await query
        .selectFrom('featureToggles')
        .select(['disabled', 'version'])
        .where('id', '=', 'main')
        .execute<Row>()
    )[0];
    const disabled = row ? (JSON.parse(row.disabled) as string[]) : [];
    // An application without the Authentication plugin has no `user` table, and so no installation to keep.
    const knex = await connection.client<Knex>();
    // Both the check and the read go through `knex`, so they see the same schema (the query builder resolved `user` elsewhere
    // and failed with "no such table" where `hasTable` had said yes).
    const installed =
      (await knex.schema.hasTable('user')) &&
      (await knex('user').select('id').limit(1)).length > 0;
    const wasOff = disabled.includes(KEY);
    const keepOn = installed && !wasOff;
    const left = disabled.filter((key) => key !== KEY);
    if (!row && !keepOn) return;
    if (!left.length && !keepOn) {
      await query.deleteFrom('featureToggles').where('id', '=', 'main').execute();
      return;
    }
    const values = {
      disabled: JSON.stringify(left),
      enabled: JSON.stringify(keepOn ? [KEY] : []),
      updatedAt: new Date(),
    };
    if (row)
      await query
        .updateTable('featureToggles')
        .set({ ...values, version: Number(row.version) + 1 })
        .where('id', '=', 'main')
        .execute();
    else
      await query
        .insertInto('featureToggles')
        .values({ id: 'main', ...values, version: 1 })
        .execute();
  },
  async down({ builder, query }) {
    const row = (
      await query
        .selectFrom('featureToggles')
        .select(['disabled', 'enabled', 'version'])
        .where('id', '=', 'main')
        .execute<Row & { enabled: string }>()
    )[0];
    const disabled = row ? (JSON.parse(row.disabled) as string[]) : [];
    const enabled = row ? (JSON.parse(row.enabled) as string[]) : [];
    if (!enabled.includes(KEY) && !disabled.includes(KEY)) {
      const next = [...disabled, KEY];
      if (row)
        await query
          .updateTable('featureToggles')
          .set({
            disabled: JSON.stringify(next),
            version: Number(row.version) + 1,
            updatedAt: new Date(),
          })
          .where('id', '=', 'main')
          .execute();
      else
        await query
          .insertInto('featureToggles')
          .values({
            id: 'main',
            disabled: JSON.stringify(next),
            version: 1,
            updatedAt: new Date(),
          })
          .execute();
    }
    await builder.alterCollection('featureToggles', (c) => {
      c.dropFields('enabled');
    });
  },
});

export default migration;
