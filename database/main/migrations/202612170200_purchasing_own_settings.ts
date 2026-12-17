/**
 * Mua hàng got its own permission items so that it works with Kế toán off (docs/design/mua-hang-fields/dot-0-nen.md 2.4):
 * who holds the matching accounting item is given the purchasing one, with the same actions. Nothing is taken away, so
 * `down` does nothing.
 */
import { defineMigration } from '@nocobase/db';
import type { Knex } from 'knex';

/** The new item, and the accounting one whose holders are given it. */
const SPLIT = [
  { id: 'purchasing.reports', from: 'accounting.reports' },
  { id: 'purchasing.reconciliation', from: 'accounting.reconciliation' },
  { id: 'purchasing.settings', from: 'accounting.settings' },
] as const;

interface Grant {
  readonly resource: { readonly type: string; readonly id: string };
  readonly actions: readonly { readonly action: string }[];
}

export default defineMigration({
  name: '202612170200_purchasing_own_settings',

  async up({ query, connection }) {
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

  async down(): Promise<void> {},
});
