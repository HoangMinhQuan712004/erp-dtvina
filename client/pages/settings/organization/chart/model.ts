import { foldSearchText, searchWords } from '#lib/search-text';

import { buildTree, type OrgTree, type OrgUnitRow } from '../model.js';

/** The two highlights of the chart, `hl` on the URL. */
export type ChartMark = 'noHead' | 'empty';

export function isChartMark(value: string | null): value is ChartMark {
  return value === 'noHead' || value === 'empty';
}

/** The units the chart draws: archived ones (and everything under them) only when the tree filter shows them. */
export function shownUnits(
  units: readonly OrgUnitRow[],
  showArchived: boolean,
): readonly OrgUnitRow[] {
  return showArchived ? units : units.filter((unit) => unit.effective);
}

/** Every shown unit in tree order (a unit, then its branch), so ↑ ↓ walk the results top to bottom. */
export function treeOrder(tree: OrgTree): string[] {
  const order: string[] = [];
  const pending = [...(tree.children.get('') ?? [])].reverse();
  while (pending.length) {
    const unit = pending.pop() as OrgUnitRow;
    order.push(unit.id);
    const children = tree.children.get(unit.id) ?? [];
    for (let index = children.length - 1; index >= 0; index -= 1)
      pending.push(children[index]);
  }
  return order;
}

/** A unit with no head, counted like the server's overview: every unit in effect, the top level included. */
export function lacksHead(unit: OrgUnitRow): boolean {
  return unit.effective && unit.head === null;
}

/** Nobody in the unit or below it. */
export function hasNobody(unit: OrgUnitRow): boolean {
  return unit.effective && (unit.subtreeMemberCount ?? unit.memberCount) === 0;
}

const MARKS: Record<ChartMark, (unit: OrgUnitRow) => boolean> = {
  noHead: lacksHead,
  empty: hasNobody,
};

/** The figures on the two highlight chips. */
export function markCounts(
  units: readonly OrgUnitRow[],
): Record<ChartMark, number> {
  let noHead = 0;
  let empty = 0;
  for (const unit of units) {
    if (lacksHead(unit)) noHead += 1;
    if (hasNobody(unit)) empty += 1;
  }
  return { noHead, empty };
}

/** The folded text a search looks in: name and code. Built once per list of units. */
export function searchIndex(
  units: readonly OrgUnitRow[],
): ReadonlyMap<string, string> {
  return new Map(
    units.map((unit) => [unit.id, foldSearchText(`${unit.title} ${unit.id}`)]),
  );
}

export interface ChartTargets {
  /** What the targets are: a search's matches, a highlight, or nothing. */
  readonly kind: 'search' | ChartMark | null;
  /** In tree order. */
  readonly ids: readonly string[];
}

/** The boxes to outline and walk with ↑ ↓: a search wins over a highlight, as on the tree. */
export function chartTargets(
  order: readonly string[],
  byId: ReadonlyMap<string, OrgUnitRow>,
  index: ReadonlyMap<string, string>,
  search: string,
  mark: ChartMark | null,
): ChartTargets {
  const words = searchWords(search);
  if (words.length) {
    return {
      kind: 'search',
      ids: order.filter((id) => {
        const text = index.get(id) ?? '';
        return words.every((word) => text.includes(word));
      }),
    };
  }
  if (mark) {
    const test = MARKS[mark];
    return {
      kind: mark,
      ids: order.filter((id) => {
        const unit = byId.get(id);
        return unit ? test(unit) : false;
      }),
    };
  }
  return { kind: null, ids: [] };
}

/** For each unit, how many targets lie below it: the badge on a folded box says which branch to open. */
export function targetsInside(
  targets: readonly string[],
  byId: ReadonlyMap<string, OrgUnitRow>,
): ReadonlyMap<string, number> {
  const inside = new Map<string, number>();
  for (const id of targets) {
    const seen = new Set<string>();
    let up = byId.get(id)?.parentId ?? null;
    while (up && !seen.has(up) && byId.has(up)) {
      seen.add(up);
      inside.set(up, (inside.get(up) ?? 0) + 1);
      up = byId.get(up)?.parentId ?? null;
    }
  }
  return inside;
}

/** The chain from the top level down to the unit, the unit last. */
export function pathTo(tree: OrgTree, id: string): OrgUnitRow[] {
  const path: OrgUnitRow[] = [];
  const seen = new Set<string>();
  let at: string | null = id;
  while (at && !seen.has(at)) {
    const unit = tree.byId.get(at);
    if (!unit) break;
    seen.add(at);
    path.unshift(unit);
    at = unit.parentId;
  }
  return path;
}

export { buildTree };
