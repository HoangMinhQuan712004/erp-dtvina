import {
  defineMigration,
  type MigrationDefinition,
  type QueryAdapter,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * The information group `price` splits in two: `price` stays the selling price (quotations, sales orders, delivery notes,
 * sales invoices, an item's standard price), `cost` is the buying price and the cost. This rewrites the roles' grants so
 * that everybody sees what they saw before:
 * - a type whose only money is a buying price or a cost: `group.price.*` becomes `group.cost.*`;
 * - delivery note and item, which held both: `group.cost.*` is added beside `group.price.*`;
 * - the invoices had no group: a role that could view them gets the group (`edit` when it could create or update);
 * - stock entry and stock reconciliation had no group: their `cost` goes only to a role that saw a buying price or a cost
 *   somewhere (`group.price` on a buying, manufacturing or item type before this migration).
 */

const RENAMED = [
  'doc.purchaseOrder',
  'doc.purchaseReceipt',
  'doc.landedCostVoucher',
  'doc.supplierQuotation',
  'doc.bom',
  'doc.workOrder',
  'doc.jobCard',
  'doc.manufactureTransfer',
  'doc.manufactureConsumption',
  'doc.manufactureEntry',
  'doc.productionCosting',
  'doc.workstation',
];
const BOTH = ['doc.deliveryNote', 'doc.item'];
const SALES_INVOICE = 'doc.salesInvoice';
const PURCHASE_INVOICE = 'doc.purchaseInvoice';
const STOCK = ['doc.stockEntry', 'doc.stockReconciliation'];
/** Where seeing the group meant seeing a buying price or a cost. */
const BUYING = new Set([...RENAMED, 'doc.item']);

interface Action {
  readonly action: string;
  readonly policy?: unknown;
}

interface Grant {
  readonly resource: { readonly type: string; readonly id: string };
  readonly actions: readonly Action[];
}

const groupAction = (key: string, level: 'view' | 'edit'): Action => ({
  action: `group.${key}.${level}`,
  policy: { type: 'composite', scopes: { records: 'erp.all' } },
});

const unique = (actions: readonly Action[]): Action[] => [
  ...new Map(actions.map((item) => [item.action, item])).values(),
];

const has = (grant: Grant, ...names: readonly string[]): boolean =>
  grant.actions.some((item) => names.includes(item.action));

const composite = (grant: Grant): string =>
  grant.resource?.type === 'composite' ? grant.resource.id : '';

function split(grants: readonly Grant[]): Grant[] {
  const bought = grants.some(
    (grant) =>
      BUYING.has(composite(grant)) &&
      grant.actions.some((item) => item.action.startsWith('group.price.')),
  );
  const added = (grant: Grant, keys: readonly string[]): Grant => {
    if (!has(grant, 'view')) return grant;
    const level = has(grant, 'create', 'update') ? 'edit' : 'view';
    return {
      ...grant,
      actions: unique([
        ...grant.actions,
        ...keys.map((key) => groupAction(key, level)),
      ]),
    };
  };
  return grants.map((grant) => {
    const id = composite(grant);
    if (RENAMED.includes(id))
      return {
        ...grant,
        actions: unique(
          grant.actions.map((item) => ({
            ...item,
            action: item.action.replace(/^group\.price\./, 'group.cost.'),
          })),
        ),
      };
    if (BOTH.includes(id))
      return {
        ...grant,
        actions: unique([
          ...grant.actions,
          ...grant.actions
            .filter((item) => item.action.startsWith('group.price.'))
            .map((item) => ({
              ...item,
              action: item.action.replace(/^group\.price\./, 'group.cost.'),
            })),
        ]),
      };
    if (id === SALES_INVOICE) return added(grant, ['price', 'cost']);
    if (id === PURCHASE_INVOICE) return added(grant, ['cost']);
    if (STOCK.includes(id) && bought) return added(grant, ['cost']);
    return grant;
  });
}

function merge(grants: readonly Grant[]): Grant[] {
  const without = (grant: Grant, pattern: RegExp): Grant => ({
    ...grant,
    actions: grant.actions.filter((item) => !pattern.test(item.action)),
  });
  return grants.map((grant) => {
    const id = composite(grant);
    if (RENAMED.includes(id))
      return {
        ...grant,
        actions: unique(
          grant.actions.map((item) => ({
            ...item,
            action: item.action.replace(/^group\.cost\./, 'group.price.'),
          })),
        ),
      };
    if (BOTH.includes(id) || id === PURCHASE_INVOICE || STOCK.includes(id))
      return without(grant, /^group\.cost\./);
    if (id === SALES_INVOICE) return without(grant, /^group\.(price|cost)\./);
    return grant;
  });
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
  name: '202612300600_split_price_groups',
  async up({ connection, query }) {
    const knex = await connection.client<Knex>();
    if (await knex.schema.hasTable('authorization_permission_sets'))
      await rewrite(query, split);
  },
  async down({ connection, query }) {
    const knex = await connection.client<Knex>();
    if (await knex.schema.hasTable('authorization_permission_sets'))
      await rewrite(query, merge);
  },
});

export default migration;
