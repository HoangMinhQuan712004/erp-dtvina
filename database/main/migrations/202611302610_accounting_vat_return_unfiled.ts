import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * The VAT return 01/GTGT is no longer filed (the owner's order of 2026-11-30: accounting follows ERPNext, which keeps no filed
 * report, and approved "cứ xoá đi, data test không ấy mà"). Two pieces of data go with the removed code:
 *
 * - the rows of `accountingReportRuns` with `report = 'vatReturn'` (the returns that were finalized, locked and hashed); the table
 *   itself stays, it is the Prepared Report list of the statements;
 * - the right `finalizeTaxReturn` of the settings item `accounting.reports`, taken out of every permission set that holds it. The
 *   grants are JSON text; a set that holds nothing else of the item keeps the item with its other actions, and a set that held only
 *   this action loses the item.
 *
 * Self-contained: the names are written out. `down` restores nothing: the deleted returns and the removed grants were test data and
 * the code that read them is gone, so there is nothing a `down` could put back that anything reads.
 */
type Grant = {
  resource?: { type?: string; id?: string };
  actions?: { action?: string }[];
};

const ITEM = 'accounting.reports';
const ACTION = 'finalizeTaxReturn';

const strip = (grants: Grant[]): { grants: Grant[]; changed: boolean } => {
  let changed = false;
  const out: Grant[] = [];
  for (const grant of grants) {
    if (grant.resource?.id !== ITEM || !grant.actions) {
      out.push(grant);
      continue;
    }
    const actions = grant.actions.filter((item) => item.action !== ACTION);
    if (actions.length === grant.actions.length) {
      out.push(grant);
      continue;
    }
    changed = true;
    if (actions.length > 0) out.push({ ...grant, actions });
  }
  return { grants: out, changed };
};

const migration: MigrationDefinition = defineMigration({
  name: '202611302610_accounting_vat_return_unfiled',
  async up({ query, connection }) {
    await query
      .deleteFrom('accountingReportRuns')
      .where('report', '=', 'vatReturn')
      .execute();
    // An application without the Authorization plugin has no permission sets to clean (same guard as create_cache_stamps).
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
      const { grants, changed } = strip(value as Grant[]);
      if (!changed) continue;
      await query
        .updateTable('authorizationPermissionSets')
        .set({ grants: wrapped ? JSON.stringify(grants) : grants })
        .where('id', '=', set.id)
        .execute();
    }
  },
  async down() {
    // Nothing to restore: see the note above.
  },
});

export default migration;
