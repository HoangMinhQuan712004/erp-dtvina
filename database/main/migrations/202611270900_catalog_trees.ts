import { randomUUID } from 'node:crypto';

import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The item groups, customer groups and territories become trees, as ERPNext's are (NestedSet,
 * `frappe/frappe/utils/nestedset.py`; docs/design/accounting.md 2.1 and accounting-plan.md, B1).
 *
 * Each table gets `isGroup` (a group may have children; false for every record that exists), `parent<Key>` (the id of the
 * parent, a record of the same table; no foreign key), the nested set `lft` and `rgt`, and `oldParent`, with an index on
 * the parent, on `isGroup` (the list filters on both) and on `(lft, rgt)` (a branch is one range), and the `belongsTo`
 * the list sorts the parent column through, as the other catalog columns have.
 *
 * Every tree has exactly one root (`validate_one_root`). ERPNext creates "All Item Groups", "All Customer Groups" and
 * "All Territories" when it is installed; this migration creates the root of each table, a group, and puts every record
 * that exists below it, then numbers the tree: the root takes `lft` 1 and `rgt` 2n + 2, and the n records below it, in
 * order of name then id, take 2 and 3, 4 and 5, and so on (`rebuild_tree`, nestedset.py 193 to 249). The root has no
 * code (the numbering counter issues from 1); its `searchText` is what the service would write: `|code|name|` without
 * accents.
 *
 * `down` drops the columns, their indexes with them, and deletes the records that have no parent, the roots: the shape
 * of a tree built since is lost, the records stay.
 *
 * Self-contained: the fields are written out here, never imported from the type declarations.
 */

interface Tree {
  /** Collection, physical table, the parent field, and the root's name and its search text. */
  readonly collection: string;
  readonly table: string;
  readonly parent: string;
  readonly root: string;
  readonly search: string;
}

const TREES: readonly Tree[] = [
  {
    collection: 'itemGroups',
    table: 'item_groups',
    parent: 'parentItemGroup',
    root: 'Tất cả nhóm hàng',
    search: '||tat ca nhom hang|',
  },
  {
    collection: 'customerGroups',
    table: 'customer_groups',
    parent: 'parentCustomerGroup',
    root: 'Tất cả nhóm khách hàng',
    search: '||tat ca nhom khach hang|',
  },
  {
    collection: 'territories',
    table: 'territories',
    parent: 'parentTerritory',
    root: 'Tất cả khu vực',
    search: '||tat ca khu vuc|',
  },
];

const migration: MigrationDefinition = defineMigration({
  name: '202611270900_catalog_trees',
  async up({ builder, query }) {
    for (const tree of TREES) {
      await builder.alterCollection(tree.collection, (c) => {
        c.boolean('isGroup').notNull().defaultTo(false);
        c.string(tree.parent, { length: 64 }).nullable();
        c.integer('lft').notNull().defaultTo(0);
        c.integer('rgt').notNull().defaultTo(0);
        c.string('oldParent', { length: 64 }).nullable();
        c.belongsTo(`${tree.parent}Record`, tree.collection, {
          foreignKey: tree.parent,
          targetKey: 'id',
          constraints: false,
        });
        c.index([tree.parent], { name: `ix_${tree.table}_parent` });
        c.index(['isGroup'], { name: `ix_${tree.table}_is_group` });
        c.index(['lft', 'rgt'], { name: `ix_${tree.table}_lft_rgt` });
      });
      // The root, and every record that existed below it.
      const rows = await query
        .selectFrom(tree.collection)
        .select(['id'])
        .orderBy('name')
        .orderBy('id')
        .execute<{ id: string }>();
      const rootId = randomUUID();
      const now = new Date();
      await query
        .insertInto(tree.collection)
        .values({
          id: rootId,
          code: null,
          active: true,
          ownerId: null,
          createdById: null,
          updatedById: null,
          searchText: tree.search,
          createdAt: now,
          updatedAt: now,
          name: tree.root,
          isGroup: true,
          [tree.parent]: null,
          lft: 1,
          rgt: rows.length * 2 + 2,
          oldParent: null,
        })
        .execute();
      for (const [index, row] of rows.entries())
        await query
          .updateTable(tree.collection)
          .set({
            [tree.parent]: rootId,
            oldParent: rootId,
            lft: 2 + index * 2,
            rgt: 3 + index * 2,
          })
          .where('id', '=', row.id)
          .execute();
    }
  },
  async down({ builder, query }) {
    for (const tree of [...TREES].reverse()) {
      await query
        .deleteFrom(tree.collection)
        .where(tree.parent, 'is', null)
        .execute();
      await builder.alterCollection(tree.collection, (c) => {
        c.dropFields(
          `${tree.parent}Record`,
          tree.parent,
          'isGroup',
          'lft',
          'rgt',
          'oldParent',
        );
      });
    }
  },
});
export default migration;
