import type { RouteNavigationItem } from '../routing/route-navigation.js';

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** A group's rows as one column holds them; `group` names them, and is absent for loose pages and a second half. */
export interface FlyoutBlockModel {
  readonly group: RouteNavigationItem | undefined;
  /** A heading for a block with no group: the first row's `heading` (System settings' blocks). */
  readonly caption?: string;
  readonly items: readonly RouteNavigationItem[];
}

/** A longer group takes two columns' worth. */
const LONG_GROUP = 10;

const pages = (item: RouteNavigationItem): RouteNavigationItem[] =>
  item.children.length ? item.children.flatMap(pages) : [item];

/** A caption within two rows of the middle starts the second half, so its rows are not parted from it. */
function cutNear(rows: readonly RouteNavigationItem[], middle: number): number {
  for (const offset of [0, -1, 1, -2, 2])
    if (rows[middle + offset]?.heading) return middle + offset;
  return middle;
}

/**
 * The groups of a subsystem laid into at most `maxColumns` columns, in order: short groups stack in one column, a group
 * longer than ten rows is cut in two, at a caption when one is near the middle. Columns are as short as that allows.
 */
export function packColumns(
  groups: readonly RouteNavigationItem[],
  maxColumns: number,
): FlyoutBlockModel[][] {
  const blocks: FlyoutBlockModel[] = [];
  const loose = groups.filter((item) => item.children.length === 0);
  for (const item of groups) {
    if (item.children.length === 0) continue;
    const rows = pages(item);
    if (rows.length > LONG_GROUP) {
      const half = cutNear(rows, Math.ceil(rows.length / 2));
      blocks.push({ group: item, items: rows.slice(0, half) });
      blocks.push({ group: undefined, items: rows.slice(half) });
    } else blocks.push({ group: item, items: rows });
  }
  if (loose.length) blocks.unshift({ group: undefined, items: loose });
  if (!blocks.length) return [];
  // Pages with no group at all (System settings' rows): each block between lines is a column under its heading when
  // the window has room for them side by side, otherwise they read down one column as the sidebar lists them.
  if (blocks.length === 1 && !blocks[0].group) {
    const parts: RouteNavigationItem[][] = [];
    for (const row of blocks[0].items)
      if (row.startGroup || !parts.length) parts.push([row]);
      else parts.at(-1)!.push(row);
    if (parts.length > 1 && parts.length <= maxColumns)
      return parts.map((items) => [
        { group: undefined, caption: items[0].heading, items },
      ]);
    return [[blocks[0]]];
  }
  // A block's height in rows, its heading and the gap after it counting as one, each caption inside it too.
  const height = (block: FlyoutBlockModel) =>
    block.items.length +
    block.items.filter((item) => item.heading).length +
    (block.group ? 1 : 0);
  const total = blocks.reduce((sum, block) => sum + height(block), 0);
  let limit = Math.max(
    ...blocks.map(height),
    Math.ceil(total / Math.max(1, maxColumns)),
  );
  for (;;) {
    const columns: FlyoutBlockModel[][] = [[]];
    let used = 0;
    for (const block of blocks) {
      if (used && used + height(block) > limit) {
        columns.push([]);
        used = 0;
      }
      columns.at(-1)!.push(block);
      used += height(block);
    }
    if (columns.length <= maxColumns) return columns;
    limit += 1;
  }
}

/** About how many rows one column of a group's own panel holds. */
const GROUP_COLUMN = 10;

/**
 * One group's rows laid into columns for its own panel (a group's row in the module sidebar): read down, then across.
 * A caption near the end of a column starts the next one.
 */
export function splitGroup(
  rows: readonly RouteNavigationItem[],
  maxColumns: number,
): FlyoutBlockModel[][] {
  const height = (row: RouteNavigationItem) => (row.heading ? 2 : 1);
  const total = rows.reduce((sum, row) => sum + height(row), 0);
  const count = Math.max(
    1,
    Math.min(maxColumns, Math.ceil(total / GROUP_COLUMN)),
  );
  const limit = Math.ceil(total / count);
  const columns: RouteNavigationItem[][] = [[]];
  let used = 0;
  for (const row of rows) {
    if (
      used &&
      columns.length < count &&
      (used >= limit || (row.heading && used >= limit * 0.7))
    ) {
      columns.push([]);
      used = 0;
    }
    columns.at(-1)!.push(row);
    used += height(row);
  }
  return columns
    .filter((items) => items.length > 0)
    .map((items) => [{ group: undefined, items }]);
}

/**
 * Whether a pointer that moved from `from` to `to` is heading for the panel on its right, rather than going down the
 * rail: it moves rightwards at least a fifth as fast as up or down, towards a point within the panel's height.
 */
export function aimsAt(
  from: Point,
  to: Point,
  panel: {
    readonly left: number;
    readonly top: number;
    readonly bottom: number;
  },
): boolean {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx <= 0 || dx < Math.abs(dy) / 5) return false;
  const arrives = from.y + (dy * (panel.left - from.x)) / dx;
  return arrives >= panel.top - 8 && arrives <= panel.bottom + 8;
}
