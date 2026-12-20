/**
 * Tài sản without Kế toán (docs/design/tai-san-khong-ke-toan.md): four columns the owner asked for (serial number, maker, the
 * picture of the card, and who repaired it) and the permission item `assets.reports`, given to whoever holds `accounting.reports`
 * so that the two equipment reports open with Kế toán off. Nothing is taken away.
 */
import { defineMigration } from '@nocobase/db';
import type { Knex } from 'knex';

/** The new item, and the accounting one whose holders are given it. */
const SPLIT = [{ id: 'assets.reports', from: 'accounting.reports' }] as const;

interface Grant {
  readonly resource: { readonly type: string; readonly id: string };
  readonly actions: readonly { readonly action: string }[];
}

export default defineMigration({
  name: '202612220150_assets_own_fields',

  async up({ query, connection, builder }) {
    await builder.alterCollection('assets', (c) => {
      c.string('serialNumber', { length: 64 }).nullable();
      c.string('manufacturer', { length: 140 }).nullable();
      c.text('image').nullable();
    });
    await builder.alterCollection('assetRepairs', (c) => {
      c.string('repairedBy', { length: 64 }).nullable();
    });
    const knex = await connection.client<Knex>();
    if (!(await knex.schema.hasTable('authorization_permission_sets'))) return;
    const rows = await query
      .selectFrom('authorizationPermissionSets')
      .select(['id', 'grants'])
      .execute<{ id: string; grants: unknown }>();
    for (const row of rows) {
      // The grants come back as the list, or as JSON text of it (the column is JSON text on SQLite).
      let value: unknown = row.grants;
      let wrapped = false;
      while (typeof value === 'string') {
        value = JSON.parse(value);
        wrapped = true;
      }
      if (!Array.isArray(value)) continue;
      const grants = value as Grant[];
      const held = (id: string) =>
        grants.filter(
          (grant) =>
            grant.resource.type === 'settings' && grant.resource.id === id,
        );
      const added = SPLIT.flatMap(({ id, from }) => {
        if (held(id).length) return [];
        const actions = [
          ...new Set(
            held(from).flatMap((grant) =>
              grant.actions.map((one) => one.action),
            ),
          ),
        ];
        return actions.length
          ? [
              {
                resource: { type: 'settings', id },
                actions: actions.map((action) => ({ action })),
              },
            ]
          : [];
      });
      if (!added.length) continue;
      const next = [...grants, ...added];
      await query
        .updateTable('authorizationPermissionSets')
        .set({ grants: wrapped ? JSON.stringify(next) : next })
        .where('id', '=', row.id)
        .execute();
    }
  },

  // The permission item given to its holders is kept (nothing was taken from anyone); only the columns go.
  async down({ builder }) {
    await builder.alterCollection('assetRepairs', (c) => {
      c.dropFields('repairedBy');
    });
    await builder.alterCollection('assets', (c) => {
      c.dropFields('serialNumber', 'manufacturer', 'image');
    });
  },
});
