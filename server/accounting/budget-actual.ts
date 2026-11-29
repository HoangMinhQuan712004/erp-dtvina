import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import type { DocumentRegistry } from '../documents/registry.js';
import { readDimensions } from './dimensions.js';
import { GL_TABLE } from './ledger-sql.js';
import { numberOf } from './posting-math.js';
import { flag } from './records.js';
import type { BudgetAgainst } from './budget-types.js';

type Row = Record<string, unknown>;

const snake = (name: string): string =>
  name.replace(/[A-Z]/gu, (letter) => `_${letter.toLowerCase()}`);

/** What a budget is against, as the ledger and the catalogs know it. */
export interface AgainstTarget {
  /** The column of `gl_entries` (and of the budget) that holds the value. */
  readonly column: string;
  /** The catalog the value is a record of. */
  readonly catalog: string;
  /** The dimension is in use (always true for the cost centre and the project). */
  readonly active: boolean;
  /** The ERPNext `budget_against` label: the doctype name. */
  readonly label: string;
}

/**
 * Where each `budgetAgainst` points: the cost centre and the project, and the catalog of each accounting dimension by slot
 * (`get_dimensions`, budget_controller.py:153). One statement for the dimensions.
 */
export async function againstTargets(
  tx: DatabaseConnection,
): Promise<Map<BudgetAgainst, AgainstTarget>> {
  const targets = new Map<BudgetAgainst, AgainstTarget>([
    [
      'costCenter',
      { column: 'cost_center', catalog: 'costCenter', active: true, label: 'Cost Center' },
    ],
    [
      'project',
      { column: 'project', catalog: 'project', active: true, label: 'Project' },
    ],
  ]);
  for (const dimension of await readDimensions(tx))
    targets.set(dimension.fieldname, {
      column: dimension.fieldname,
      catalog: dimension.documentType,
      active: dimension.active,
      label: dimension.label,
    });
  return targets;
}

/** A catalog that is a tree: where its table is and which column says a record is a group. */
export interface TreeInfo {
  readonly table: string;
  readonly group: string;
}

/**
 * The table of a collection. Reading it from the collection metadata costs a statement of about 15 ms (the catalog introspection), and
 * a table never changes its name while the process runs, so it is read once.
 */
const TABLES = new Map<string, string>();
export async function tableOf(
  tx: DatabaseConnection,
  collection: string,
): Promise<string> {
  const known = TABLES.get(collection);
  if (known) return known;
  const physical = await tx.collections.getPhysical(collection);
  const name = physical?.tableName ?? snake(collection);
  TABLES.set(collection, name);
  return name;
}

/** The tree of a catalog, or `undefined` for a flat one (`is_tree` of the budget controller). */
export async function treeOf(
  tx: DatabaseConnection,
  registry: DocumentRegistry,
  catalog: string,
): Promise<TreeInfo | undefined> {
  const type = registry.get(catalog);
  if (!type?.tree) return undefined;
  return {
    table: await tableOf(tx, type.collection),
    group: snake(type.tree.groupField),
  };
}

/** `lft`, `rgt` and the group flag of the records of a tree, by id. */
export async function nodesOf(
  knex: Knex,
  tree: TreeInfo,
  ids: readonly string[],
): Promise<Map<string, { lft: number; rgt: number; isGroup: boolean }>> {
  const nodes = new Map<string, { lft: number; rgt: number; isGroup: boolean }>();
  if (!ids.length) return nodes;
  const rows = (await knex(tree.table)
    .select('id', 'lft', 'rgt', { grp: tree.group })
    .whereIn('id', [...ids])) as Row[];
  for (const row of rows)
    nodes.set(String(row.id), {
      lft: Number(row.lft),
      rgt: Number(row.rgt),
      isGroup: flag(row.grp),
    });
  return nodes;
}

export interface ActualExpenseQuery {
  readonly account: string;
  readonly column: string;
  readonly value: string;
  readonly start: string;
  readonly end: string;
  /** `month_end_date`: only entries up to this day. */
  readonly monthEnd?: string;
  /** The value is a group of a tree: every record under it counts (`is_tree` of `get_actual_expense`). */
  readonly tree?: {
    readonly info: TreeInfo;
    readonly lft: number;
    readonly rgt: number;
  };
}

/**
 * `get_actual_expense` (budget.py:757): debit less credit of the live ledger lines of an account at one value of a dimension between two
 * days, the lines of every record below it when the value is a group of a tree. One statement; it reads the partial indexes
 * `gle_budget_*` (migration 202611300400) because it names `is_cancelled = false`, the account and the column.
 */
export async function actualExpense(
  tx: DatabaseConnection,
  query: ActualExpenseQuery,
): Promise<number> {
  const knex = await tx.client<Knex>();
  const end =
    query.monthEnd && query.monthEnd < query.end ? query.monthEnd : query.end;
  const builder = knex(GL_TABLE)
    .sum({ debit: 'debit', credit: 'credit' })
    .where('account', query.account)
    .where('is_cancelled', false)
    .whereBetween('posting_date', [query.start, end]);
  if (query.tree) {
    const { info, lft, rgt } = query.tree;
    builder.whereIn(
      query.column,
      knex(info.table).select('id').where('lft', '>=', lft).where('rgt', '<=', rgt),
    );
  } else builder.where(query.column, query.value);
  const row = (await builder.first()) as Row | undefined;
  return numberOf(row?.debit) - numberOf(row?.credit);
}

/** `get_accumulated_monthly_budget` (budget.py:807) for several budgets at once: the periods that began on or before the day. */
export async function accumulatedBudgets(
  tx: DatabaseConnection,
  budgetIds: readonly string[],
  day: string,
): Promise<Map<string, number>> {
  const sums = new Map<string, number>();
  if (!budgetIds.length) return sums;
  const knex = await tx.client<Knex>();
  const rows = await knex<Row>('budget_distributions')
    .select('document_id')
    .sum({ total: 'amount' })
    .whereIn('document_id', [...budgetIds])
    .where('start_date', '<=', day)
    .groupBy('document_id');
  for (const row of rows)
    sums.set(String(row.document_id), numberOf(row.total));
  return sums;
}
