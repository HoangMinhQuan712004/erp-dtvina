/** The groups of one tree catalog as the group dialog draws them, with the row being typed at its place. */
import type { TreeItem } from '../tree/model.js';

export interface GroupNode {
  readonly id: string;
  readonly name: string;
  readonly parentId: string | null;
  readonly isGroup: boolean;
}

export const nodeOf = (item: TreeItem): GroupNode => ({
  id: item.id,
  name: item.name,
  parentId: item.parentId,
  isGroup: item.isGroup,
});

/** Two names are the same group to a person: case and extra spaces aside. */
export const plainName = (name: string): string =>
  name.trim().replace(/\s+/gu, ' ').toLocaleLowerCase('vi');

export interface GroupRow {
  readonly node: GroupNode;
  readonly depth: number;
}

/** The tree top down, each level by name. A node whose parent is not in the list stands at the top. */
export function rowsOf(nodes: readonly GroupNode[]): readonly GroupRow[] {
  const ids = new Set(nodes.map((node) => node.id));
  const under = new Map<string, GroupNode[]>();
  for (const node of nodes) {
    const parent =
      node.parentId && ids.has(node.parentId) ? node.parentId : '';
    const list = under.get(parent);
    if (list) list.push(node);
    else under.set(parent, [node]);
  }
  const rows: GroupRow[] = [];
  const walk = (parent: string, depth: number): void => {
    for (const node of (under.get(parent) ?? []).sort((a, b) =>
      a.name.localeCompare(b.name, 'vi'),
    )) {
      rows.push({ node, depth });
      walk(node.id, depth + 1);
    }
  };
  walk('', 0);
  return rows;
}

/** A group and everything under it: none of them can be its parent. */
export function branchOf(
  nodes: readonly GroupNode[],
  id: string,
): ReadonlySet<string> {
  const found = new Set([id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const node of nodes) {
      if (found.has(node.id) || !node.parentId || !found.has(node.parentId))
        continue;
      found.add(node.id);
      grew = true;
    }
  }
  return found;
}

export const GROUP_KEYS = [
  'itemGroup',
  'customerGroup',
  'supplierGroup',
  // Vị trí tài sản is added in the same box (de-bai-tai-san.md, "Thêm vị trí"), in words of its own.
  'location',
] as const;

/** What the box adds: the groups and places above, and a warehouse (mau-kho-dvt-lo), whose record has a screen of its own. */
export const isBoxCatalog = (key: string): boolean =>
  key === 'warehouse' || isGroupCatalog(key);

export const isGroupCatalog = (key: string): boolean =>
  (GROUP_KEYS as readonly string[]).includes(key);

/** The two catalogs a short project adds in a small box of their own (`small-dialog.tsx`). */
export const isSmallCatalog = (key: string): boolean =>
  key === 'uom' || key === 'batch';
