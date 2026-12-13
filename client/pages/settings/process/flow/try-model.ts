import { routeOf, type FlowGraph } from '@erp2/approval-graph';

/** What "Thử với chứng từ" is asked: the values of the document (a sample's or typed) and the step supposed to reject. */
export interface TryState {
  readonly record: Readonly<Record<string, unknown>>;
  readonly documentId?: string;
  readonly rejectAt: string;
}

export const EMPTY_TRY: TryState = { record: {}, rejectAt: '' };

/** The path a trial takes, for the canvas: the browser runs the package's `routeOf`, the same as the server. */
export function pathOf(graph: FlowGraph, state: TryState): ReadonlySet<string> {
  const plan = routeOf(graph, state.record, () => false);
  return new Set(plan.route.nodes);
}

/** The fields the Điều kiện of the diagram read: one box each. */
export function readFields(graph: FlowGraph): string[] {
  const names = new Set<string>();
  for (const node of graph.nodes) {
    if (node.kind !== 'condition') continue;
    if (node.rule.kind === 'ranges') names.add(node.rule.field);
    else
      for (const branch of node.branches)
        for (const condition of branch.when ?? []) names.add(condition.field);
  }
  return [...names].filter(Boolean);
}
