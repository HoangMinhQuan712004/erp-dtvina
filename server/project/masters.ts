import type { QueryAdapter } from '@nocobase/db';

import { defaultId } from '../catalogs/default-masters/install.js';
import { PROJECT_ITEM_GROUPS, PROJECT_LOCATION } from '../features/project.js';

/**
 * The default masters of THIS project (DT Vina, `.agents/rules/project.md`), added after the core's own
 * (`installCommonMasters` calls this at its end, so a new installation gets them when the company is declared): the item
 * groups of `PROJECT_ITEM_GROUPS` under "Tất cả nhóm hàng", and one place, `PROJECT_LOCATION`: a machine's card asks for one,
 * places have no page here, and only who may make places can add one from the box of the card. No unit is added; the core's default units are enough.
 *
 * Only rows missing by name (or by their fixed id) are added; a row a person made or renamed is never touched, and running it
 * again adds nothing. The migration `202612310100_qt_mold_default_masters` is history of the repository this one was copied
 * from: it does nothing while the company is not declared.
 */
const ROOT_GROUP = 'Tất cả nhóm hàng';

const normal = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replace(/[đĐ]/gu, 'd')
    .toLowerCase()
    .replace(/[|\s]+/gu, ' ')
    .trim();

interface NamedRow {
  readonly id: string;
  readonly name: string;
}

async function existing(
  query: QueryAdapter,
  table: string,
): Promise<Map<string, string>> {
  const rows = await query
    .selectFrom(table)
    .select(['id', 'name'])
    .execute<NamedRow>();
  const have = new Map(rows.map((row) => [row.name, row.id]));
  // The id counts too: a person may have renamed a default row, which keeps its id.
  for (const row of rows) have.set(`id:${row.id}`, row.id);
  return have;
}

const row = (
  kind: string,
  name: string,
  now: Date,
): Record<string, unknown> => ({
  id: defaultId(kind, name),
  code: name.slice(0, 100),
  active: true,
  name,
  searchText: `|${[name, name].map(normal).join('|')}|`,
  createdAt: now,
  updatedAt: now,
});

/** `rebuild_tree` over the item groups, as the core's default masters do: depth first, brothers in their `lft` order. */
async function renumber(query: QueryAdapter): Promise<void> {
  const rows = await query
    .selectFrom('itemGroups')
    .select(['id', 'parentItemGroup', 'lft', 'rgt'])
    .execute<Record<string, unknown>>();
  const children = new Map<string | null, Record<string, unknown>[]>();
  for (const one of rows) {
    const parent = (one.parentItemGroup as string | null) ?? null;
    const list = children.get(parent) ?? [];
    list.push(one);
    children.set(parent, list);
  }
  for (const list of children.values())
    list.sort((a, b) => Number(a.lft) - Number(b.lft));
  let counter = 1;
  const writes: { id: string; lft: number; rgt: number }[] = [];
  const walk = (parent: string | null): void => {
    for (const one of children.get(parent) ?? []) {
      const lft = counter;
      counter += 1;
      walk(one.id as string);
      writes.push({ id: one.id as string, lft, rgt: counter });
      counter += 1;
    }
  };
  walk(null);
  const before = new Map(rows.map((one) => [one.id as string, one]));
  for (const write of writes) {
    const was = before.get(write.id);
    if (Number(was?.lft) === write.lft && Number(was?.rgt) === write.rgt)
      continue;
    await query
      .updateTable('itemGroups')
      .set({ lft: write.lft, rgt: write.rgt })
      .where('id', '=', write.id)
      .execute();
  }
}

export interface ProjectMastersCount {
  readonly itemGroups: number;
  readonly locations: number;
}

export async function installProjectMasters(
  query: QueryAdapter,
): Promise<ProjectMastersCount> {
  const now = new Date();
  let itemGroups = 0;

  const groups = await existing(query, 'itemGroups');
  const rootId = groups.get(ROOT_GROUP);
  // The core's migration `202611270900_catalog_trees` makes the root on every installation. Without it there is no tree to hang
  // the groups on, so nothing is made.
  if (rootId) {
    for (const name of PROJECT_ITEM_GROUPS) {
      if (groups.has(name) || groups.has(`id:${defaultId('itemgroup', name)}`))
        continue;
      await query
        .insertInto('itemGroups')
        .values({
          ...row('itemgroup', name, now),
          isGroup: false,
          parentItemGroup: rootId,
          oldParent: rootId,
          // A temporary place after the brothers; `renumber` gives the real numbers.
          lft: 1_000_000 + itemGroups,
          rgt: 1_000_001 + itemGroups,
        })
        .execute();
      itemGroups += 1;
    }
    if (itemGroups) {
      await query
        .updateTable('itemGroups')
        .set({ isGroup: true })
        .where('id', '=', rootId)
        .execute();
      await renumber(query);
    }
  }

  // Under the root the core's migration makes, and only where nobody has named a place yet.
  const places = await query
    .selectFrom('locations')
    .select(['id', 'lft', 'parentLocation'])
    .execute<{ id: string; lft: number; parentLocation: string | null }>();
  const [root] = places;
  const locations = places.length === 1 && !root.parentLocation ? 1 : 0;
  if (locations) {
    const lft = Number(root.lft);
    await query
      .insertInto('locations')
      .values({
        ...row('location', PROJECT_LOCATION, now),
        isGroup: false,
        parentLocation: root.id,
        oldParent: root.id,
        lft: lft + 1,
        rgt: lft + 2,
      })
      .execute();
    await query
      .updateTable('locations')
      .set({ isGroup: true, rgt: lft + 3 })
      .where('id', '=', root.id)
      .execute();
  }
  return { itemGroups, locations };
}

const WORKSHOP = ['Kho sản xuất dở dang', 'Kho xưởng'] as const;

/**
 * The warehouse of the workshop, by the word everybody here says and every screen uses. The core names it when it makes the
 * company's warehouses, so this runs right after; a name a person gave, or a "Kho xưởng" already there, is left alone.
 */
export async function nameWorkshop(query: QueryAdapter): Promise<void> {
  const [old, name] = WORKSHOP;
  const have = await existing(query, 'warehouses');
  const id = defaultId('warehouse', old);
  if (have.get(old) !== id || have.has(name)) return;
  const { code, searchText } = row('warehouse', name, new Date());
  await query
    .updateTable('warehouses')
    .set({ name, code, searchText, updatedAt: new Date() })
    .where('id', '=', id)
    .execute();
}
