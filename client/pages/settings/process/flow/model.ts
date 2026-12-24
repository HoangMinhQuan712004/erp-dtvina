import {
  indexNodes,
  locate,
  stepsIn,
  type ConditionNode,
  type FlowGraph,
  type FlowIssue,
  type FlowNode,
  type StepNode,
} from '@erp2/approval-graph';
import { useCallback, useMemo, useReducer } from 'react';

/**
 * The editor's state: the diagram being edited and the diagrams before and after it (undo, redo). Every edit is a pure
 * function of the package's `edit.ts` applied to the current diagram; an edit that changes nothing is not a step
 * (docs/design/luong-duyet-dag.md, 5.6). 50 steps are kept.
 */
export interface History {
  readonly now: FlowGraph;
  readonly past: readonly FlowGraph[];
  readonly future: readonly FlowGraph[];
  /**
   * How many times the diagram changed since the page loaded (an edit, an undo, a redo, a discard). The AI's question
   * carries it, so a proposal is placed on the page only when nothing changed by hand since the question
   * (docs/design/luong-duyet-dag.md, 5b.4).
   */
  readonly revision: number;
}

type Action =
  | { readonly type: 'edit'; readonly graph: FlowGraph }
  | { readonly type: 'undo' }
  | { readonly type: 'redo' }
  | { readonly type: 'reset'; readonly graph: FlowGraph };

const KEPT = 50;

export function historyReducer(state: History, action: Action): History {
  switch (action.type) {
    case 'edit':
      if (action.graph === state.now) return state;
      return {
        now: action.graph,
        past: [...state.past, state.now].slice(-KEPT),
        future: [],
        revision: state.revision + 1,
      };
    case 'undo': {
      const last = state.past.at(-1);
      if (!last) return state;
      return {
        now: last,
        past: state.past.slice(0, -1),
        future: [state.now, ...state.future].slice(0, KEPT),
        revision: state.revision + 1,
      };
    }
    case 'redo': {
      const [next, ...rest] = state.future;
      if (!next) return state;
      return {
        now: next,
        past: [...state.past, state.now].slice(-KEPT),
        future: rest,
        revision: state.revision + 1,
      };
    }
    case 'reset':
      return {
        now: action.graph,
        past: [],
        future: [],
        revision: state.revision + 1,
      };
  }
}

export function useHistory(initial: FlowGraph) {
  const [state, dispatch] = useReducer(historyReducer, {
    now: initial,
    past: [],
    future: [],
    revision: 0,
  });
  const edit = useCallback(
    (graph: FlowGraph) => dispatch({ type: 'edit', graph }),
    [],
  );
  const undo = useCallback(() => dispatch({ type: 'undo' }), []);
  const redo = useCallback(() => dispatch({ type: 'redo' }), []);
  const reset = useCallback(
    (graph: FlowGraph) => dispatch({ type: 'reset', graph }),
    [],
  );
  return useMemo(
    () => ({
      graph: state.now,
      revision: state.revision,
      canUndo: state.past.length > 0,
      canRedo: state.future.length > 0,
      edit,
      undo,
      redo,
      reset,
    }),
    [state, edit, undo, redo, reset],
  );
}

/** A step that is still blank has no approver: the editor shows it with an error until one is chosen. */
export const isBlank = (node: FlowNode | undefined): boolean =>
  node?.kind === 'step' && node.who.length === 0;

/** The order of the steps on the main line, for "Bước 3" names and the counts. */
export function stepNumbers(graph: FlowGraph): ReadonlyMap<string, number> {
  const byId = indexNodes(graph);
  const numbers = new Map<string, number>();
  let n = 0;
  const walk = (from: string, stop: string | undefined): void => {
    let current = from;
    for (let guard = 0; guard < 2000 && current !== stop; guard += 1) {
      const node = byId.get(current);
      if (!node) return;
      if (node.kind === 'step') {
        n += 1;
        numbers.set(node.id, n);
      }
      if (node.kind === 'condition' || node.kind === 'parallel') {
        for (const branch of node.branches) walk(branch.next, node.join);
        const join = byId.get(node.join);
        current = join?.kind === 'join' ? join.next : '';
        continue;
      }
      if (node.kind === 'end') return;
      current = node.next;
    }
  };
  walk('start', undefined);
  return numbers;
}

/** The nodes that differ from the saved diagram (a dot on the card, "n thay đổi" in the save bar). */
export function changedSet(
  saved: FlowGraph,
  now: FlowGraph,
): ReadonlySet<string> {
  const before = new Map(
    saved.nodes.map((node) => [node.id, JSON.stringify(node)]),
  );
  const changed = new Set<string>();
  for (const node of now.nodes)
    if (before.get(node.id) !== JSON.stringify(node)) changed.add(node.id);
  for (const id of before.keys())
    if (!now.nodes.some((node) => node.id === id)) changed.add(`-${id}`);
  return changed;
}

/** The issues of a node, errors first. */
export function issuesAt(
  issues: readonly FlowIssue[],
  node: string,
  branch?: string,
): readonly FlowIssue[] {
  return issues
    .filter(
      (issue) =>
        issue.node === node &&
        (branch === undefined || issue.branch === branch),
    )
    .sort((a, b) => (a.level === b.level ? 0 : a.level === 'error' ? -1 : 1));
}

/**
 * What the editor adds to the checker's findings: a step with nobody to approve it (the package refuses to normalise
 * it, so the checker does not see it) is the error "noApprover", which stops the save until someone is chosen.
 */
export function withBlankSteps(
  graph: FlowGraph,
  issues: readonly FlowIssue[],
): readonly FlowIssue[] {
  const known = new Set(
    issues.filter((issue) => issue.code === 'noApprover').map((i) => i.node),
  );
  const extra: FlowIssue[] = graph.nodes
    .filter(
      (node): node is StepNode =>
        node.kind === 'step' && node.who.length === 0 && !known.has(node.id),
    )
    .map((node) => ({
      code: 'noApprover',
      level: 'error',
      node: node.id,
      message: 'A step has nobody to approve it.',
    }));
  return extra.length ? [...extra, ...issues] : issues;
}

export const hasErrors = (issues: readonly FlowIssue[]): boolean =>
  issues.some((issue) => issue.level === 'error');

/** How many steps sit in a node's branch, for "Xoá nhánh (2 bước)". */
export const stepsOf = (graph: FlowGraph, from: string, stop: string): number =>
  stepsIn(graph, from, stop);

/**
 * What a Điều kiện branch with no step says of itself (its name in `Describe['words']`), so it does not read as a gap:
 * nothing to approve at all, or nothing more when a step stands before or after the fork. Null for a branch that has
 * steps or refuses Gửi duyệt.
 */
export function emptyBranch(
  graph: FlowGraph,
  fork: ConditionNode,
  branch: ConditionNode['branches'][number],
): 'noApproval' | 'noStep' | null {
  if (branch.next !== fork.join || branch.end === 'refuse') return null;
  if (locate(graph).before.get(fork.id)?.length) return 'noStep';
  const byId = indexNodes(graph);
  let node = byId.get(fork.join);
  for (let guard = 0; node && node.kind !== 'end' && guard < 200; guard += 1) {
    if (node.kind !== 'join') return 'noStep';
    node = byId.get(node.next);
  }
  return 'noApproval';
}
