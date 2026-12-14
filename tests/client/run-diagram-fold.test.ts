// foldGraph (client/pages/settings/process/run-diagram.tsx): a run's Điều kiện keeps the branch the document took and folds
// the others into one empty branch; a branch the route passed through stays whole.
import type { FlowGraph } from '@erp2/approval-graph';
import { describe, expect, it } from 'vitest';

import { foldGraph } from '../../client/pages/settings/process/run-fold.js';

const step = (id: string, next: string) =>
  ({ id, kind: 'step', who: [], next }) as never;
const graph = {
  schema: 2,
  nodes: [
    { id: 'start', kind: 'start', next: 'c' },
    {
      id: 'c',
      kind: 'condition',
      join: 'j',
      rule: { kind: 'ranges', field: 'total' },
      branches: [
        { key: 'low', active: true, next: 'a' },
        { key: 'mid', active: true, next: 'b' },
        { key: 'high', active: true, next: 'd' },
      ],
    },
    step('a', 'j'),
    step('b', 'j'),
    step('d', 'j'),
    { id: 'j', kind: 'join', of: 'c', next: 'end' },
    { id: 'end', kind: 'end' },
  ],
} as unknown as FlowGraph;

describe('foldGraph', () => {
  it('folds the branches the run did not take into one and drops what only they reached', () => {
    const { graph: out, folded } = foldGraph(graph, [
      'start',
      'c',
      'b',
      'j',
      'end',
    ]);
    expect(folded.get('c')).toBe(2);
    const cond = out.nodes.find((n) => n.id === 'c') as unknown as {
      branches: { key: string; next: string }[];
    };
    expect(cond.branches.map((b) => b.key)).toEqual(['~others', 'mid']);
    expect(cond.branches[0]?.next).toBe('j');
    expect(out.nodes.map((n) => n.id).sort()).toEqual(
      ['b', 'c', 'end', 'j', 'start'].sort(),
    );
  });

  it('keeps every branch the run went through', () => {
    const { graph: out, folded } = foldGraph(graph, [
      'start',
      'c',
      'a',
      'b',
      'd',
      'j',
      'end',
    ]);
    expect(folded.size).toBe(0);
    expect(out).toBe(graph);
  });

  it('keeps the graph whole without a recorded route', () => {
    const { graph: out, folded } = foldGraph(graph, undefined);
    expect(folded.size).toBe(0);
    expect(out).toBe(graph);
  });
});
