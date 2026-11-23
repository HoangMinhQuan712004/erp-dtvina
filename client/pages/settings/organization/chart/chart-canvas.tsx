import {
  Panel,
  ReactFlow,
  ReactFlowProvider,
  ViewportPortal,
  useReactFlow,
  useStore,
  useStoreApi,
  type Node,
  type NodeProps,
  type ReactFlowState,
} from '@xyflow/react';
import { useTranslation } from '@nocobase/i18n/client';
import {
  CrosshairIcon,
  MaximizeIcon,
  MinusIcon,
  PlusIcon,
  TriangleAlertIcon,
} from 'lucide-react';
import {
  createContext,
  memo,
  use,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  type ReactElement,
} from 'react';
import { cn } from 'cn';

import { TONE_CLASSES, type IdentityTone } from '#components/tone';
import { Button } from '#components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#components/ui/tooltip';

import '@xyflow/react/dist/style.css';

import type { OrgUnitRow } from '../model.js';
import { CHART_BOX, type ChartLayout } from './layout.js';
import { useSharedMap } from './use-shared.js';

/** Below this zoom a box shows only its name, larger, so the whole tree still reads (mục 5, "Ô đơn vị"). */
export const FAR_ZOOM = 0.55;
export const MIN_ZOOM = 0.15;
export const MAX_ZOOM = 1.6;
export const START_ZOOM = 0.8;

export interface BoxData extends Record<string, unknown> {
  readonly unit: OrgUnitRow;
  readonly tone: IdentityTone;
  readonly total: number;
  readonly childCount: number;
  readonly open: boolean;
  readonly selected: boolean;
  /** Outlined: a search match or a highlighted unit. */
  readonly marked: boolean;
  /** The result ↑ ↓ stands on. */
  readonly current: boolean;
  /** Faded while a search or highlight is on and this box is not one of its results. */
  readonly dim: boolean;
  /** Results inside a folded box, for its corner badge; 0 for none. */
  readonly inside: number;
  /** The badge warns (a highlight) or only counts (a search). */
  readonly insideWarns: boolean;
}

type BoxNode = Node<BoxData, 'unit'>;

const BOX_SIZE = { width: CHART_BOX.width, height: CHART_BOX.height };
const NO_HANDLES: NonNullable<BoxNode['handles']> = [];

/** A request to move the view, with a nonce so asking twice for the same unit moves twice. */
export interface CenterRequest {
  readonly id: string;
  readonly nonce: number;
}

/** Where a box was before its branch opened or folded, so the view can keep it under the finger. */
export interface KeepStill {
  readonly id: string;
  readonly x: number;
  readonly y: number;
}

export interface ChartCanvasProps {
  readonly layout: ChartLayout;
  readonly data: ReadonlyMap<string, BoxData>;
  readonly centerRequest: CenterRequest | null;
  readonly keepStill: KeepStill | null;
  /** Room taken on the right by the floating unit card, so centring leaves the box visible. */
  readonly cardWidth: number;
  readonly minimap: boolean;
  /** 44px zoom buttons for a phone. */
  readonly large: boolean;
  readonly onPick: (unitId: string) => void;
  readonly onToggle: (unitId: string) => void;
  /** ◎: back to the selected unit. */
  readonly onHome: () => void;
  readonly label: string;
}

/**
 * The drawn chart (React Flow): one node per unit at the place `chartLayout` computed, every connector as one SVG path
 * in the viewport, zoom buttons and a minimap. Dragging the ground or a box pans, the wheel pans, Ctrl + wheel and two
 * fingers zoom around the pointer.
 */
export default function ChartCanvas(props: ChartCanvasProps): ReactElement {
  return (
    <ReactFlowProvider>
      <Canvas {...props} />
    </ReactFlowProvider>
  );
}

const zoomOf = (state: ReactFlowState) => state.transform[2];

function Canvas({
  layout,
  data,
  centerRequest,
  keepStill,
  cardWidth,
  minimap,
  large,
  onPick,
  onToggle,
  onHome,
  label,
}: ChartCanvasProps): ReactElement {
  const flow = useReactFlow<BoxNode>();
  const store = useStoreApi<BoxNode>();
  const zoom = useStore(zoomOf);
  const far = zoom < FAR_ZOOM;

  // A node object is kept while its place and data are unchanged, so React Flow draws again only the boxes that moved
  // or changed state (selection, outline, fold).
  const freshNodes = useMemo(() => {
    const next = new Map<string, BoxNode>();
    for (const box of layout.boxes) {
      const boxData = data.get(box.id);
      if (!boxData) continue;
      next.set(box.id, {
        id: box.id,
        type: 'unit',
        position: { x: box.x, y: box.y },
        width: CHART_BOX.width,
        height: CHART_BOX.height,
        // Every box has the same known size and no handles (the links are one drawn path). Saying so keeps React Flow
        // from treating a new node object as unmeasured: it would mount every box, off screen too, to measure it.
        measured: BOX_SIZE,
        handles: NO_HANDLES,
        draggable: false,
        selectable: false,
        connectable: false,
        data: boxData,
      });
    }
    return next;
  }, [data, layout]);
  const sharedNodes = useSharedMap(freshNodes, sameNode);
  const nodes = useMemo(() => [...sharedNodes.values()], [sharedNodes]);

  const viewportFor = useCallback(
    (id: string, zoomLevel: number) => {
      const box = layout.byId.get(id);
      const { width, height } = store.getState();
      if (!box || !width) return null;
      const room = width > 760 ? cardWidth : 0;
      return {
        x: (width - room) / 2 - (box.x + CHART_BOX.width / 2) * zoomLevel,
        // A top-level box sits near the top, its branch below it; any other at 40% of the height.
        y:
          box.depth === 0
            ? 32
            : height * 0.4 - (box.y + CHART_BOX.height / 2) * zoomLevel,
        zoom: zoomLevel,
      };
    },
    [cardWidth, layout, store],
  );

  // Opening or folding a branch keeps the box that was pressed where it was; everything else moves around it. Once
  // per press: a later layout change (a search opening a branch) must not move the view by the old press again.
  const holdStill = useEffectEvent((hold: KeepStill) => {
    const box = layout.byId.get(hold.id);
    if (!box || (box.x === hold.x && box.y === hold.y)) return;
    const view = flow.getViewport();
    void flow.setViewport({
      x: view.x - (box.x - hold.x) * view.zoom,
      y: view.y - (box.y - hold.y) * view.zoom,
      zoom: view.zoom,
    });
  });
  useLayoutEffect(() => {
    if (keepStill) holdStill(keepStill);
  }, [keepStill]);

  // The pane has a size only after its first layout: the first request places the view without a glide, later ones
  // glide. Only a new request moves the view; a layout change alone keeps it.
  const ready = useStore((state) => state.width > 0 && state.height > 0);
  const placedRef = useRef(false);
  const moveTo = useEffectEvent((request: CenterRequest) => {
    const first = !placedRef.current;
    placedRef.current = true;
    const view = viewportFor(
      request.id,
      first ? START_ZOOM : flow.getViewport().zoom,
    );
    if (view)
      void flow.setViewport(view, first ? undefined : { duration: 250 });
  });
  useEffect(() => {
    if (ready && centerRequest) moveTo(centerRequest);
  }, [centerRequest, ready]);

  return (
    <div
      role='group'
      aria-label={label}
      data-far={far || undefined}
      className='group/chart relative h-full min-h-0 w-full bg-muted text-foreground'
    >
      <BoxActions value={{ onPick, onToggle }}>
        <ReactFlow<BoxNode>
          nodes={nodes}
          edges={NO_EDGES}
          nodeTypes={NODE_TYPES}
          defaultViewport={INITIAL_VIEWPORT}
          // Only the boxes in view are in the DOM: at a readable zoom that is a screenful, so opening a big branch
          // or moving the view does not lay out hundreds of boxes off screen (fitted out, all 436 still draw).
          onlyRenderVisibleElements
          minZoom={MIN_ZOOM}
          maxZoom={MAX_ZOOM}
          panOnDrag
          panOnScroll
          zoomOnScroll={false}
          zoomOnPinch
          zoomOnDoubleClick={false}
          nodesDraggable={false}
          nodesConnectable={false}
          nodesFocusable={false}
          edgesFocusable={false}
          elementsSelectable={false}
          deleteKeyCode={null}
          selectionKeyCode={null}
          multiSelectionKeyCode={null}
          onNodeClick={(_event, node) => onPick(node.id)}
          proOptions={{ hideAttribution: true }}
        >
          <ViewportPortal>
            <svg
              aria-hidden
              width={layout.width}
              height={layout.height}
              className='pointer-events-none absolute top-0 left-0 overflow-visible'
            >
              <path
                d={layout.path}
                fill='none'
                strokeWidth={1.25}
                className='stroke-muted-foreground/45'
              />
            </svg>
          </ViewportPortal>
          {minimap ? <Overview layout={layout} data={data} /> : null}
          <ZoomControls large={large} onCenter={onHome} />
        </ReactFlow>
      </BoxActions>
    </div>
  );
}

const NO_EDGES: never[] = [];

function sameNode(before: BoxNode, after: BoxNode): boolean {
  return (
    before.data === after.data &&
    before.position.x === after.position.x &&
    before.position.y === after.position.y
  );
}
const INITIAL_VIEWPORT = { x: 40, y: 30, zoom: START_ZOOM };

const MAP_WIDTH = 200;
const MAP_HEIGHT = 130;

/**
 * The minimap (mục 5, "Di chuyển"): every box drawn as one path per colour rather than an element per box, so it
 * costs the same with 436 boxes as with 14, and the view as a rectangle in the action colour. A press moves the view
 * there.
 */
function Overview({
  layout,
  data,
}: {
  readonly layout: ChartLayout;
  readonly data: ReadonlyMap<string, BoxData>;
}): ReactElement {
  const { t } = useTranslation();
  const flow = useReactFlow();
  const store = useStoreApi();
  const [x, y, zoom] = useStore((state) => state.transform);
  const paneWidth = useStore((state) => state.width);
  const paneHeight = useStore((state) => state.height);
  const scale = Math.min(
    (MAP_WIDTH - 2) / Math.max(1, layout.width),
    (MAP_HEIGHT - 2) / Math.max(1, layout.height),
  );
  const paths = useMemo(() => {
    const byFill = new Map<string, string[]>();
    const w = Math.max(1.5, CHART_BOX.width * scale);
    const h = Math.max(1.5, CHART_BOX.height * scale);
    for (const box of layout.boxes) {
      const boxData = data.get(box.id);
      // CSS variable names, not classes: these fill SVG paths.
      const fill = boxData?.selected
        ? 'var(--primary)'
        : boxData?.marked
          ? 'var(--tone-amber)'
          : `var(--tone-${boxData?.tone ?? 'slate'}-border)`;
      const list = byFill.get(fill) ?? [];
      list.push(
        `M${(box.x * scale + 1).toFixed(1)} ${(box.y * scale + 1).toFixed(1)}h${w.toFixed(1)}v${h.toFixed(1)}h${(-w).toFixed(1)}z`,
      );
      byFill.set(fill, list);
    }
    // The selection and the results last, over the rest.
    return [...byFill].sort(
      ([a], [b]) =>
        Number(!a.includes('-border')) - Number(!b.includes('-border')),
    );
  }, [data, layout, scale]);
  return (
    <Panel position='bottom-left'>
      <svg
        role='img'
        aria-label={t('orgChart.chart.minimap')}
        width={MAP_WIDTH}
        height={MAP_HEIGHT}
        className='block cursor-pointer overflow-hidden rounded-lg border bg-card shadow-sm'
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const pointX = (event.clientX - rect.left - 1) / scale;
          const pointY = (event.clientY - rect.top - 1) / scale;
          const { width, height } = store.getState();
          const current = flow.getViewport();
          void flow.setViewport(
            {
              x: width / 2 - pointX * current.zoom,
              y: height / 2 - pointY * current.zoom,
              zoom: current.zoom,
            },
            { duration: 200 },
          );
        }}
      >
        {paths.map(([fill, parts]) => (
          <path key={fill} d={parts.join('')} fill={fill} />
        ))}
        <rect
          x={(-x / zoom) * scale + 1}
          y={(-y / zoom) * scale + 1}
          width={(paneWidth / zoom) * scale}
          height={(paneHeight / zoom) * scale}
          rx={2}
          strokeWidth={1.5}
          className='fill-primary/10 stroke-primary'
        />
      </svg>
    </Panel>
  );
}

/** Zoom out, the zoom (press for 100%), zoom in, fit, and back to the selected unit (mục 5, "Di chuyển"). */
function ZoomControls({
  large,
  onCenter,
}: {
  readonly large: boolean;
  readonly onCenter: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const flow = useReactFlow();
  const zoom = useStore(zoomOf);
  const size = large ? 'icon-lg' : 'icon-sm';
  const step = (factor: number) =>
    void flow.zoomTo(
      Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, flow.getZoom() * factor)),
      { duration: 150 },
    );
  const items = [
    {
      key: 'out',
      label: t('orgChart.chart.zoomOut'),
      icon: MinusIcon,
      run: () => step(1 / 1.25),
    },
    {
      key: 'in',
      label: t('orgChart.chart.zoomIn'),
      icon: PlusIcon,
      run: () => step(1.25),
    },
    {
      key: 'fit',
      label: t('orgChart.chart.fit'),
      icon: MaximizeIcon,
      run: () =>
        void flow.fitView({
          padding: 0.04,
          maxZoom: 1,
          minZoom: MIN_ZOOM,
          duration: 200,
        }),
    },
    {
      key: 'center',
      label: t('orgChart.chart.center'),
      icon: CrosshairIcon,
      run: onCenter,
    },
  ];
  const button = (item: (typeof items)[number]) => (
    <Tooltip key={item.key}>
      <TooltipTrigger
        render={
          <Button
            variant='ghost'
            size={size}
            aria-label={item.label}
            onClick={item.run}
          />
        }
      >
        <item.icon />
      </TooltipTrigger>
      <TooltipContent side='top'>{item.label}</TooltipContent>
    </Tooltip>
  );
  return (
    <Panel position='bottom-right'>
      <div className='flex items-center gap-1 rounded-lg border bg-card p-1 shadow-sm'>
        {button(items[0])}
        <Button
          variant='ghost'
          size={large ? 'lg' : 'sm'}
          className='min-w-14 tabular-nums'
          aria-label={t('orgChart.chart.zoomReset', {
            zoom: Math.round(zoom * 100),
          })}
          onClick={() => void flow.zoomTo(1, { duration: 150 })}
        >
          {t('orgChart.chart.zoomValue', { zoom: Math.round(zoom * 100) })}
        </Button>
        {items.slice(1).map(button)}
      </div>
    </Panel>
  );
}

// The two handlers a box calls, outside its data so a new handler does not redraw 436 boxes.
const BoxActionsContext = createContext<{
  readonly onPick: (id: string) => void;
  readonly onToggle: (id: string) => void;
}>({ onPick: () => undefined, onToggle: () => undefined });

function BoxActions({
  value,
  children,
}: {
  readonly value: {
    readonly onPick: (id: string) => void;
    readonly onToggle: (id: string) => void;
  };
  readonly children: ReactElement;
}): ReactElement {
  // Handlers read through a ref, so the context value never changes and no box redraws for a new closure.
  const handlersRef = useRef(value);
  useLayoutEffect(() => {
    handlersRef.current = value;
  });
  const stable = useMemo(
    () => ({
      onPick: (id: string) => handlersRef.current.onPick(id),
      onToggle: (id: string) => handlersRef.current.onToggle(id),
    }),
    [],
  );
  return <BoxActionsContext value={stable}>{children}</BoxActionsContext>;
}

/**
 * One unit (mục 5, "Ô đơn vị"), 208×60: its colour tile, name on one line, the head or "Chưa có trưởng" in the warning
 * colour, people in the branch; "+n" on the bottom edge opens its children, "−" folds them. Framed on all four sides;
 * the selected box takes the action ring, a result an amber outline.
 */
const UnitBox = memo(function UnitBox({
  data,
}: NodeProps<BoxNode>): ReactElement {
  const { t } = useTranslation();
  const { onToggle, onPick } = use(BoxActionsContext);
  const {
    unit,
    tone,
    total,
    childCount,
    open,
    selected,
    marked,
    current,
    dim,
    inside,
    insideWarns,
  } = data;
  return (
    <div
      role='button'
      tabIndex={0}
      aria-label={unit.title}
      aria-pressed={selected}
      data-unit={unit.id}
      data-selected={selected || undefined}
      data-marked={marked || undefined}
      data-current={current || undefined}
      title={unit.title}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onPick(unit.id);
        }
      }}
      className={cn(
        'relative flex h-[60px] w-[208px] cursor-pointer flex-col rounded-lg border px-2.5 pt-2 text-card-foreground shadow-xs outline-none',
        'hover:border-primary/45 focus-visible:ring-3 focus-visible:ring-ring/50',
        'group-data-far/chart:justify-center group-data-far/chart:pt-0',
        unit.active ? 'bg-card' : 'bg-muted text-muted-foreground',
        marked && 'border-tone-amber ring-2 ring-tone-amber/70',
        selected && 'ring-2 ring-primary',
        current && 'ring-3 ring-primary shadow-[0_0_0_8px] shadow-primary/20',
        dim && !marked && !current && !selected && 'opacity-40',
      )}
    >
      <span className='flex min-w-0 items-center gap-1.5 text-[13px] font-medium group-data-far/chart:text-[17px]'>
        {/* The block's colour as a plain square: an icon here would add a dozen SVG nodes to each of 436 boxes. */}
        <span
          aria-hidden
          className={cn(
            'size-4 shrink-0 rounded-[4px] border group-data-far/chart:size-6',
            TONE_CLASSES[unit.active ? tone : 'slate'].soft,
            TONE_CLASSES[unit.active ? tone : 'slate'].border,
          )}
        />
        <span className='min-w-0 flex-1 truncate'>{unit.title}</span>
      </span>
      <span className='mt-1.5 flex min-w-0 items-center justify-between gap-2 text-xs text-muted-foreground group-data-far/chart:hidden'>
        <span className='min-w-0 truncate'>
          {unit.head ? (
            unit.head.name
          ) : unit.effective ? (
            <span className='text-(--status-warning)'>
              {t('orgChart.chart.noHead')}
            </span>
          ) : (
            t('orgChart.chart.archived')
          )}
        </span>
        <span className='shrink-0 tabular-nums'>
          {t('orgChart.chart.people', { count: total })}
        </span>
      </span>
      {childCount ? (
        <button
          type='button'
          aria-expanded={open}
          aria-label={
            open
              ? t('orgChart.chart.fold', { unit: unit.title })
              : t('orgChart.chart.unfold', {
                  unit: unit.title,
                  count: childCount,
                })
          }
          onClick={(event) => {
            event.stopPropagation();
            onToggle(unit.id);
          }}
          className={cn(
            'nopan absolute -bottom-[11px] left-1/2 grid h-[22px] min-w-[30px] -translate-x-1/2 place-items-center rounded-md border border-input bg-card px-1.5 text-[11px] text-muted-foreground tabular-nums',
            'hover:border-primary hover:text-primary focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
            'group-data-far/chart:-bottom-[14px] group-data-far/chart:h-7 group-data-far/chart:text-[15px]',
            // A finger needs 44px: an invisible frame around the drawn chip.
            'after:absolute after:-inset-x-2 after:-inset-y-[11px] after:content-[""] pointer-fine:after:hidden',
          )}
        >
          {open ? (
            <MinusIcon className='size-3' aria-hidden />
          ) : (
            t('orgChart.chart.more', { count: childCount })
          )}
        </button>
      ) : null}
      {!open && inside ? (
        <span
          title={t('orgChart.chart.insideHint', { count: inside })}
          className={cn(
            'absolute -top-[9px] -right-[9px] flex h-5 items-center gap-0.5 rounded-md border px-1.5 text-[11px] font-semibold tabular-nums',
            insideWarns
              ? 'border-(--status-warning)/30 bg-(--status-warning-background) text-(--status-warning)'
              : 'border-primary/30 bg-card text-primary',
          )}
        >
          {insideWarns ? (
            <TriangleAlertIcon className='size-3' aria-hidden />
          ) : null}
          {inside}
        </span>
      ) : null}
    </div>
  );
});

const NODE_TYPES = { unit: UnitBox };
