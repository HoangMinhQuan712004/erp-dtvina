import {
  indexNodes,
  layoutFlow,
  locate,
  placeKey,
  type Branch,
  type ConditionNode,
  type FlowGraph,
  type FlowIssue,
  type Layout,
  type ParallelNode,
  type Place,
  type PlacedNode,
  type StepNode,
} from '@erp2/approval-graph';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  GitBranch,
  Plus,
  Send,
  Split,
  UserCheck,
  XCircle,
} from 'lucide-react';
import {
  memo,
  useCallback,
  useMemo,
  useRef,
  type KeyboardEvent,
  type ReactElement,
} from 'react';

import { Button } from '#components/ui/button';
import { cx } from './cx.js';

import { emptyBranch, issuesAt } from './model.js';
import { forkHeight, SIZES, stepHeight } from './sizes.js';

/**
 * The diagram of a flow (docs/design/luong-duyet-dag.md, 5.2; storage/ui-workflow/vong-3/luong-duyet-ux/mock-v2).
 * Cards and lines are drawn from `layoutFlow` in one pass: absolutely placed cards over one SVG for the lines, no
 * graph library, nothing asynchronous. A card is a `memo` of its own node, so a change repaints the cards it touched.
 * The page scrolls natively (a finger or a wheel) and the zoom is a scale of the whole sheet.
 */

export interface CardWords {
  readonly title: string;
  readonly who: string;
  /** "Từ chối → Người lập"; empty for a step that is not drawn with one. */
  readonly reject: string;
  /** A run's step (Lượt chạy): done is green, waiting amber, stuck red. Absent on the flow page. */
  readonly tone?: 'done' | 'waiting' | 'stuck';
}

export interface Describe {
  readonly step: (node: StepNode, position: number) => CardWords;
  readonly fork: (node: ConditionNode | ParallelNode) => {
    readonly title: string;
    readonly sub: string;
  };
  readonly branch: (
    node: ConditionNode | ParallelNode,
    branch: Branch,
    index: number,
  ) => string;
  readonly words: {
    readonly start: string;
    readonly approved: string;
    readonly posted: string;
    readonly refused: string;
    readonly cancelled: string;
    readonly add: string;
    readonly off: string;
    /** In the middle of a branch with no step: nothing to approve at all, or nothing more. */
    readonly noApproval: string;
    readonly noStep: string;
  };
}

export interface CanvasProps {
  readonly graph: FlowGraph;
  readonly issues: readonly FlowIssue[];
  readonly describe: Describe;
  readonly issueText: (issue: FlowIssue) => string;
  readonly positions: ReadonlyMap<string, number>;
  readonly selected: string | null;
  readonly changed: ReadonlySet<string>;
  /** The nodes of the path a trial document takes; the rest dims. */
  readonly path?: ReadonlySet<string>;
  /** `fork:branch` ids drawn dimmed whatever the path says: the collapsed "2 nhánh khác: không khớp" of a run's diagram. */
  readonly dimBranches?: ReadonlySet<string>;
  /**
   * Compare mode of the Nhật ký tab (docs/design/luong-duyet-dag.md, 5.10): node id (or `fork:branch`) to what changed
   * there since the version compared with. Add is drawn with a green frame, remove with a dashed red one and a line
   * through the words, change with an amber one. Nothing changes when it is absent.
   */
  readonly marks?: ReadonlyMap<string, 'add' | 'remove' | 'change'>;
  /** The step whose rejection path is drawn (hovered, selected or its menu open). */
  readonly rejectOf: string | null;
  readonly zoom: number;
  readonly readOnly: boolean;
  /** A finger: the line "Từ chối →" of a card is a plain line (the menu is in the panel), it would be too small to press. */
  readonly touch?: boolean;
  readonly onSelect: (id: string | null) => void;
  readonly onHover: (id: string | null) => void;
  readonly onAdd: (place: Place, anchor: HTMLElement) => void;
  readonly onMenu: (id: string, anchor: HTMLElement) => void;
  /** The line "Từ chối →" of a card was clicked: the menu of where a rejection goes. */
  readonly onRejectMenu: (id: string, anchor: HTMLElement) => void;
}

interface Point {
  readonly x: number;
  readonly y: number;
}

/** The sheet's lines: each edge of the layout as one elbow, and the point a "+" sits at. */
function drawEdges(
  graph: FlowGraph,
  layout: Layout,
): {
  readonly lines: readonly {
    readonly id: string;
    readonly d: string;
    readonly from: string;
    readonly to: string;
    readonly branch: string | undefined;
  }[];
  readonly plus: readonly {
    readonly place: Place;
    readonly at: Point;
    readonly always: boolean;
  }[];
} {
  const placed = new Map(layout.nodes.map((node) => [node.id, node]));
  const slots = new Map(
    layout.slots.map((slot) => [`${slot.fork}:${slot.branch}`, slot]),
  );
  const byId = indexNodes(graph);
  const lines: {
    id: string;
    d: string;
    from: string;
    to: string;
    branch: string | undefined;
  }[] = [];
  const plus: { place: Place; at: Point; always: boolean }[] = [];
  const centre = (node: PlacedNode): number => node.x + node.width / 2;
  for (const edge of layout.edges) {
    const from = placed.get(edge.from);
    const to = placed.get(edge.to);
    if (!from || !to) continue;
    const fromNode = byId.get(edge.from)!;
    const toNode = byId.get(edge.to)!;
    const isFork =
      fromNode.kind === 'condition' || fromNode.kind === 'parallel';
    const slot = edge.branch
      ? slots.get(`${edge.from}:${edge.branch}`)
      : undefined;
    const x1 = centre(from);
    const y1 = from.y + from.height;
    const x2 = toNode.kind === 'join' ? (slot?.cx ?? x1) : centre(to);
    const y2 = to.y;
    // A step goes straight down into the bar of its join; an empty branch keeps its own column.
    const xs =
      !isFork && fromNode.kind !== 'join' && toNode.kind === 'join' ? x1 : x2;
    const mid = isFork ? y1 + SIZES.forkGap / 2 - 6 : (y1 + y2) / 2;
    const d =
      xs === x1 ? `M${x1} ${y1}V${y2}` : `M${x1} ${y1}V${mid}H${xs}V${y2}`;
    lines.push({
      id: edge.id,
      d,
      from: edge.from,
      to: edge.to,
      branch: edge.branch,
    });
    const place: Place = isFork
      ? { from: edge.from, branch: edge.branch! }
      : { from: edge.from };
    if (toNode.kind === 'join' && fromNode.kind !== 'join' && !isFork) {
      plus.push({ place, at: { x: xs, y: y2 - SIZES.gap / 2 }, always: true });
    } else {
      const ownBranch = isFork && slot;
      plus.push({
        place,
        at: {
          x: xs,
          y: ownBranch ? y2 - 14 : y2 - SIZES.gap / 2,
        },
        // A branch's head and the end of the flow always show their "+": they are where a new thing goes.
        always: toNode.kind === 'join' || toNode.kind === 'end',
      });
    }
  }
  return { lines, plus };
}

/** Where "Bị từ chối" sits to the right of the centre of the end, and how wide it is (the sheet grows to fit it). */
const END_REFUSED_AT = 96;
const END_REFUSED_WIDTH = 140;
/** The box of "Người lập gửi duyệt", centred on the start: the dashed arrow of a rejection ends at its left edge. */
const START_WIDTH = 148;
const AIR = 12;

interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const hits = (
  box: Box,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): boolean =>
  Math.max(x1, x2) > box.x - AIR &&
  Math.min(x1, x2) < box.x + box.w + AIR &&
  Math.max(y1, y2) > box.y - AIR &&
  Math.min(y1, y2) < box.y + box.h + AIR;

/**
 * The dashed path of a rejection (mock 06, 13, 26): out of the card's left edge, along a vertical lane that no other
 * card is within 12px of, and into the left edge of the target (the start, a step), or from below into "Bị từ chối".
 */
function rejectPath(
  nodes: readonly PlacedNode[],
  from: PlacedNode,
  to: PlacedNode,
  kind: 'start' | 'card' | 'end',
): string {
  const boxes: { id: string; box: Box }[] = [];
  for (const node of nodes) {
    if (node.kind === 'join') continue;
    const cx = node.x + node.width / 2;
    boxes.push({
      id: node.id,
      box:
        node.kind === 'start'
          ? {
              x: cx - START_WIDTH / 2,
              y: node.y,
              w: START_WIDTH,
              h: node.height,
            }
          : node.kind === 'end'
            ? {
                x: cx - 68,
                y: node.y,
                w: END_REFUSED_AT + END_REFUSED_WIDTH + 68,
                h: 40,
              }
            : { x: node.x, y: node.y, w: node.width, h: node.height },
    });
  }
  const others = boxes.filter(
    (item) => item.id !== from.id && item.id !== to.id,
  );
  const y1 = from.y + from.height / 2;
  const startBox = boxes.find((item) => item.id === to.id)!.box;
  const endX = to.x + to.width / 2;
  const x2 =
    kind === 'start'
      ? startBox.x - 6
      : kind === 'end'
        ? endX + END_REFUSED_AT + 8
        : to.x - 2;
  const y2 =
    kind === 'end'
      ? to.y + 52
      : to.y + (kind === 'start' ? to.height / 2 : Math.min(to.height / 2, 40));
  const lanes = new Set<number>([
    Math.min(...boxes.map((item) => item.box.x)) - 16,
  ]);
  for (const item of boxes) {
    lanes.add(item.box.x - 16);
    lanes.add(item.box.x + item.box.w + 16);
  }
  const free = (lane: number): boolean =>
    others.every(
      (item) =>
        !hits(item.box, lane, y1, lane, y2) &&
        !hits(
          item.box,
          Math.min(lane, from.x),
          y1,
          Math.max(lane, from.x),
          y1,
        ) &&
        (kind === 'end'
          ? true
          : !hits(item.box, Math.min(lane, x2), y2, Math.max(lane, x2), y2)),
    );
  const wanted = [...lanes]
    .filter(
      (lane) => lane <= from.x - AIR && (kind === 'end' || lane <= x2 - AIR),
    )
    .sort((a, b) => b - a);
  const lane = wanted.find(free) ?? wanted.at(-1) ?? from.x - 16;
  return kind === 'end'
    ? `M${from.x} ${y1}H${lane}V${y2}H${x2}V${to.y + 30}`
    : `M${from.x} ${y1}H${lane}V${y2}H${x2}`;
}

export const Canvas = memo(function Canvas(props: CanvasProps): ReactElement {
  const { graph, describe, zoom } = props;
  const byId = useMemo(() => indexNodes(graph), [graph]);
  // What each step card says. A finding that blocks saving replaces the line of who approves (mock 13), so the card
  // that has one is measured with its words.
  const cards = useMemo(() => {
    const out = new Map<string, { words: CardWords; error: boolean }>();
    for (const node of graph.nodes) {
      if (node.kind !== 'step') continue;
      const words = describe.step(node, props.positions.get(node.id) ?? 0);
      const found = issuesAt(props.issues, node.id).find(
        (issue) => issue.level === 'error',
      );
      out.set(
        node.id,
        found
          ? { words: { ...words, who: props.issueText(found) }, error: true }
          : { words, error: false },
      );
    }
    return out;
  }, [graph, describe, props.positions, props.issues, props.issueText]);
  const layout = useMemo(
    () =>
      layoutFlow(graph, {
        nodeWidth: SIZES.node,
        stepHeight: SIZES.step,
        forkHeight: SIZES.fork,
        forkGap: SIZES.forkGap,
        joinGap: SIZES.gap,
        gapY: SIZES.gap,
        gapX: 32,
        labelHeight: SIZES.label,
        heightFor: (node) =>
          node.kind === 'step'
            ? stepHeight(cards.get(node.id)?.words ?? describe.step(node, 0))
            : node.kind === 'condition' || node.kind === 'parallel'
              ? forkHeight(describe.fork(node))
              : undefined,
      }),
    [graph, cards, describe],
  );
  const { lines, plus } = useMemo(
    () => drawEdges(graph, layout),
    [graph, layout],
  );
  const where = useMemo(() => locate(graph), [graph]);
  const placed = useMemo(
    () => new Map(layout.nodes.map((node) => [node.id, node])),
    [layout],
  );
  const pad = 24;
  const extra = 56; // the second line under "Bị từ chối" and the way a rejection to the end comes in from below.
  const endAt = layout.nodes.find((node) => node.kind === 'end');
  const endCx = endAt ? endAt.x + endAt.width / 2 : layout.width / 2;
  const width = Math.max(
    layout.width + pad * 2,
    endCx + END_REFUSED_AT + END_REFUSED_WIDTH + pad * 2,
  );
  const height = layout.height + pad * 2 + extra;
  const root = useRef<HTMLDivElement>(null);

  // The rejection path of one step, drawn dashed from its left edge, down a lane no card stands in, to where it goes.
  const reject = useMemo(() => {
    const id = props.rejectOf;
    const node = id ? byId.get(id) : undefined;
    const from = id ? placed.get(id) : undefined;
    if (node?.kind !== 'step' || !from) return null;
    let target: string | undefined;
    if (node.returnTo === 'submitter') target = 'start';
    else if (node.returnTo === 'end') target = 'end';
    else if (node.returnTo === 'previous')
      target = where.above.get(node.id) ?? 'start';
    else if (node.returnTo === 'step') target = node.returnStep;
    const to = target ? placed.get(target) : undefined;
    if (!to) return null;
    return rejectPath(
      layout.nodes,
      from,
      to,
      target === 'start' ? 'start' : target === 'end' ? 'end' : 'card',
    );
  }, [props.rejectOf, byId, placed, where, layout]);

  const order = useMemo(
    () =>
      [...layout.nodes]
        .filter((node) => node.kind !== 'join')
        .sort((a, b) => a.y - b.y || a.x - b.x),
    [layout],
  );
  const move = useCallback(
    (event: KeyboardEvent<HTMLElement>, id: string) => {
      const at = order.findIndex((node) => node.id === id);
      const here = order[at];
      if (!here) return;
      let next: PlacedNode | undefined;
      if (event.key === 'ArrowDown') next = order[at + 1];
      else if (event.key === 'ArrowUp') next = order[at - 1];
      else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        const sign = event.key === 'ArrowLeft' ? -1 : 1;
        next = order
          .filter((node) => (node.x - here.x) * sign > 0)
          .sort(
            (a, b) =>
              Math.abs(a.y - here.y) - Math.abs(b.y - here.y) ||
              Math.abs(a.x - here.x) - Math.abs(b.x - here.x),
          )[0];
      } else return;
      if (!next) return;
      event.preventDefault();
      root.current
        ?.querySelector<HTMLElement>(`[data-node-id="${next.id}"]`)
        ?.focus();
    },
    [order],
  );

  const dim = Boolean(props.path);
  const on = (id: string): boolean => !props.path || props.path.has(id);

  return (
    <div
      style={{ width: width * zoom, height: height * zoom }}
      className='relative mx-auto shrink-0'
    >
      <div
        ref={root}
        data-flow-sheet=''
        style={{
          width,
          height,
          transform: `scale(${zoom})`,
          transformOrigin: '0 0',
        }}
        className='absolute left-0 top-0'
        onPointerDown={(event) => {
          if (event.target === event.currentTarget) props.onSelect(null);
        }}
      >
        <svg
          width={width}
          height={height}
          className='pointer-events-none absolute left-0 top-0 overflow-visible'
          aria-hidden='true'
        >
          <defs>
            <marker
              id='flow-reject-arrow'
              viewBox='0 0 10 10'
              refX='9'
              refY='5'
              markerWidth='8'
              markerHeight='8'
              orient='auto'
            >
              <path d='M0 0L10 5L0 10z' className='fill-destructive' />
            </marker>
          </defs>
          <g transform={`translate(${pad} ${pad})`} fill='none'>
            {lines.map((line) => {
              const lit =
                !dim ||
                (props.path?.has(line.from) &&
                  props.path.has(line.to) &&
                  !props.dimBranches?.has(`${line.from}:${line.branch}`));
              return (
                <path
                  key={line.id}
                  d={line.d}
                  strokeWidth={dim && lit ? 2 : 1.5}
                  strokeLinejoin='round'
                  className={cx(
                    dim && lit ? 'stroke-primary' : 'stroke-border',
                    dim && !lit && 'opacity-50',
                  )}
                />
              );
            })}
            {reject ? (
              <path
                d={reject}
                strokeWidth={1.5}
                strokeDasharray='5 4'
                className='stroke-destructive'
                markerEnd='url(#flow-reject-arrow)'
              />
            ) : null}
          </g>
        </svg>
        <div className='absolute' style={{ left: pad, top: pad }}>
          {layout.nodes.map((node) => {
            const source = byId.get(node.id)!;
            if (source.kind === 'join')
              return (
                <div
                  key={node.id}
                  aria-hidden='true'
                  className={cx(
                    'absolute h-0.5 rounded-full bg-border',
                    dim && on(node.id) && 'bg-primary',
                  )}
                  style={{ left: node.x, top: node.y - 1, width: node.width }}
                />
              );
            if (source.kind === 'start')
              return (
                <div
                  key={node.id}
                  className='absolute flex items-center justify-center gap-1.5 text-12 text-muted-foreground'
                  style={{
                    left: node.x + node.width / 2 - START_WIDTH / 2,
                    top: node.y,
                    width: START_WIDTH,
                    height: node.height,
                  }}
                >
                  <Send aria-hidden='true' className='size-3.5' />
                  {describe.words.start}
                </div>
              );
            if (source.kind === 'end')
              return (
                <EndMarks
                  key={node.id}
                  words={describe.words}
                  left={node.x + node.width / 2}
                  top={node.y}
                />
              );
            const found = issuesAt(props.issues, node.id);
            if (source.kind === 'step')
              return (
                <StepCard
                  key={node.id}
                  node={source}
                  at={node}
                  words={cards.get(node.id)!.words}
                  error={cards.get(node.id)!.error}
                  selected={props.selected === node.id}
                  changed={props.changed.has(node.id)}
                  {...markOf(props.marks, node.id)}
                  dimmed={dim && !on(node.id)}
                  readOnly={props.readOnly || Boolean(props.touch)}
                  onSelect={props.onSelect}
                  onHover={props.onHover}
                  onMenu={props.onMenu}
                  onRejectMenu={props.onRejectMenu}
                  onKey={move}
                />
              );
            return (
              <ForkCard
                key={node.id}
                node={source}
                at={node}
                words={describe.fork(source)}
                error={found.some((issue) => issue.level === 'error')}
                selected={props.selected === node.id}
                changed={props.changed.has(node.id)}
                {...markOf(props.marks, node.id)}
                dimmed={dim && !on(node.id)}
                readOnly={props.readOnly}
                onSelect={props.onSelect}
                onMenu={props.onMenu}
                onKey={move}
              />
            );
          })}
          {layout.slots.map((slot) => {
            const fork = byId.get(slot.fork);
            if (fork?.kind !== 'condition' && fork?.kind !== 'parallel')
              return null;
            const index = fork.branches.findIndex(
              (branch) => branch.key === slot.branch,
            );
            const branch = fork.branches[index];
            const id = `${slot.fork}:${slot.branch}`;
            const found = issuesAt(props.issues, slot.fork, slot.branch);
            const bad = found.some((issue) => issue.level === 'error');
            const name = describe.branch(fork, branch, index);
            return (
              <button
                key={id}
                type='button'
                data-node-id={id}
                data-branch=''
                {...(props.marks?.has(id)
                  ? { 'data-mark': props.marks.get(id) }
                  : {})}
                onClick={() => props.onSelect(id)}
                onKeyDown={(event) => move(event, id)}
                className={cx(
                  'absolute flex w-max max-w-[264px] -translate-x-1/2 -translate-y-1/2 items-center gap-1 bg-background px-1.5 text-center text-12 leading-6 outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11',
                  props.selected === id
                    ? 'font-medium text-primary'
                    : bad
                      ? 'font-medium text-destructive'
                      : 'text-foreground',
                  !branch.active && 'line-through opacity-60',
                  props.marks?.get(id) === 'add' && 'text-(--status-success)',
                  props.marks?.get(id) === 'remove' &&
                    'text-destructive line-through',
                  props.marks?.get(id) === 'change' &&
                    'text-(--status-warning)',
                  ((dim && !on(slot.fork)) || props.dimBranches?.has(id)) &&
                    'opacity-40',
                )}
                style={{
                  left: slot.cx,
                  top: slot.y - SIZES.forkGap + 8 + 12,
                }}
              >
                {bad ? (
                  <AlertCircle aria-hidden='true' className='size-3.5' />
                ) : null}
                {name}
                {branch.active ? '' : ` (${describe.words.off})`}
              </button>
            );
          })}
          {layout.slots.map((slot) => {
            // A Điều kiện branch with no step says so in its middle, so it does not read as a gap in the diagram.
            const fork = byId.get(slot.fork);
            if (fork?.kind !== 'condition') return null;
            const branch = fork.branches.find(
              (item) => item.key === slot.branch,
            );
            const join = placed.get(fork.join);
            const empty = branch ? emptyBranch(graph, fork, branch) : null;
            // With every branch empty there is no room between the names and the bar.
            if (!empty || !join || join.y - slot.y < 56) return null;
            // A run's collapsed "2 nhánh khác: không khớp" stands for several branches: it says nothing of them.
            if (props.dimBranches?.has(`${slot.fork}:${slot.branch}`))
              return null;
            return (
              <span
                key={`empty:${slot.fork}:${slot.branch}`}
                data-empty-branch=''
                className={cx(
                  'pointer-events-none absolute w-max max-w-[264px] -translate-x-1/2 -translate-y-1/2 rounded-md border border-dashed bg-background px-2.5 py-1 text-center text-12 text-muted-foreground',
                  dim && !on(slot.fork) && 'opacity-40',
                )}
                style={{ left: slot.cx, top: (slot.y + join.y) / 2 - 12 }}
              >
                {describe.words[empty]}
              </span>
            );
          })}
          {props.readOnly
            ? null
            : plus.map((item) => (
                <PlusButton
                  key={placeKey(item.place)}
                  place={item.place}
                  at={item.at}
                  always={item.always}
                  label={describe.words.add}
                  onAdd={props.onAdd}
                />
              ))}
        </div>
      </div>
    </div>
  );
});

const PlusButton = memo(function PlusButton({
  place,
  at,
  always,
  label,
  onAdd,
}: {
  readonly place: Place;
  readonly at: Point;
  readonly always: boolean;
  readonly label: string;
  readonly onAdd: (place: Place, anchor: HTMLElement) => void;
}): ReactElement {
  return (
    <div
      className='group/plus absolute flex -translate-x-1/2 -translate-y-1/2 items-center justify-center'
      style={{ left: at.x, top: at.y, width: 48, height: SIZES.gap }}
    >
      <Button
        type='button'
        size='icon-xs'
        variant='outline'
        aria-label={label}
        data-plus=''
        className={cx(
          'relative bg-card transition-opacity pointer-coarse:size-6 pointer-coarse:min-h-0 pointer-coarse:min-w-0 after:absolute after:-inset-3 after:content-[""]',
          !always &&
            'opacity-0 focus-visible:opacity-100 group-hover/plus:opacity-100 [@media(hover:none)]:opacity-100',
        )}
        onClick={(event) => onAdd(place, event.currentTarget)}
      >
        <Plus aria-hidden='true' />
      </Button>
    </div>
  );
});

interface CardBase {
  readonly at: PlacedNode;
  readonly error: boolean;
  readonly selected: boolean;
  readonly changed: boolean;
  /** Compare mode: what changed on this card since the version compared with. */
  readonly mark?: 'add' | 'remove' | 'change';
  readonly dimmed: boolean;
  readonly readOnly: boolean;
  readonly onSelect: (id: string | null) => void;
  readonly onMenu: (id: string, anchor: HTMLElement) => void;
  readonly onKey: (event: KeyboardEvent<HTMLElement>, id: string) => void;
}

/** A card has the colour of its state: red for what blocks saving, blue for what changed since the last save (mock 13, 15). */
const frame = (card: CardBase): string =>
  cx(
    'absolute grid cursor-pointer content-center gap-0.5 rounded-lg border bg-card px-3 py-2 text-left leading-4 outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-ring',
    card.changed && !card.error && 'border-primary',
    card.mark === 'add' && 'border-2 border-(--status-success)',
    card.mark === 'remove' &&
      'border-2 border-dashed border-destructive line-through',
    card.mark === 'change' && 'border-2 border-(--status-warning)',
    card.error && 'border-destructive',
    card.selected && 'shadow-sm',
    card.selected && !card.error && 'border-foreground/60',
    card.dimmed && 'opacity-40',
  );

/** The props of a card for its compare mark (none while the diagram is not compared). */
const markOf = (
  marks: CanvasProps['marks'],
  id: string,
): { readonly mark?: 'add' | 'remove' | 'change' } => {
  const mark = marks?.get(id);
  return mark ? { mark } : {};
};

const StepCard = memo(function StepCard(
  props: CardBase & {
    readonly node: StepNode;
    readonly words: CardWords;
    readonly onHover: (id: string | null) => void;
    readonly onRejectMenu: (id: string, anchor: HTMLElement) => void;
  },
): ReactElement {
  const { node, at, words } = props;
  return (
    <div
      role='button'
      tabIndex={0}
      data-node-id={node.id}
      data-kind='step'
      {...(props.mark ? { 'data-mark': props.mark } : {})}
      aria-pressed={props.selected}
      className={cx(
        frame(props),
        words.tone === 'waiting' &&
          'border-(--status-warning) ring-1 ring-(--status-warning)/40',
        words.tone === 'stuck' && 'border-destructive',
      )}
      style={{ left: at.x, top: at.y, width: at.width, height: at.height }}
      onClick={() => props.onSelect(node.id)}
      onPointerEnter={() => props.onHover(node.id)}
      onPointerLeave={() => props.onHover(null)}
      onFocus={() => props.onHover(node.id)}
      onBlur={() => props.onHover(null)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          props.onSelect(node.id);
        } else props.onKey(event, node.id);
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        props.onMenu(node.id, event.currentTarget);
      }}
    >
      <span className='flex min-w-0 items-start gap-2 text-14 font-semibold leading-5'>
        <UserCheck
          aria-hidden='true'
          className='mt-0.5 size-4 shrink-0 text-primary'
        />
        <span className='min-w-0 break-words'>{words.title}</span>
      </span>
      <span
        className={cx(
          'flex items-start gap-1 text-12 leading-4',
          props.error || words.tone === 'stuck'
            ? 'font-medium text-destructive'
            : words.tone === 'waiting'
              ? 'font-medium text-(--status-warning)'
              : words.tone === 'done'
                ? 'font-medium text-(--status-success)'
                : 'text-muted-foreground',
        )}
      >
        {props.error ? (
          <AlertCircle
            aria-hidden='true'
            className='mt-0.5 size-3.5 shrink-0'
          />
        ) : null}
        <span
          className={cx('min-w-0 break-words', !props.error && 'line-clamp-2')}
          title={words.who}
        >
          {words.who}
        </span>
      </span>
      {words.reject ? (
        props.readOnly ? (
          <span className='text-12 leading-4 text-destructive'>
            {words.reject}
          </span>
        ) : (
          <button
            type='button'
            data-reject-line=''
            className='-mx-1 w-fit max-w-full rounded px-1 text-left text-12 leading-4 text-destructive outline-none hover:bg-destructive/10 focus-visible:ring-2 focus-visible:ring-ring'
            onClick={(event) => {
              event.stopPropagation();
              props.onRejectMenu(node.id, event.currentTarget);
            }}
            onKeyDown={(event) => event.stopPropagation()}
          >
            {words.reject}
          </button>
        )
      ) : null}
    </div>
  );
});

const ForkCard = memo(function ForkCard(
  props: CardBase & {
    readonly node: ConditionNode | ParallelNode;
    readonly words: { readonly title: string; readonly sub: string };
  },
): ReactElement {
  const { node, at, words } = props;
  const Icon = node.kind === 'condition' ? GitBranch : Split;
  return (
    <div
      role='button'
      tabIndex={0}
      data-node-id={node.id}
      data-kind={node.kind}
      {...(props.mark ? { 'data-mark': props.mark } : {})}
      aria-pressed={props.selected}
      className={frame(props)}
      style={{ left: at.x, top: at.y, width: at.width, height: at.height }}
      onClick={() => props.onSelect(node.id)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          props.onSelect(node.id);
        } else props.onKey(event, node.id);
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        props.onMenu(node.id, event.currentTarget);
      }}
    >
      <span className='flex min-w-0 items-start gap-2 text-14 font-semibold leading-5'>
        <Icon
          aria-hidden='true'
          className='mt-0.5 size-4 shrink-0 text-primary'
        />
        <span className='min-w-0 break-words'>{words.title}</span>
      </span>
      <span className='pl-6 text-12 leading-4 text-muted-foreground'>
        {words.sub}
      </span>
    </div>
  );
});

/**
 * The two ends of a flow (mock 06): "Đã duyệt → Ghi sổ" under the last step, and beside it "Bị từ chối" with what
 * happens to the document. Plain words with a small mark, no frame. `left` is the centre of the diagram.
 */
export function EndMarks({
  words,
  left,
  top,
}: {
  readonly words: Describe['words'];
  readonly left: number;
  readonly top: number;
}): ReactElement {
  return (
    <>
      <div
        className='absolute flex items-center gap-1.5 whitespace-nowrap text-12 text-muted-foreground'
        style={{ left: left - 68, top, width: 136, height: SIZES.label }}
      >
        <CheckCircle2 aria-hidden='true' className='size-3.5 shrink-0' />
        {words.approved}
        <ArrowRight aria-hidden='true' className='size-3.5 shrink-0' />
        {words.posted}
      </div>
      <div
        className='absolute grid text-12 leading-4 text-muted-foreground'
        style={{ left: left + END_REFUSED_AT, top, width: END_REFUSED_WIDTH }}
      >
        <span className='flex items-center gap-1.5 leading-6'>
          <XCircle
            aria-hidden='true'
            className='size-3.5 shrink-0 text-destructive'
          />
          {words.refused}
        </span>
        <span className='pl-5'>{words.cancelled}</span>
      </div>
    </>
  );
}
