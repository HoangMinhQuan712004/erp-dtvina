import {
  checkFlow,
  isGraph,
  normalizeGraph,
  type CheckFacts,
  type FlowGraph,
  type FlowIssue,
  type FlowNode,
  type StepNode,
} from '@erp2/approval-graph';

import type { DocumentType } from '../documents/registry.js';
import {
  conditionFields,
  type FlowDefinition,
  type FlowLevel,
} from './flow.js';

/**
 * A stored flow version is one of two shapes: the levels of the first shape (schema 1) or a diagram (schema 2,
 * `@erp2/approval-graph`). Code that only knows levels (the suggestions, the old screens) reads `definition`, a
 * flat list of the diagram's steps for a diagram; code that runs or edits a diagram reads `graph`.
 */
export interface StoredFlow {
  readonly definition: FlowDefinition;
  readonly graph?: FlowGraph;
}

/** The diagram's steps in reading order, branches left to right, each as a level of one group. */
export function levelsOfGraph(graph: FlowGraph): FlowLevel[] {
  const byId = new Map<string, FlowNode>(graph.nodes.map((node) => [node.id, node]));
  const out: FlowLevel[] = [];
  const seen = new Set<string>();
  const level = (step: StepNode): FlowLevel => ({
    key: step.id,
    title: step.title,
    conditions: [],
    groups: [
      {
        sources: step.who,
        mode: step.decide,
        ...(step.quorum !== undefined ? { quorum: step.quorum } : {}),
        whenEmpty: step.whenEmpty,
      },
    ],
    returnTo: step.returnTo,
    resubmit: step.resubmit,
    allowAdd: step.allowAdd,
    allowTransfer: step.allowTransfer,
    remindAfterHours: step.remindAfterHours,
    dueAfterHours: step.dueAfterHours,
    onOverdue: step.onOverdue,
    whenEmpty: step.whenEmpty,
  });
  const walk = (from: string, stop: string | undefined) => {
    let current = from;
    for (let guard = 0; guard < 500 && current !== stop; guard += 1) {
      const node = byId.get(current);
      if (!node || node.kind === 'end' || seen.has(node.id)) return;
      seen.add(node.id);
      if (node.kind === 'step') {
        out.push(level(node));
        current = node.next;
      } else if (node.kind === 'condition' || node.kind === 'parallel') {
        for (const branch of node.branches) walk(branch.next, node.join);
        const join = byId.get(node.join);
        current = join && join.kind === 'join' ? join.next : '';
      } else current = node.kind === 'join' ? node.next : (node as { next: string }).next;
    }
  };
  walk('start', undefined);
  return out;
}

/** Reads a stored version back; a stored one was checked when saved, so only the shape is trusted. */
export function parseStored(value: unknown): StoredFlow {
  const parsed: unknown =
    typeof value === 'string' ? (JSON.parse(value) as unknown) : value;
  if (isGraph(parsed))
    return {
      graph: parsed,
      definition: { conditions: [], levels: levelsOfGraph(parsed) },
    };
  const raw =
    parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : {};
  return {
    definition: {
      conditions: Array.isArray(raw.conditions)
        ? (raw.conditions as FlowDefinition['conditions'][number][])
        : [],
      levels: Array.isArray(raw.levels) ? (raw.levels as FlowLevel[]) : [],
    },
  };
}

/** Checks a diagram's shape against the type: what one node can say about itself (`normalizeGraph`). */
export function normalizeDiagram(input: unknown, type: DocumentType): FlowGraph {
  return normalizeGraph(input, {
    fields: conditionFields(type),
    typeKey: type.key,
  });
}

/** Everything `checkFlow` finds in a diagram, for the type's fields and what the server knows (`facts`). */
export function diagramIssues(
  graph: FlowGraph,
  type: DocumentType,
  facts?: CheckFacts,
): FlowIssue[] {
  return checkFlow(graph, {
    fields: conditionFields(type),
    ...(facts ? { facts } : {}),
  });
}

/** An empty flow: a document is approved at once. */
export const EMPTY_GRAPH: FlowGraph = {
  schema: 2,
  nodes: [
    { id: 'start', kind: 'start', next: 'end' },
    { id: 'end', kind: 'end' },
  ],
};

/** What the Luồng duyệt table keeps of a type's flow: no figure about documents. */
export interface FlowSummary {
  readonly active: boolean;
  readonly version: number;
  readonly steps: number;
  readonly summary: {
    /** `none`: no step (documents are approved at once); `chain`: steps in a row; `branched`: the first fork is a Điều kiện or a Song song. */
    readonly kind: 'none' | 'chain' | 'branched';
    /** The step titles of the chain, or of the steps before the first fork. */
    readonly titles: readonly string[];
    /** The field the first Điều kiện splits on, when it splits by ranges. */
    readonly field: string | null;
    /** How many branches the first fork has. */
    readonly branches: number;
  };
  readonly issues: { readonly errors: number; readonly warnings: number };
  readonly savedAt: string | null;
}

export interface ApproverLoad {
  tasks: number;
  steps: { type: string; node: string; title: string }[];
}

/** A flow of the first shape read as a plain chain of steps, for what only needs to count and name them. */
export function graphOfLevels(definition: FlowDefinition | undefined): FlowGraph {
  const levels = definition?.levels ?? [];
  const nodes: FlowNode[] = [];
  const ids = levels.map((level, index) => level.key || `s${index + 1}`);
  nodes.push({ id: 'start', kind: 'start', next: ids[0] ?? 'end' });
  levels.forEach((level, index) =>
    nodes.push({
      id: ids[index]!,
      kind: 'step',
      next: ids[index + 1] ?? 'end',
      title: level.title,
      who: level.groups[0]?.sources ?? [],
      decide: level.groups[0]?.mode ?? 'one',
      whenEmpty: level.whenEmpty,
      remindAfterHours: level.remindAfterHours,
      dueAfterHours: level.dueAfterHours,
      onOverdue: level.onOverdue,
      returnTo: level.returnTo,
      resubmit: level.resubmit,
      allowAdd: level.allowAdd,
      allowTransfer: level.allowTransfer,
    }),
  );
  nodes.push({ id: 'end', kind: 'end' });
  return { schema: 2, nodes };
}

/** Who approves in one line: the steps before the first fork, then what the first fork is. */
export function summaryOf(graph: FlowGraph): FlowSummary['summary'] {
  const byId = new Map<string, FlowNode>(graph.nodes.map((node) => [node.id, node]));
  const titles: string[] = [];
  let current = byId.get('start');
  for (let guard = 0; current && guard < 200; guard += 1) {
    if (current.kind === 'step') titles.push(current.title);
    if (current.kind === 'condition' || current.kind === 'parallel')
      return {
        kind: 'branched',
        titles,
        field:
          current.kind === 'condition' && current.rule.kind === 'ranges'
            ? current.rule.field
            : null,
        branches: current.branches.length,
      };
    if (current.kind === 'end') break;
    current = byId.get((current as { next: string }).next);
  }
  return {
    kind: titles.length ? 'chain' : 'none',
    titles,
    field: null,
    branches: 0,
  };
}
