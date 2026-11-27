import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import type { DocumentType, DocumentTreeDefinition } from './registry.js';
import { DocumentError } from './values.js';

/**
 * Tree catalogs, the nested set of ERPNext (`frappe/frappe/utils/nestedset.py`, "nestedset.py" below): every record has
 * `lft` and `rgt`, a record's descendants are exactly the rows whose `lft` lies between its own `lft` and `rgt`, and its
 * ancestors the rows whose range contains its own. The functions here are the same operations as ERPNext's, on SQL the
 * three dialects share, and every one runs inside the write transaction of the record (`DocumentService`).
 *
 * Where erp2 differs from ERPNext because the framework needs it:
 *
 * - **Two processes write one tree.** ERPNext locks the parent row (`for_update`, nestedset.py 93 and 126 to 159) and
 *   still shifts every row on its right. Here every write that changes the shape of a tree first locks the tree's root
 *   rows `FOR UPDATE` (PostgreSQL and MySQL; on PostgreSQL an advisory transaction lock when the tree has no root yet),
 *   so two such writes run one after the other whatever the parents involved. SQLite runs one writer at a time.
 * - **Deleting leaves no gap.** ERPNext moves the deleted node to a new root and removes it, leaving a hole in
 *   `lft`/`rgt` (on_trash, nestedset.py 320 to 345); here the rows on its right close up, so `lft`/`rgt` are always
 *   exactly the numbering `rebuild_tree` (nestedset.py 193 to 249) would give a tree of the same shape.
 * - The parent is `NULL`, not `''`, for a root.
 */

/** The columns of a tree table as SQL names them, with the connection that reads and writes them. */
export interface TreeSql {
  readonly knex: Knex;
  readonly dialect: string;
  readonly table: string;
  readonly parent: string;
  readonly group: string;
  readonly definition: DocumentTreeDefinition;
}

/** One record's place in its tree. */
export interface TreeNode {
  readonly id: string;
  readonly lft: number;
  readonly rgt: number;
  readonly parentId: string | null;
  readonly isGroup: boolean;
}

/** A node as the tree API lists it. */
export interface TreeListing {
  readonly id: string;
  readonly code: string | null;
  readonly name: string;
  readonly active: boolean;
  readonly isGroup: boolean;
  readonly parentId: string | null;
  /** Whether a node lies below it: a group with no child needs no expansion. */
  readonly hasChildren: boolean;
  /** The type's number (an account number), when the tree declares one. */
  readonly number: string | null;
  /** The type's `listFields` as text; a field with no value is absent. */
  readonly values: Record<string, string>;
}

const snake = (name: string): string =>
  name.replace(/[A-Z]/gu, (letter) => `_${letter.toLowerCase()}`);

/** Roots, children and branches are never read past this many nodes at once. */
export const TREE_LIST_CAP = 500;
/** A branch filter ("thuộc nhánh") expands to at most this many records. */
export const TREE_BRANCH_CAP = 2000;

export function treeOf(type: DocumentType): DocumentTreeDefinition {
  if (!type.tree)
    throw new DocumentError(
      'FIELD_NOT_ALLOWED',
      `${type.key} is not a tree catalog.`,
    );
  return type.tree;
}

/** The SQL names of a tree type's table; `connection` is a transaction for a write. */
export async function treeSql(
  connection: DatabaseConnection,
  type: DocumentType,
): Promise<TreeSql> {
  const definition = treeOf(type);
  const physical = await connection.collections.getPhysical(type.collection);
  if (!physical)
    throw new Error(`The table of ${type.collection} is unavailable.`);
  return {
    knex: await connection.client<Knex>(),
    dialect: connection.dialect,
    table: physical.tableName,
    parent: snake(definition.parentField),
    group: snake(definition.groupField),
    definition,
  };
}

const flag = (value: unknown): boolean =>
  value === true || value === 1 || value === '1' || value === 't';

const nodeOf = (sql: TreeSql, row: Record<string, unknown>): TreeNode => ({
  id: String(row.id),
  lft: Number(row.lft),
  rgt: Number(row.rgt),
  parentId: row[sql.parent] ? String(row[sql.parent]) : null,
  isGroup: flag(row[sql.group]),
});

/**
 * Serializes every write that changes a tree's shape (see the module comment). Take it before any other row of the write
 * is locked, so two writers always meet on the same row first.
 */
export async function lockTree(sql: TreeSql): Promise<void> {
  if (sql.dialect === 'sqlite') return;
  const roots = await sql
    .knex(sql.table)
    .select('id')
    .whereNull(sql.parent)
    .orderBy('id')
    .forUpdate();
  if (!roots.length && sql.dialect === 'postgres')
    await sql.knex.raw('SELECT pg_advisory_xact_lock(hashtext(?))', [
      sql.table,
    ]);
}

export async function readNode(
  sql: TreeSql,
  id: string,
): Promise<TreeNode | undefined> {
  const row = (await sql
    .knex(sql.table)
    .select('id', 'lft', 'rgt', sql.parent, sql.group)
    .where('id', id)
    .first()) as Record<string, unknown> | undefined;
  return row ? nodeOf(sql, row) : undefined;
}

/** `get_root_of` (nestedset.py 420 to 431): the node that has no parent, the first one if a tree somehow has more. */
export async function rootId(sql: TreeSql): Promise<string | undefined> {
  const row = (await sql
    .knex(sql.table)
    .select('id')
    .whereNull(sql.parent)
    .orderBy('lft')
    .orderBy('id')
    .first()) as { id: string } | undefined;
  return row?.id;
}

/** `validate_if_child_exists` (nestedset.py 347 to 352) and `validate_ledger` (399 to 404): does anything name `id` as its parent. */
export async function hasChildren(sql: TreeSql, id: string): Promise<boolean> {
  const row = (await sql
    .knex(sql.table)
    .select('id')
    .where(sql.parent, id)
    .first()) as { id: string } | undefined;
  return row !== undefined;
}

/** `validate_one_root` (nestedset.py 391 to 397): a save that leaves a second node without a parent is refused. */
export async function assertOneRoot(sql: TreeSql): Promise<void> {
  const rows = await sql
    .knex(sql.table)
    .select('id')
    .whereNull(sql.parent)
    .limit(2);
  if (rows.length > 1)
    throw new DocumentError(
      'TREE_MULTIPLE_ROOTS',
      'A tree has one root; this save would leave two.',
      sql.definition.parentField,
    );
}

/**
 * `validate_loop` (nestedset.py 252 to 255): `parent` must not be the node itself or one of its descendants. The parent's
 * range lies inside the node's exactly then.
 */
export function assertNoLoop(
  sql: TreeSql,
  node: TreeNode,
  parent: TreeNode,
): void {
  if (parent.lft >= node.lft && parent.rgt <= node.rgt)
    throw new DocumentError(
      'TREE_LOOP',
      'A record cannot be placed below itself or below one of its own descendants.',
      sql.definition.parentField,
    );
}

/** `validate_nsm_parent` (nestedset.py 299 to 318), the group half: only a group may have children. */
export function assertGroup(sql: TreeSql, parent: TreeNode): void {
  if (!parent.isGroup)
    throw new DocumentError(
      'TREE_PARENT_NOT_GROUP',
      'The parent must be a group.',
      sql.definition.parentField,
    );
}

const add = (sql: TreeSql, column: string, by: number): Knex.Raw =>
  sql.knex.raw('?? + ?', [column, by]);

/**
 * `update_add_node` (nestedset.py 83 to 115): makes room for a new node as the last child of `parentId`, or after the last
 * root when it has none, and returns the `lft` it takes (its `rgt` is one more). The rows on its right move by two.
 */
export async function addNode(
  sql: TreeSql,
  parentId: string | null,
): Promise<number> {
  let right: number;
  if (parentId) {
    const parent = await readNode(sql, parentId);
    if (!parent || parent.lft >= parent.rgt)
      throw new DocumentError(
        'REF_NOT_FOUND',
        `${sql.definition.parentField}: the parent is not in the tree.`,
        sql.definition.parentField,
      );
    right = parent.rgt;
  } else {
    const row = (await sql
      .knex(sql.table)
      .whereNull(sql.parent)
      .max({ right: 'rgt' })
      .first()) as { right: number | string | null } | undefined;
    right = Number(row?.right ?? 0) + 1;
  }
  right = right || 1;
  await sql
    .knex(sql.table)
    .where('rgt', '>=', right)
    .update({ rgt: add(sql, 'rgt', 2) });
  await sql
    .knex(sql.table)
    .where('lft', '>=', right)
    .update({ lft: add(sql, 'lft', 2) });
  return right;
}

/**
 * `update_move_node` (nestedset.py 118 to 183): moves a node and its whole subtree below `parentId` (last child), or to
 * the end as a root. The subtree goes negative while the others close and open the gap, then comes back.
 */
export async function moveNode(
  sql: TreeSql,
  node: TreeNode,
  parentId: string | null,
): Promise<void> {
  const { knex, table } = sql;
  let target: TreeNode | undefined;
  if (parentId) {
    target = await readNode(sql, parentId);
    if (!target || target.lft >= target.rgt)
      throw new DocumentError(
        'REF_NOT_FOUND',
        `${sql.definition.parentField}: the parent is not in the tree.`,
        sql.definition.parentField,
      );
    assertNoLoop(sql, node, target);
  }
  // Move to the dark side.
  await knex(table)
    .where('lft', '>=', node.lft)
    .where('rgt', '<=', node.rgt)
    .update({ lft: knex.raw('-??', ['lft']), rgt: knex.raw('-??', ['rgt']) });
  // Shift left what lay on the right of the subtree.
  const diff = node.rgt - node.lft + 1;
  await knex(table)
    .where('lft', '>', node.rgt)
    .update({ lft: add(sql, 'lft', -diff), rgt: add(sql, 'rgt', -diff) });
  // The ancestors of the old place only lose width on the right.
  await knex(table)
    .where('lft', '<', node.lft)
    .where('rgt', '>', node.rgt)
    .update({ rgt: add(sql, 'rgt', -diff) });
  let newDiff: number;
  if (parentId) {
    // Read again: the shifts above moved it.
    const moved = (await readNode(sql, parentId))!;
    await knex(table)
      .where('id', parentId)
      .update({ rgt: add(sql, 'rgt', diff) });
    await knex(table)
      .where('lft', '>', moved.rgt)
      .update({ lft: add(sql, 'lft', diff), rgt: add(sql, 'rgt', diff) });
    await knex(table)
      .where('lft', '<', moved.lft)
      .where('rgt', '>', moved.rgt)
      .update({ rgt: add(sql, 'rgt', diff) });
    newDiff = moved.rgt - node.lft;
  } else {
    // A new root goes after every other.
    const row = (await knex(table).max({ right: 'rgt' }).first()) as {
      right: number | string | null;
    };
    newDiff = Number(row.right ?? 0) + 1 - node.lft;
  }
  // Bring the subtree back.
  await knex(table)
    .where('lft', '<', 0)
    .update({
      lft: knex.raw('-?? + ?', ['lft', newDiff]),
      rgt: knex.raw('-?? + ?', ['rgt', newDiff]),
    });
}

/**
 * Closes the gap a deleted leaf leaves (see the module comment): call it after the row is gone, with the node as it was.
 */
export async function closeGap(sql: TreeSql, node: TreeNode): Promise<void> {
  const width = node.rgt - node.lft + 1;
  await sql
    .knex(sql.table)
    .where('lft', '>', node.rgt)
    .update({ lft: add(sql, 'lft', -width) });
  await sql
    .knex(sql.table)
    .where('rgt', '>', node.rgt)
    .update({ rgt: add(sql, 'rgt', -width) });
}

/**
 * The ids of `ids` and of everything below them (`get_descendants_of`, nestedset.py 443 to 459, "descendants of
 * (inclusive)" in ERPNext's list filter). Ids that name no record stay in the answer, so a filter on them matches
 * nothing instead of being empty.
 */
export async function branchIds(
  sql: TreeSql,
  ids: readonly string[],
): Promise<string[]> {
  if (!ids.length) return [];
  const nodes = (await sql
    .knex(sql.table)
    .select('id', 'lft', 'rgt', sql.parent, sql.group)
    .whereIn('id', ids as string[])) as Record<string, unknown>[];
  const found = new Set<string>(ids);
  if (nodes.length) {
    const rows = (await sql
      .knex(sql.table)
      .select('id')
      .where(function () {
        for (const row of nodes)
          this.orWhere(function () {
            this.where('lft', '>=', Number(row.lft)).where(
              'lft',
              '<=',
              Number(row.rgt),
            );
          });
      })
      .limit(TREE_BRANCH_CAP + 1)) as { id: string }[];
    if (rows.length > TREE_BRANCH_CAP)
      throw new DocumentError(
        'INVALID_VALUE',
        `A branch of more than ${TREE_BRANCH_CAP} records cannot be filtered on.`,
      );
    for (const row of rows) found.add(row.id);
  }
  return [...found];
}

const LISTING_COLUMNS = ['id', 'code', 'name', 'active', 'lft', 'rgt'] as const;

/** The columns a listing reads: the fixed ones, the tree's number, its listed fields, the parent and the group flag. */
function listingColumns(sql: TreeSql): string[] {
  const { numberField, listFields = [] } = sql.definition;
  return [
    ...LISTING_COLUMNS,
    ...(numberField ? [snake(numberField)] : []),
    ...listFields.map(snake),
    sql.parent,
    sql.group,
  ];
}

function listing(sql: TreeSql, row: Record<string, unknown>): TreeListing {
  const node = nodeOf(sql, row);
  const { numberField, listFields = [] } = sql.definition;
  const values: Record<string, string> = {};
  for (const name of listFields) {
    const value = row[snake(name)];
    if (typeof value === 'string' && value !== '') values[name] = value;
    else if (typeof value === 'number') values[name] = String(value);
  }
  const number = numberField ? row[snake(numberField)] : undefined;
  return {
    number:
      typeof number === 'string' && number !== '' ? number : null,
    values,
    id: node.id,
    code: typeof row.code === 'string' ? row.code : null,
    name: typeof row.name === 'string' ? row.name : '',
    active: row.active === undefined ? true : flag(row.active),
    isGroup: node.isGroup,
    parentId: node.parentId,
    hasChildren: node.rgt - node.lft > 1,
  };
}

/** The children of a node, or the roots when `parentId` is null, in tree order, for loading a tree level by level. */
export async function childrenOf(
  sql: TreeSql,
  parentId: string | null,
  limit: number,
): Promise<{ items: TreeListing[]; hasMore: boolean }> {
  const query = sql
    .knex(sql.table)
    .select(...listingColumns(sql))
    .limit(limit + 1);
  // Children list by the type's number, then by name; a record with no number comes last (`?? IS NULL` sorts false first).
  const numbered = sql.definition.numberField
    ? snake(sql.definition.numberField)
    : undefined;
  if (numbered) query.orderByRaw('?? IS NULL', [numbered]).orderBy(numbered);
  query.orderBy('name').orderBy('id');
  if (parentId) query.where(sql.parent, parentId);
  else query.whereNull(sql.parent);
  const rows = (await query) as Record<string, unknown>[];
  return {
    items: rows.slice(0, limit).map((row) => listing(sql, row)),
    hasMore: rows.length > limit,
  };
}

/** The ancestors of a node, the root first and its parent last (`get_ancestors_of`, nestedset.py 434 to 442). */
export async function ancestorsOf(
  sql: TreeSql,
  node: TreeNode,
): Promise<TreeListing[]> {
  const rows = (await sql
    .knex(sql.table)
    .select(...listingColumns(sql))
    .where('lft', '<', node.lft)
    .where('rgt', '>', node.rgt)
    .orderBy('lft')) as Record<string, unknown>[];
  return rows.map((row) => listing(sql, row));
}
