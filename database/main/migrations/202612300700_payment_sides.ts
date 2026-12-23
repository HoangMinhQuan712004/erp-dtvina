import {
  defineMigration,
  type MigrationDefinition,
  type QueryAdapter,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * A payment's rights split by side: `collect` (money from customers) and `pay` (money to suppliers). A role that had any
 * right on payments worked on both sides, so it gets both, for every record (its other actions keep their own scope).
 */

interface Action {
  readonly action: string;
  readonly policy?: unknown;
}

interface Grant {
  readonly resource: { readonly type: string; readonly id: string };
  readonly actions: readonly Action[];
}

const PAYMENT = 'doc.paymentEntry';
const SIDES = ['collect', 'pay'];

const isPayment = (grant: Grant): boolean =>
  grant.resource?.type === 'composite' && grant.resource.id === PAYMENT;

function add(grants: readonly Grant[]): Grant[] {
  return grants.map((grant) => {
    if (!isPayment(grant) || !grant.actions.length) return grant;
    const held = new Set(grant.actions.map((item) => item.action));
    return {
      ...grant,
      actions: [
        ...grant.actions,
        ...SIDES.filter((action) => !held.has(action)).map((action) => ({
          action,
          policy: { type: 'composite', scopes: { records: 'erp.all' } },
        })),
      ],
    };
  });
}

function remove(grants: readonly Grant[]): Grant[] {
  return grants.map((grant) =>
    isPayment(grant)
      ? {
          ...grant,
          actions: grant.actions.filter((item) => !SIDES.includes(item.action)),
        }
      : grant,
  );
}

/** A JSON column comes back as the value, or as JSON text of it (SQLite). */
function parsed(value: unknown): { value: unknown; wrapped: boolean } {
  let current = value;
  let wrapped = false;
  while (typeof current === 'string') {
    current = JSON.parse(current);
    wrapped = true;
  }
  return { value: current, wrapped };
}

async function rewrite(
  query: QueryAdapter,
  change: (grants: readonly Grant[]) => Grant[],
): Promise<void> {
  const rows = await query
    .selectFrom('authorizationPermissionSets')
    .select(['id', 'grants'])
    .execute<{ id: string; grants: unknown }>();
  for (const row of rows) {
    const { value, wrapped } = parsed(row.grants);
    if (!Array.isArray(value)) continue;
    const next = change(value as Grant[]);
    if (JSON.stringify(next) === JSON.stringify(value)) continue;
    await query
      .updateTable('authorizationPermissionSets')
      .set({ grants: wrapped ? JSON.stringify(next) : next })
      .where('id', '=', row.id)
      .execute();
  }
}

const migration: MigrationDefinition = defineMigration({
  name: '202612300700_payment_sides',
  async up({ connection, query }) {
    const knex = await connection.client<Knex>();
    if (await knex.schema.hasTable('authorization_permission_sets'))
      await rewrite(query, add);
  },
  async down({ connection, query }) {
    const knex = await connection.client<Knex>();
    if (await knex.schema.hasTable('authorization_permission_sets'))
      await rewrite(query, remove);
  },
});

export default migration;
