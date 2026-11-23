import { buildTree, type OrgUnitRow } from '../model.js';

/**
 * The geometry of the whole-tree chart (organization-ui.md, mục 5 "Sơ đồ toàn cây"): a 208×60 box per unit, a top-down
 * tree, and a branch with many children stacked into columns of at most ten boxes hanging from a spine on their left,
 * so forty branches make four columns instead of a 9 000px row. ELK cannot stack columns, which is why the chart lays
 * itself out here.
 */
export const CHART_BOX = {
  width: 208,
  height: 60,
  /** Between siblings side by side, and between stacked columns. */
  gapX: 22,
  /** Between a parent and its children. */
  gapY: 50,
  /** Between two boxes of a stacked column. */
  gapStack: 12,
  /** Boxes per stacked column. */
  stack: 10,
  /** The room on a column's left for its spine. */
  spine: 22,
} as const;

/** A branch stacks its children when it has more than this many… */
const STACK_ABOVE = 12;
/** …or more than this many and every one of them is folded. */
const STACK_FOLDED_ABOVE = 3;

export interface ChartBox {
  readonly id: string;
  /** Top-left corner, in chart pixels. */
  readonly x: number;
  readonly y: number;
  /** 0 for a top-level unit. */
  readonly depth: number;
  /** Children among the units given, open or not. */
  readonly childCount: number;
  /** True when the box's children are drawn. */
  readonly open: boolean;
  /** True when its parent stacks its children into columns. */
  readonly stacked: boolean;
}

export interface ChartLayout {
  /** In tree order: a unit, then its open branch. */
  readonly boxes: readonly ChartBox[];
  readonly byId: ReadonlyMap<string, ChartBox>;
  /** Every connector as one SVG path (`M…H…V…`), so a thousand lines are one element. */
  readonly path: string;
  readonly width: number;
  readonly height: number;
}

interface Measure {
  readonly w: number;
  readonly h: number;
  /** Width of the children's row or columns. */
  readonly inner: number;
  /** Stacked columns of child ids, and each column's width, when the branch stacks. */
  readonly columns?: readonly (readonly string[])[];
  readonly columnWidths?: readonly number[];
}

/**
 * Lays out `units` (already narrowed by the caller, for example without archived units) with the branches in `open`
 * drawn. A pure function: the same units and open set give the same boxes, which is what lets the chart keep the box a
 * person folded or unfolded where it was on the screen.
 */
export function chartLayout(
  units: readonly OrgUnitRow[],
  open: ReadonlySet<string>,
): ChartLayout {
  const {
    width: BW,
    height: BH,
    gapX,
    gapY,
    gapStack,
    stack,
    spine,
  } = CHART_BOX;
  const tree = buildTree(units);
  const kids = (id: string) => tree.children.get(id) ?? [];
  const isOpen = (id: string) => open.has(id) && kids(id).length > 0;
  const measures = new Map<string, Measure>();

  // Post-order without recursion, so a deep tree cannot overflow the stack.
  const measure = (rootId: string) => {
    const order: string[] = [];
    const pending = [rootId];
    while (pending.length) {
      const id = pending.pop() as string;
      order.push(id);
      if (isOpen(id)) for (const child of kids(id)) pending.push(child.id);
    }
    for (let index = order.length - 1; index >= 0; index -= 1) {
      const id = order[index];
      if (!isOpen(id)) {
        measures.set(id, { w: BW, h: BH, inner: BW });
        continue;
      }
      const children = kids(id).map((child) => child.id);
      const sizes = children.map((child) => measures.get(child) as Measure);
      const stacks =
        children.length > STACK_ABOVE ||
        (children.length > STACK_FOLDED_ABOVE &&
          children.every((child) => !isOpen(child)));
      if (stacks) {
        const columns: string[][] = [];
        for (let at = 0; at < children.length; at += stack)
          columns.push(children.slice(at, at + stack));
        const columnWidths = columns.map(
          (column) =>
            spine +
            Math.max(...column.map((child) => measures.get(child)?.w ?? BW)),
        );
        const columnHeights = columns.map(
          (column) =>
            column.reduce(
              (sum, child) => sum + (measures.get(child)?.h ?? BH),
              0,
            ) +
            gapStack * (column.length - 1),
        );
        const inner =
          columnWidths.reduce((sum, width) => sum + width, 0) +
          gapX * (columns.length - 1);
        measures.set(id, {
          w: Math.max(BW, inner),
          h: BH + gapY + Math.max(...columnHeights),
          inner,
          columns,
          columnWidths,
        });
      } else {
        const inner =
          sizes.reduce((sum, size) => sum + size.w, 0) +
          gapX * (sizes.length - 1);
        measures.set(id, {
          w: Math.max(BW, inner),
          h: BH + gapY + Math.max(...sizes.map((size) => size.h)),
          inner,
        });
      }
    }
  };

  const boxes: ChartBox[] = [];
  const byId = new Map<string, ChartBox>();
  const segments: string[] = [];
  const place = (
    id: string,
    x: number,
    y: number,
    depth: number,
    stacked: boolean,
  ): ChartBox => {
    const size = measures.get(id) as Measure;
    // A stacked child sits at the left of its column; anyone else is centred over its own branch.
    const left = stacked ? x : x + (size.w - BW) / 2;
    const box: ChartBox = {
      id,
      x: left,
      y,
      depth,
      childCount: kids(id).length,
      open: isOpen(id),
      stacked,
    };
    boxes.push(box);
    byId.set(id, box);
    if (!box.open) return box;
    const bottom = y + BH;
    const middle = bottom + gapY / 2;
    const centre = left + BW / 2;
    let cursor = x + (size.w - size.inner) / 2;
    if (size.columns && size.columnWidths) {
      size.columns.forEach((column, index) => {
        const spineX = cursor + 8;
        let top = bottom + gapY;
        let last = top;
        for (const child of column) {
          const placed = place(child, cursor + spine, top, depth + 1, true);
          last = placed.y + BH / 2;
          segments.push(`M${spineX} ${last}H${placed.x}`);
          top += (measures.get(child) as Measure).h + gapStack;
        }
        segments.push(`M${centre} ${bottom}V${middle}H${spineX}V${last}`);
        cursor += (size.columnWidths?.[index] ?? 0) + gapX;
      });
    } else {
      for (const child of kids(id)) {
        const placed = place(child.id, cursor, bottom + gapY, depth + 1, false);
        segments.push(
          `M${centre} ${bottom}V${middle}H${placed.x + BW / 2}V${bottom + gapY}`,
        );
        cursor += (measures.get(child.id) as Measure).w + gapX;
      }
    }
    return box;
  };

  // Several top-level units stand side by side, like siblings without a drawn parent.
  let left = 0;
  for (const top of kids('')) {
    measure(top.id);
    place(top.id, left, 0, 0, false);
    left += (measures.get(top.id) as Measure).w + gapX;
  }

  let width = 0;
  let height = 0;
  for (const box of boxes) {
    width = Math.max(width, box.x + BW);
    height = Math.max(height, box.y + BH);
  }
  return { boxes, byId, path: segments.join(''), width, height };
}

/**
 * The units whose children show when the chart opens `levels` deep: 0 shows the top level only, 2 (the default) the
 * root, its blocks and the blocks' children; `Infinity` opens everything.
 */
export function openToLevel(
  units: readonly OrgUnitRow[],
  levels: number,
): Set<string> {
  const tree = buildTree(units);
  const open = new Set<string>();
  const walk = (parent: string, depth: number) => {
    for (const unit of tree.children.get(parent) ?? []) {
      if (depth < levels) open.add(unit.id);
      walk(unit.id, depth + 1);
    }
  };
  walk('', 0);
  return open;
}

/** Every unit above `id`, so opening them all shows its box. */
export function chainAbove(
  units: ReadonlyMap<string, OrgUnitRow>,
  id: string,
): string[] {
  const chain: string[] = [];
  const seen = new Set<string>();
  let up = units.get(id)?.parentId ?? null;
  while (up && !seen.has(up) && units.has(up)) {
    seen.add(up);
    chain.push(up);
    up = units.get(up)?.parentId ?? null;
  }
  return chain;
}
