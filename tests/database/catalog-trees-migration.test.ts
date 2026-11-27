import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'catalog-trees-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const TREES = [
  ['itemGroups', 'parentItemGroup', 'Tất cả nhóm hàng'],
  ['customerGroups', 'parentCustomerGroup', 'Tất cả nhóm khách hàng'],
  ['territories', 'parentTerritory', 'Tất cả khu vực'],
] as const;

const now = new Date();
const row = (id: string, name: string) => ({
  id,
  code: id,
  name,
  createdAt: now,
  updatedAt: now,
});

interface Node {
  id: string;
  name: string;
  lft: number;
  rgt: number;
  isGroup: unknown;
  parent: string | null;
  oldParent: string | null;
}

// The item groups, customer groups and territories become trees (accounting-plan.md, B1): a root is made, the records
// that were there go below it numbered as `rebuild_tree` would, and `down` takes the columns and the root away again.
describeMigration('202611270900_catalog_trees', {
  sources,
  before: async ({ connection }) => {
    for (const [table] of TREES)
      for (const name of ['Beta', 'Alpha', 'Gamma'])
        await connection.query
          .insertInto(table)
          .values(row(`${table}-${name}`, name))
          .execute();
  },
  up: async ({ connection, expectCollection }) => {
    for (const [table, parent, rootName] of TREES) {
      for (const field of ['lft', 'rgt'])
        await expectCollection(table).toHaveField(field);
      await expectCollection(table).toHaveField('isGroup');
      await expectCollection(table).toHaveField(parent, { nullable: true });
      await expectCollection(table).toHaveField('oldParent', {
        nullable: true,
      });
      await expectCollection(table).toHaveIndex([parent]);
      await expectCollection(table).toHaveIndex(['isGroup']);
      await expectCollection(table).toHaveIndex(['lft', 'rgt']);

      const nodes = (
        await connection.query
          .selectFrom(table)
          .select(['id', 'name', 'lft', 'rgt', 'isGroup', parent, 'oldParent'])
          .orderBy('lft')
          .execute<Record<string, unknown>>()
      ).map((item): Node => ({
        id: String(item.id),
        name: String(item.name),
        lft: Number(item.lft),
        rgt: Number(item.rgt),
        isGroup: item.isGroup,
        parent: (item[parent] as string | null) ?? null,
        oldParent: (item.oldParent as string | null) ?? null,
      }));
      // One root, a group, spanning the whole tree: 1 and 2n + 2 for the three records below it.
      const [root, ...below] = nodes;
      expect(root.name).toBe(rootName);
      expect([true, 1]).toContain(root.isGroup);
      expect(root.parent).toBeNull();
      expect([root.lft, root.rgt]).toEqual([1, 8]);
      expect(nodes.filter((item) => item.parent === null)).toHaveLength(1);
      // Below it in order of name, leaves each, numbered 2/3, 4/5, 6/7.
      expect(below.map((item) => item.name)).toEqual([
        'Alpha',
        'Beta',
        'Gamma',
      ]);
      expect(below.map((item) => [item.lft, item.rgt])).toEqual([
        [2, 3],
        [4, 5],
        [6, 7],
      ]);
      for (const item of below) {
        expect(item.parent).toBe(root.id);
        expect(item.oldParent).toBe(root.id);
        expect([false, 0]).toContain(item.isGroup);
      }
    }
  },
  down: async ({ connection, expectCollection }) => {
    for (const [table, parent] of TREES) {
      for (const field of [parent, 'isGroup', 'lft', 'rgt', 'oldParent'])
        await expectCollection(table).not.toHaveField(field);
      // The roots are gone, the three records stay.
      const left = await connection.query
        .selectFrom(table)
        .select(['name'])
        .orderBy('name')
        .execute<{ name: string }>();
      expect(left.map((item) => item.name)).toEqual(['Alpha', 'Beta', 'Gamma']);
    }
  },
});
