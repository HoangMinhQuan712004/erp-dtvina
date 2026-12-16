import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Thiết lập kho and the number settings are opened by items of their own (`stock.settings`, `erp.systemSettings`) instead of
 * `accounting.settings`. A permission set that holds the latter gets the two with the same actions, so nobody loses a page.
 * Self-contained. `down` restores nothing: the two items existed before and what a set held of them is not known.
 */
type Grant = {
  resource?: { type?: string; id?: string };
  actions?: { action?: string }[];
};
const FROM = 'accounting.settings';
const TO = ['stock.settings', 'erp.systemSettings'] as const;
const ACTIONS = ['read', 'update'];

const migration: MigrationDefinition = defineMigration({
  name: '202612162400_own_settings_grants',
  async up({ query, connection }) {
    const knex = await connection.client<Knex>();
    if (!(await knex.schema.hasTable('authorization_permission_sets'))) return;
    const sets = await query
      .selectFrom('authorizationPermissionSets')
      .select(['id', 'grants'])
      .execute<{ id: string; grants: unknown }>();
    for (const set of sets) {
      // The grants come back as the list, or as JSON text of it (the column is JSON text on SQLite).
      let value: unknown = set.grants;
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
            grant.resource?.type === 'settings' && grant.resource.id === id,
        );
      const actions = [
        ...new Set(
          held(FROM).flatMap((grant) =>
            (grant.actions ?? []).map((item) => item.action ?? ''),
          ),
        ),
      ].filter((action) => ACTIONS.includes(action));
      if (!actions.length) continue;
      const added = TO.flatMap((id): Grant[] => {
        const has = new Set(
          held(id).flatMap((grant) =>
            (grant.actions ?? []).map((item) => item.action),
          ),
        );
        const missing = actions.filter((action) => !has.has(action));
        return missing.length
          ? [
              {
                resource: { type: 'settings', id },
                actions: missing.map((action) => ({ action })),
              },
            ]
          : [];
      });
      if (!added.length) continue;
      // One grant per item: what a set already holds of it is joined.
      const next = [...grants];
      for (const grant of added) {
        const at = next.findIndex(
          (one) =>
            one.resource?.type === 'settings' &&
            one.resource.id === grant.resource?.id,
        );
        if (at < 0) next.push(grant);
        else
          next[at] = {
            ...next[at],
            actions: [...(next[at].actions ?? []), ...(grant.actions ?? [])],
          };
      }
      await query
        .updateTable('authorizationPermissionSets')
        .set({ grants: wrapped ? JSON.stringify(next) : next })
        .where('id', '=', set.id)
        .execute();
    }
  },
  async down() {
    // Nothing to restore: see the note above.
  },
});

export default migration;
