import { describe, expect, it } from 'vitest';

import {
  CHART_BOX,
  chainAbove,
  chartLayout,
  openToLevel,
} from '../../client/pages/settings/organization/chart/index.js';
import {
  chartTargets,
  markCounts,
  searchIndex,
  shownUnits,
  targetsInside,
  treeOrder,
} from '../../client/pages/settings/organization/chart/model.js';
import {
  buildTree,
  type OrgUnitRow,
} from '../../client/pages/settings/organization/model.js';
import { bigOrganisation } from '../fixtures/org-chart-units.js';

const unit = (
  id: string,
  parentId: string | null,
  extra: Partial<OrgUnitRow> = {},
): OrgUnitRow => ({
  id,
  title: id,
  parentId,
  head: { id: `h-${id}`, name: `Head ${id}` },
  deputies: [],
  sortOrder: 0,
  active: true,
  effective: true,
  memberCount: 1,
  subtreeMemberCount: 1,
  ...extra,
});

function overlaps(layout: ReturnType<typeof chartLayout>): string[] {
  const { width, height } = CHART_BOX;
  const boxes = [...layout.boxes].sort((a, b) => a.x - b.x);
  const found: string[] = [];
  for (let i = 0; i < boxes.length; i += 1) {
    const a = boxes[i]!;
    for (let j = i + 1; j < boxes.length; j += 1) {
      const b = boxes[j]!;
      if (b.x >= a.x + width) break;
      if (a.y < b.y + height && b.y < a.y + height)
        found.push(`${a.id} ${b.id}`);
    }
  }
  return found;
}

describe('chartLayout', () => {
  it('stacks 40 children into 4 columns of 10 under one spine each', () => {
    const units = [
      unit('root', null),
      ...Array.from({ length: 40 }, (_, index) =>
        unit(`p${String(index).padStart(2, '0')}`, 'root', {
          sortOrder: index,
        }),
      ),
    ];
    const layout = chartLayout(units, new Set(['root']));
    const children = layout.boxes.filter((box) => box.id !== 'root');
    expect(children).toHaveLength(40);
    expect(children.every((box) => box.stacked)).toBe(true);
    const columns = new Set(children.map((box) => box.x));
    expect(columns.size).toBe(4);
    const rows = new Set(children.map((box) => box.y));
    expect(rows.size).toBe(10);
    // Four columns instead of one 9 000px row.
    expect(layout.width).toBeLessThan(1100);
    expect(overlaps(layout)).toEqual([]);
  });

  it('lays a few children side by side, centred under the parent', () => {
    const units = [unit('r', null), unit('a', 'r'), unit('b', 'r')];
    const layout = chartLayout(units, new Set(['r', 'a']));
    const [a, b, r] = ['a', 'b', 'r'].map((id) => layout.byId.get(id)!);
    expect(a.y).toBe(b.y);
    expect(a.stacked).toBe(false);
    expect(r.x + CHART_BOX.width / 2).toBeCloseTo(
      (a.x + b.x + CHART_BOX.width) / 2,
    );
  });

  it('stacks more than three children when they are all folded', () => {
    const units = [
      unit('r', null),
      ...['a', 'b', 'c', 'd'].map((id) => unit(id, 'r')),
      unit('a1', 'a'),
    ];
    expect(chartLayout(units, new Set(['r'])).byId.get('a')!.stacked).toBe(
      true,
    );
    // One open child: side by side again.
    expect(chartLayout(units, new Set(['r', 'a'])).byId.get('a')!.stacked).toBe(
      false,
    );
  });

  it('keeps a folded box in place relative to its left neighbours when it opens', () => {
    const units = bigOrganisation();
    const shown = shownUnits(units, false);
    const open = openToLevel(shown, 2);
    const before = chartLayout(shown, open);
    // Open a province of Khối Chi nhánh: the boxes before it in tree order keep their places.
    const province = shown.find((row) =>
      row.title.startsWith('Chi nhánh tỉnh số 1'),
    )!;
    const after = chartLayout(shown, new Set([...open, province.id]));
    const box = after.byId.get(province.id)!;
    expect(box.open).toBe(true);
    expect(after.boxes.length).toBeGreaterThan(before.boxes.length);
    // The opened box is still at the same height; the chart moves the view by the change in x.
    expect(box.y).toBe(before.byId.get(province.id)!.y);
  });

  it('lays out 436 units fully open without two boxes overlapping', () => {
    const units = bigOrganisation();
    expect(units).toHaveLength(436);
    const all = new Set(units.map((row) => row.id));
    const started = performance.now();
    const layout = chartLayout(units, all);
    const took = performance.now() - started;
    expect(layout.boxes).toHaveLength(436);
    expect(overlaps(layout)).toEqual([]);
    expect(Math.max(...layout.boxes.map((box) => box.depth))).toBe(6);
    expect(took).toBeLessThan(200);
    // Every box but the root has a connector ending at its edge.
    expect(layout.path.split('M').length - 1).toBeGreaterThanOrEqual(435);
  });

  it('opens two levels by default and the chain above a unit', () => {
    const units = bigOrganisation();
    const open = openToLevel(units, 2);
    const tree = buildTree(units);
    for (const id of open) {
      const depth = chainAbove(tree.byId, id).length;
      expect(depth).toBeLessThan(2);
    }
    const deep = units.find(
      (row) => chainAbove(tree.byId, row.id).length === 6,
    )!;
    expect(chainAbove(tree.byId, deep.id)).toHaveLength(6);
    expect(openToLevel(units, 0).size).toBe(0);
  });
});

describe('chart targets', () => {
  it('finds units by name or code without accents, in tree order', () => {
    const units = [
      unit('root', null, { title: 'Tổng công ty' }),
      unit('kd', 'root', { title: 'Khối Kinh doanh', sortOrder: 1 }),
      unit('cskh', 'kd', { title: 'Phòng Chăm sóc khách hàng' }),
      unit('hn', 'root', { title: 'Chi nhánh Hà Nội', sortOrder: 2 }),
    ];
    const tree = buildTree(units);
    const order = treeOrder(tree);
    const index = searchIndex(units);
    expect(chartTargets(order, tree.byId, index, 'cham soc', null).ids).toEqual(
      ['cskh'],
    );
    expect(chartTargets(order, tree.byId, index, 'HN', null).ids).toEqual([
      'hn',
    ]);
    expect(chartTargets(order, tree.byId, index, 'kh', null).ids).toEqual([
      'kd',
      'cskh',
    ]);
  });

  it('highlights units without a head (the top level included) and empty ones, and counts them inside folded boxes', () => {
    const units = [
      unit('root', null, { head: null }),
      unit('a', 'root', { head: null, memberCount: 0, subtreeMemberCount: 0 }),
      unit('b', 'root'),
      unit('b1', 'b', { head: null }),
      unit('x', 'root', { head: null, active: false, effective: false }),
    ];
    const tree = buildTree(units);
    const order = treeOrder(tree);
    const index = searchIndex(units);
    const noHead = chartTargets(order, tree.byId, index, '', 'noHead');
    expect(noHead.ids).toEqual(['root', 'a', 'b1']);
    expect(markCounts(units)).toEqual({ noHead: 3, empty: 1 });
    const inside = targetsInside(noHead.ids, tree.byId);
    expect(inside.get('b')).toBe(1);
    expect(inside.get('root')).toBe(2);
    // A search wins over a highlight.
    expect(chartTargets(order, tree.byId, index, 'b1', 'noHead').kind).toBe(
      'search',
    );
  });
});
