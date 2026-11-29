/**
 * The model of the "Cây" view of a tree catalog (docs/design/accounting-ui.md, section 1): which nodes are loaded, which
 * are open, and the rows that show. Pure functions, no React: the screen is `catalog-tree.tsx`.
 */

/** A node as `GET /documents/:type/tree/children` lists it. */
export interface TreeItem {
  readonly id: string;
  readonly code: string | null;
  readonly name: string;
  readonly active: boolean;
  readonly isGroup: boolean;
  readonly parentId: string | null;
  readonly hasChildren: boolean;
  readonly number: string | null;
  readonly values: Readonly<Record<string, string>>;
}

/** What is known of the children of one node (the roots when the key is {@link ROOT}). */
export interface Branch {
  readonly ids: readonly string[];
  readonly hasMore: boolean;
  readonly status: 'loading' | 'ready' | 'error';
}

/** The key of the roots' branch. */
export const ROOT = '';

export interface TreeState {
  readonly items: ReadonlyMap<string, TreeItem>;
  readonly branches: ReadonlyMap<string, Branch>;
  /** The groups shown open. */
  readonly open: ReadonlySet<string>;
}

export const EMPTY_TREE: TreeState = {
  items: new Map(),
  branches: new Map(),
  open: new Set(),
};

/** A branch that lists more than this many nodes keeps a "Xem thêm" row, and "Mở hết" stops at this many nodes in all. */
export const OPEN_ALL_CAP = 2000;

/** What a row of the table shows. */
export type TreeRow =
  | {
      readonly kind: 'node';
      readonly key: string;
      readonly item: TreeItem;
      readonly depth: number;
      readonly open: boolean;
      readonly loading: boolean;
    }
  | { readonly kind: 'skeleton'; readonly key: string; readonly depth: number }
  | {
      readonly kind: 'error';
      readonly key: string;
      readonly depth: number;
      readonly parent: string;
    }
  | {
      readonly kind: 'more';
      readonly key: string;
      readonly depth: number;
      readonly parent: string;
    };

export interface RowFilter {
  /** Show nodes that are out of use (their branches with them). */
  readonly inactive: boolean;
  /** Only the roots of these root types (`values.rootType`); other roots and their branches are left out. */
  readonly rootTypes?: ReadonlySet<string>;
  /** The roots in this order of `values.rootType` (a chart of accounts lists assets first), not by name. */
  readonly rootOrder?: readonly string[];
  /**
   * A search of the tree (docs/design/accounting-ui.md, "Làm lại 4", "Tìm trong cây"): only these nodes show (the matches
   * and the nodes above them, so a match keeps its place), and the ones in `open` show open without being opened. Nothing is
   * written to the tree's own open set, so clearing the search brings back the tree as the person left it.
   */
  readonly match?: {
    readonly visible: ReadonlySet<string>;
    readonly open: ReadonlySet<string>;
  };
}

/** The ids of a branch as they show: the roots in the filter's order when it has one, else the server's. */
function orderOf(
  state: TreeState,
  ids: readonly string[],
  filter: RowFilter,
  depth: number,
): readonly string[] {
  const order = filter.rootOrder;
  if (depth !== 0 || !order?.length) return ids;
  const rank = (id: string): number => {
    const index = order.indexOf(state.items.get(id)?.values.rootType ?? '');
    return index < 0 ? order.length : index;
  };
  return [...ids].sort((a, b) => rank(a) - rank(b));
}

/** Whether a node is shown under the filter; a node out of use takes its branch with it, as ERPNext's tree does. */
function visible(item: TreeItem, filter: RowFilter, depth: number): boolean {
  if (filter.match && !filter.match.visible.has(item.id)) return false;
  if (!filter.inactive && !item.active) return false;
  if (
    depth === 0 &&
    filter.rootTypes?.size &&
    !filter.rootTypes.has(item.values.rootType ?? '')
  )
    return false;
  return true;
}

/** The rows of the loaded tree in order, a branch opened but not yet read as three skeleton rows. */
export function flatten(state: TreeState, filter: RowFilter): TreeRow[] {
  const rows: TreeRow[] = [];
  const walk = (parent: string, depth: number): void => {
    const branch = state.branches.get(parent);
    if (!branch) return;
    for (const id of orderOf(state, branch.ids, filter, depth)) {
      const item = state.items.get(id);
      if (!item || !visible(item, filter, depth)) continue;
      const open =
        item.hasChildren && (state.open.has(id) || !!filter.match?.open.has(id));
      const below = open ? state.branches.get(id) : undefined;
      rows.push({
        kind: 'node',
        key: id,
        item,
        depth,
        open,
        loading: open && (!below || below.status === 'loading'),
      });
      if (!open) continue;
      if (!below || (below.status === 'loading' && !below.ids.length))
        for (let index = 0; index < 3; index += 1)
          rows.push({
            kind: 'skeleton',
            key: `${id}:skeleton:${index}`,
            depth: depth + 1,
          });
      else if (below.status === 'error')
        rows.push({
          kind: 'error',
          key: `${id}:error`,
          depth: depth + 1,
          parent: id,
        });
      else walk(id, depth + 1);
    }
    if (branch.status === 'ready' && branch.hasMore)
      rows.push({
        kind: 'more',
        key: `${parent}:more`,
        depth,
        parent,
      });
  };
  const roots = state.branches.get(ROOT);
  if (roots?.status === 'error')
    rows.push({ kind: 'error', key: ':error', depth: 0, parent: ROOT });
  else if (roots?.status === 'loading' && !roots.ids.length)
    for (let index = 0; index < 6; index += 1)
      rows.push({ kind: 'skeleton', key: `:skeleton:${index}`, depth: 0 });
  else walk(ROOT, 0);
  return rows;
}

/** The children of one node as the phone shows them: one level, under the same filter. */
export function levelOf(
  state: TreeState,
  parent: string,
  filter: RowFilter,
  digit?: string,
): { readonly items: TreeItem[]; readonly branch: Branch | undefined } {
  const branch = state.branches.get(parent);
  const depth = parent === ROOT ? 0 : 1;
  const items = orderOf(state, branch?.ids ?? [], filter, depth).flatMap((id) => {
    const item = state.items.get(id);
    if (!item || !visible(item, filter, depth)) return [];
    if (digit && !(item.number ?? '').startsWith(digit)) return [];
    return [item];
  });
  return { items, branch };
}

/** The nodes of a state with the loaded branch of `parent` replaced; the nodes the branch lists are kept or updated. */
export function withBranch(
  state: TreeState,
  parent: string,
  loaded: {
    readonly items: readonly TreeItem[];
    readonly hasMore: boolean;
    /** Add to what the branch already lists (the "Xem thêm" page). */
    readonly append?: boolean;
  },
): TreeState {
  const items = new Map(state.items);
  for (const item of loaded.items) items.set(item.id, item);
  const branches = new Map(state.branches);
  const before = loaded.append ? (state.branches.get(parent)?.ids ?? []) : [];
  const ids = [
    ...before,
    ...loaded.items.map((item) => item.id).filter((id) => !before.includes(id)),
  ];
  branches.set(parent, { ids, hasMore: loaded.hasMore, status: 'ready' });
  return { ...state, items, branches };
}

export function withBranchStatus(
  state: TreeState,
  parent: string,
  status: 'loading' | 'error',
): TreeState {
  const branches = new Map(state.branches);
  const before = state.branches.get(parent);
  branches.set(parent, {
    ids: before?.ids ?? [],
    hasMore: before?.hasMore ?? false,
    status,
  });
  return { ...state, branches };
}

export function withOpen(
  state: TreeState,
  ids: Iterable<string>,
  open: boolean,
): TreeState {
  const next = new Set(state.open);
  for (const id of ids) {
    if (open) next.add(id);
    else next.delete(id);
  }
  return { ...state, open: next };
}

/** The ids of every loaded group that has children, whether or not its branch is read yet. */
export function expandable(state: TreeState): string[] {
  return [...state.items.values()]
    .filter((item) => item.isGroup && item.hasChildren)
    .map((item) => item.id);
}

/** The path of a node from the roots as its ancestors' ids then its own. */
export function pathOf(state: TreeState, id: string): string[] {
  const path: string[] = [];
  let current = state.items.get(id);
  // A parent link that loops (it cannot: the server forbids it) stops at the size of the tree.
  for (let guard = 0; current && guard < state.items.size + 1; guard += 1) {
    path.unshift(current.id);
    current = current.parentId ? state.items.get(current.parentId) : undefined;
  }
  return path;
}

/** The text a row's number column holds: the type's number, nothing for a node with none. */
export function numberOf(item: TreeItem): string {
  return item.number ?? '';
}

/** A letter without its accent, and "đ" as "d": what a search of a Vietnamese name compares. */
function fold(char: string): string {
  return char
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase();
}

/**
 * Where a search text stands in a label, ignoring case and accents ("5111", "tien mat" finds "Tiền mặt"): `[from, to)` of the
 * label, or undefined when it is not there. Each character folds to one, so the positions are the label's own.
 */
export function matchRange(
  label: string,
  query: string,
): readonly [number, number] | undefined {
  const needle = [...query.trim()].map(fold).join('');
  if (!needle) return undefined;
  let haystack = '';
  const origin: number[] = [];
  [...label].forEach((char, index) => {
    const folded = fold(char);
    for (const part of folded) {
      haystack += part;
      origin.push(index);
    }
  });
  const at = haystack.indexOf(needle);
  if (at < 0) return undefined;
  const chars = [...label];
  const first = origin[at];
  const last = origin[at + needle.length - 1];
  if (first === undefined || last === undefined) return undefined;
  // Positions in code units of the original string.
  const from = chars.slice(0, first).join('').length;
  const to = chars.slice(0, last + 1).join('').length;
  return [from, to];
}
