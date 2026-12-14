import type { Branch, FlowGraph } from '@erp2/approval-graph';

/** The key of the one branch that stands for every branch of a Điều kiện the document did not take. */
export const OTHERS = '~others';

/**
 * The graph a run shows (mock-v2 22): a Điều kiện keeps the branch the document took and folds the others into one
 * empty branch, drawn dimmed and named "2 nhánh khác: không khớp". Nodes only the folded branches reached drop out.
 * Without a recorded route, or when no branch of a node is known to be taken, the node stays whole.
 */
export function foldGraph(
  graph: FlowGraph,
  route: readonly string[] | undefined,
): { graph: FlowGraph; folded: ReadonlyMap<string, number> } {
  const folded = new Map<string, number>();
  if (!route) return { graph, folded };
  const taken = new Set(route);
  const nodes = graph.nodes.map((node) => {
    if (node.kind !== 'condition') return node;
    const took = (branch: Branch): boolean =>
      branch.next !== node.join && taken.has(branch.next);
    const keep = node.branches.filter(took);
    const rest = node.branches.length - keep.length;
    if (!keep.length || rest < 1) return node;
    folded.set(node.id, rest);
    const other: Branch = { key: OTHERS, active: true, next: node.join };
    return {
      ...node,
      // "N nhánh khác" stands where the first folded branch stood (mock-v2 22: above the branch the document took).
      branches: node.branches.flatMap((branch, at) =>
        took(branch)
          ? [branch]
          : at === node.branches.findIndex((item) => !took(item))
            ? [other]
            : [],
      ),
      rule: node.rule,
    };
  });
  if (!folded.size) return { graph, folded };
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const reach = new Set<string>();
  const walk = (id: string): void => {
    if (reach.has(id)) return;
    const node = byId.get(id);
    if (!node) return;
    reach.add(id);
    if ('branches' in node)
      for (const branch of node.branches) walk(branch.next);
    if ('next' in node && typeof node.next === 'string') walk(node.next);
  };
  const start = nodes.find((node) => node.kind === 'start');
  if (start) walk(start.id);
  return {
    graph: { ...graph, nodes: nodes.filter((node) => reach.has(node.id)) },
    folded,
  };
}
