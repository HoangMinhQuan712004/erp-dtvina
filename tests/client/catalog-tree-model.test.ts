import { describe, expect, it } from 'vitest';

import {
  EMPTY_TREE,
  ROOT,
  expandable,
  flatten,
  levelOf,
  pathOf,
  withBranch,
  withBranchStatus,
  withOpen,
  type TreeItem,
} from '../../client/pages/catalogs/tree/model';

function node(id: string, over: Partial<TreeItem> = {}): TreeItem {
  return {
    id,
    code: null,
    name: id,
    active: true,
    isGroup: false,
    parentId: null,
    hasChildren: false,
    number: null,
    values: {},
    ...over,
  };
}

const FILTER = { inactive: false };

describe('catalog tree model', () => {
  const roots = [
    node('a', {
      isGroup: true,
      hasChildren: true,
      number: '1',
      values: { rootType: 'Asset' },
    }),
    node('b', {
      isGroup: true,
      hasChildren: true,
      number: '2',
      values: { rootType: 'Liability' },
    }),
    node('x', { active: false, number: '9' }),
  ];
  const kids = [
    node('a1', { parentId: 'a', number: '11' }),
    node('a2', { parentId: 'a', number: '12', active: false }),
  ];

  it('lists roots only until a branch is opened, then its loaded children', () => {
    let state = withBranch(EMPTY_TREE, ROOT, { items: roots, hasMore: false });
    expect(flatten(state, FILTER).map((r) => r.key)).toEqual(['a', 'b']);
    state = withOpen(state, ['a'], true);
    expect(flatten(state, FILTER).map((r) => r.kind)).toEqual([
      'node',
      'skeleton',
      'skeleton',
      'skeleton',
      'node',
    ]);
    state = withBranch(state, 'a', { items: kids, hasMore: false });
    expect(flatten(state, FILTER).map((r) => r.key)).toEqual(['a', 'a1', 'b']);
    expect(flatten(state, { inactive: true }).map((r) => r.key)).toEqual([
      'a',
      'a1',
      'a2',
      'b',
      'x',
    ]);
  });

  it('filters roots by root type and orders them by the given root order', () => {
    const state = withBranch(EMPTY_TREE, ROOT, {
      items: roots,
      hasMore: false,
    });
    expect(
      flatten(state, { inactive: false, rootTypes: new Set(['Liability']) }).map(
        (r) => r.key,
      ),
    ).toEqual(['b']);
    expect(
      flatten(state, {
        inactive: false,
        rootOrder: ['Liability', 'Asset'],
      }).map((r) => r.key),
    ).toEqual(['b', 'a']);
  });

  it('shows an error row for a branch that failed and a "more" row when the server has more', () => {
    let state = withBranch(EMPTY_TREE, ROOT, { items: roots, hasMore: true });
    expect(flatten(state, FILTER).at(-1)?.kind).toBe('more');
    state = withOpen(
      withBranch(EMPTY_TREE, ROOT, { items: roots, hasMore: false }),
      ['a'],
      true,
    );
    state = withBranchStatus(state, 'a', 'error');
    expect(flatten(state, FILTER).some((r) => r.kind === 'error')).toBe(true);
  });

  it('appends a next page without duplicating nodes', () => {
    let state = withBranch(EMPTY_TREE, ROOT, {
      items: roots.slice(0, 2),
      hasMore: true,
    });
    state = withBranch(state, ROOT, {
      items: roots.slice(1),
      hasMore: false,
      append: true,
    });
    expect(state.branches.get(ROOT)?.ids).toEqual(['a', 'b', 'x']);
  });

  it('gives one phone level, narrowed by the first digit', () => {
    const state = withBranch(EMPTY_TREE, ROOT, {
      items: roots,
      hasMore: false,
    });
    expect(levelOf(state, ROOT, FILTER).items.map((i) => i.id)).toEqual([
      'a',
      'b',
    ]);
    expect(levelOf(state, ROOT, FILTER, '2').items.map((i) => i.id)).toEqual([
      'b',
    ]);
  });

  it('knows which loaded groups can open and the path to a node', () => {
    let state = withBranch(EMPTY_TREE, ROOT, { items: roots, hasMore: false });
    state = withBranch(state, 'a', { items: kids, hasMore: false });
    expect(expandable(state).sort()).toEqual(['a', 'b']);
    expect(pathOf(state, 'a1')).toEqual(['a', 'a1']);
  });
});
