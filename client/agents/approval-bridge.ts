import type { FlowGraph, FlowIssue } from '@erp2/approval-graph';
import { useSyncExternalStore } from 'react';

/**
 * What the flow page lets the AI's tool cards do (docs/design/luong-duyet-dag.md, 5b.4). The cards are drawn in the
 * agent panel, outside the page's React tree, so the page publishes a small description of itself here and the cards read
 * it: which flow it shows, how many times it was edited by hand (`revision`), and three actions, "đặt lên sơ đồ", "hoàn
 * tác" and "thử với các giá trị này". A card never reaches into the page any other way, and only the page that is open
 * (the same flow, the same visit) answers a card.
 */
export interface FlowAiPage {
  /** The document type whose flow is on the page. */
  readonly type: string;
  /** One visit to the page: a diagram proposed for an earlier visit (before a save or a reload) is not placed on this one. */
  readonly visit: string;
  /** How many times the diagram changed since the page loaded (an edit, an undo, a redo, a discard). */
  readonly revision: number;
  /** The diagram being edited, saved or not. */
  readonly graph: FlowGraph;
  /** Whether the person may edit the flow here (`settings:process` `approvalFlows`). */
  readonly canEdit: boolean;
  /** The values "Thử với chứng từ" holds, or null while it is closed. */
  readonly trying: Readonly<Record<string, unknown>> | null;
  /** The sentence of a finding, in the person's language, and the name of a field. */
  readonly issueText: (issue: FlowIssue) => string;
  readonly fieldTitle: (name: string) => string;
  /** Puts a diagram on the page as one edit; the previous one stays one Hoàn tác away. */
  readonly place: (graph: FlowGraph) => void;
  readonly undo: () => void;
  readonly tryWith: (values: Readonly<Record<string, unknown>>) => void;
}

/** A proposal put on the page: the diagram before it and the one it put there, so "Bỏ đề xuất" is exactly one Hoàn tác. */
export interface Placement {
  readonly before: FlowGraph;
  readonly after: FlowGraph;
  readonly visit: string;
  discarded: boolean;
}

let current: FlowAiPage | null = null;
const placements = new Map<string, Placement>();
const listeners = new Set<() => void>();
/** What a card reads: replaced on every change (of the page or of what was placed), so a card draws again. */
export interface FlowBridgeState {
  readonly page: FlowAiPage | null;
  readonly version: number;
}
let state: FlowBridgeState = { page: null, version: 0 };
const emit = (): void => {
  state = { page: current, version: state.version + 1 };
  for (const listener of listeners) listener();
};

/** The page publishes itself while it is open; the returned function takes it down (and forgets what it placed). */
export function publishFlowPage(page: FlowAiPage): void {
  current = page;
  emit();
}
export function retireFlowPage(visit: string): void {
  if (current?.visit !== visit) return;
  current = null;
  for (const [token, placement] of placements)
    if (placement.visit === visit) placements.delete(token);
  emit();
}

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The flow page that is open now, or null (the panel on any other page). */
export function useFlowPage(): FlowAiPage | null {
  return useFlowBridge().page;
}

/** The page and a counter that moves whenever a placement does: read `placementOf` after this. */
export function useFlowBridge(): FlowBridgeState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => state,
  );
}

export function placementOf(token: string): Placement | undefined {
  return placements.get(token);
}

/**
 * Puts a proposal on the page, once per tool call. Returns false when the page is not the one it was meant for, the person
 * may not edit, or this call was placed (or discarded) already.
 */
export function placeProposal(
  token: string,
  type: string,
  graph: FlowGraph,
): boolean {
  const page = current;
  if (!page || page.type !== type || !page.canEdit || placements.has(token))
    return false;
  placements.set(token, {
    before: page.graph,
    after: graph,
    visit: page.visit,
    discarded: false,
  });
  page.place(graph);
  emit();
  return true;
}

/** "Đặt lên sơ đồ (thay các sửa chưa lưu)": the same, a second time and after hand edits; a later proposal replaces it. */
export function forcePlaceProposal(
  token: string,
  type: string,
  graph: FlowGraph,
): boolean {
  placements.delete(token);
  return placeProposal(token, type, graph);
}

/** "Bỏ đề xuất": one Hoàn tác, only while the diagram is still the proposal (an edit after it is undone with Hoàn tác). */
export function discardProposal(token: string): boolean {
  const page = current;
  const placement = placements.get(token);
  if (
    !page ||
    !placement ||
    placement.discarded ||
    page.graph !== placement.after
  )
    return false;
  placement.discarded = true;
  page.undo();
  emit();
  return true;
}

/** Test seam: forget the page and every placement. */
export function resetFlowBridge(): void {
  current = null;
  placements.clear();
  emit();
}
