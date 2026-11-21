import {
  BaseEdge,
  Handle,
  Panel,
  Position,
  ReactFlow,
  useReactFlow,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import { useTranslation } from '@nocobase/i18n/client';
import {
  Building2Icon,
  ChevronDownIcon,
  ChevronUpIcon,
  ChevronsDownUpIcon,
  ChevronsUpDownIcon,
  MaximizeIcon,
  MinusIcon,
  PlusIcon,
  UsersRoundIcon,
} from 'lucide-react';
import {
  createContext,
  use,
  useMemo,
  useState,
  type ReactElement,
} from 'react';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import { PersonAvatar } from '#components/person-avatar';
import { StatusBadge } from '#components/status-badge';
import { TONE_CLASSES, type IdentityTone } from '#components/tone';
import { Button } from '#components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#components/ui/tooltip';

import '@xyflow/react/dist/style.css';

import {
  CHART_CARD,
  chartLayout,
  totalMembers,
  unitTone,
  type ChartEdge,
  type OrgTree,
  type OrgUnitRow,
} from './model.js';

interface CardData extends Record<string, unknown> {
  readonly unit: OrgUnitRow;
  readonly tone: IdentityTone;
  readonly total: number;
  readonly childCount: number;
  readonly hiddenChildren: number;
}
type CardNode = Node<CardData, 'unit'>;
type ElbowEdge = Edge<{ points: ChartEdge['points'] }, 'elbow'>;

/** What a card needs from the chart without riding in every node's data: the selection and the two handlers. */
const ChartContext = createContext<{
  readonly selected?: string;
  readonly onSelect: (id: string) => void;
  readonly onFold: (id: string, open: boolean) => void;
}>({ onSelect: () => undefined, onFold: () => undefined });

/** The depth below which branches start folded, so a large organisation opens readable (Workday, Frappe HR). */
const OPEN_DEPTH = 1;

/**
 * The organisation chart (Organization redo 2026-11-21): one card per unit — its block's colour as a header band
 * across the full width of a card framed on all four sides, the name and code, the head with their avatar or a
 * "No head" status, people directly and with sub-units, and a toggle that folds the branch. Pan by dragging the
 * ground, zoom with the buttons or a pinch; the wheel scrolls the page, as the lifecycle diagrams do. Picking a card
 * opens the unit beside the chart. The layout is a tidy tree computed in `model.ts`.
 */
export default function OrgChart({
  tree,
  selected,
  onSelect,
  showArchived,
}: {
  readonly tree: OrgTree;
  readonly selected?: string;
  readonly onSelect: (id: string) => void;
  readonly showArchived: boolean;
}): ReactElement {
  const { t } = useTranslation();
  // Start with every branch below the first level folded; a selected unit's chain stays open.
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => {
    const start = new Set<string>();
    const walk = (parent: string, depth: number) => {
      for (const unit of tree.children.get(parent) ?? []) {
        if (depth >= OPEN_DEPTH && (tree.children.get(unit.id) ?? []).length)
          start.add(unit.id);
        walk(unit.id, depth + 1);
      }
    };
    walk('', 0);
    let up = selected ? tree.byId.get(selected)?.parentId : undefined;
    while (up) {
      start.delete(up);
      up = tree.byId.get(up)?.parentId;
    }
    return start;
  });
  const shown = useMemo(
    () => (unit: OrgUnitRow) => showArchived || unit.effective,
    [showArchived],
  );
  const layout = useMemo(
    () => chartLayout(tree, shown, folded),
    [folded, shown, tree],
  );
  const nodes = useMemo(
    () =>
      layout.nodes.map((node): CardNode => {
        const unit = tree.byId.get(node.id) as OrgUnitRow;
        return {
          id: node.id,
          type: 'unit',
          position: { x: node.x, y: node.y },
          width: CHART_CARD.width,
          height: CHART_CARD.height,
          draggable: false,
          selectable: false,
          data: {
            unit,
            tone: unitTone(tree, node.id),
            total: totalMembers(tree, node.id),
            childCount: node.childCount,
            hiddenChildren: node.hiddenChildren,
          },
        };
      }),
    [layout, tree],
  );
  const edges = useMemo(
    () =>
      layout.edges.map((edge): ElbowEdge => ({
        id: edge.id,
        source: edge.source,
        target: edge.target,
        sourceHandle: 'out',
        targetHandle: 'in',
        type: 'elbow',
        selectable: false,
        focusable: false,
        data: { points: edge.points },
      })),
    [layout],
  );
  const context = useMemo(
    () => ({
      selected,
      onSelect,
      onFold: (id: string, open: boolean) =>
        setFolded((current) => {
          const next = new Set(current);
          if (open) next.delete(id);
          else next.add(id);
          return next;
        }),
    }),
    [onSelect, selected],
  );
  const withChildren = useMemo(
    () =>
      [...tree.byId.values()].filter((unit) =>
        (tree.children.get(unit.id) ?? []).some(shown),
      ),
    [shown, tree],
  );

  return (
    <ChartContext value={context}>
      <div
        role='group'
        aria-label={t('org.chart.label')}
        className='relative h-[min(72dvh,760px)] min-h-96 w-full overflow-hidden rounded-lg border bg-muted/30 text-foreground'
      >
        <ReactFlow<CardNode, ElbowEdge>
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          fitView
          // Never open smaller than readable text (about 10px): a wide tree opens centred and is panned, or shown whole
          // with the Fit button.
          fitViewOptions={{ padding: 0.12, minZoom: 0.8, maxZoom: 1 }}
          minZoom={0.2}
          maxZoom={1.5}
          zoomOnScroll={false}
          preventScrolling={false}
          nodesDraggable={false}
          nodesConnectable={false}
          nodesFocusable={false}
          edgesFocusable={false}
          elementsSelectable={false}
          deleteKeyCode={null}
          proOptions={{ hideAttribution: true }}
        >
          <Panel position='top-right'>
            <div className='flex items-center gap-1 rounded-lg border bg-card p-1'>
              <Button
                variant='ghost'
                size='sm'
                onClick={() => setFolded(new Set())}
              >
                <ChevronsUpDownIcon />
                {t('org.tree.expandAll')}
              </Button>
              <Button
                variant='ghost'
                size='sm'
                onClick={() =>
                  setFolded(
                    new Set(
                      withChildren
                        .filter((unit) => unit.parentId !== null)
                        .map((unit) => unit.id),
                    ),
                  )
                }
              >
                <ChevronsDownUpIcon />
                {t('org.tree.collapseAll')}
              </Button>
            </div>
          </Panel>
          <ZoomControls />
        </ReactFlow>
      </div>
    </ChartContext>
  );
}

/** Zoom and fit as the application's own buttons, so they follow the theme in light and dark. */
function ZoomControls(): ReactElement {
  const { t } = useTranslation();
  const flow = useReactFlow();
  const items = [
    {
      key: 'in',
      label: t('org.chart.zoomIn'),
      icon: PlusIcon,
      run: () => void flow.zoomIn(),
    },
    {
      key: 'out',
      label: t('org.chart.zoomOut'),
      icon: MinusIcon,
      run: () => void flow.zoomOut(),
    },
    {
      key: 'fit',
      label: t('org.chart.fit'),
      icon: MaximizeIcon,
      run: () => void flow.fitView({ padding: 0.12, maxZoom: 1 }),
    },
  ];
  return (
    <Panel position='bottom-right'>
      <div className='flex flex-col gap-1 rounded-lg border bg-card p-1'>
        {items.map((item) => (
          <Tooltip key={item.key}>
            <TooltipTrigger
              render={
                <Button
                  variant='ghost'
                  size='icon-sm'
                  aria-label={item.label}
                  onClick={item.run}
                />
              }
            >
              <item.icon />
            </TooltipTrigger>
            <TooltipContent side='left'>{item.label}</TooltipContent>
          </Tooltip>
        ))}
      </div>
    </Panel>
  );
}

function UnitCard({ data }: NodeProps<CardNode>): ReactElement {
  const { t } = useTranslation();
  const { selected, onSelect, onFold } = use(ChartContext);
  const { unit, tone, total, childCount, hiddenChildren } = data;
  const isSelected = selected === unit.id;
  const open = childCount > 0 && hiddenChildren === 0;
  return (
    <div
      data-selected={isSelected || undefined}
      className={cn(
        'flex h-full w-full flex-col overflow-hidden rounded-lg border bg-card text-sm text-card-foreground',
        'data-selected:border-ring data-selected:ring-2 data-selected:ring-ring/50',
        !unit.effective && 'opacity-70',
      )}
    >
      <Handle
        id='in'
        type='target'
        position={Position.Top}
        className='invisible'
        isConnectable={false}
      />
      {/* The block's colour across the whole top of the card: a header area, not a one-side border. */}
      <div
        className={cn(
          'flex h-11 shrink-0 items-center gap-2 px-2.5',
          TONE_CLASSES[tone].soft,
        )}
      >
        <IconTile icon={Building2Icon} tone={tone} size={24} variant='strong' />
        <span className='flex min-w-0 flex-1 flex-col'>
          <Button
            variant='link'
            className='nodrag h-5 max-w-full justify-start truncate p-0 text-left font-semibold text-foreground'
            title={unit.title}
            aria-current={isSelected || undefined}
            onClick={() => onSelect(unit.id)}
          >
            <span className='truncate'>{unit.title}</span>
          </Button>
          <span className='truncate font-mono text-xs leading-4'>
            {unit.id}
          </span>
        </span>
      </div>
      <div className='flex min-h-0 flex-1 items-center gap-2 px-2.5'>
        {unit.head ? (
          <>
            <PersonAvatar
              id={unit.head.id}
              name={unit.head.name}
              size={32}
              decorative
            />
            <span className='flex min-w-0 flex-col'>
              <span className='truncate font-medium'>{unit.head.name}</span>
              <span className='text-xs text-muted-foreground'>
                {t('org.detail.headRole')}
              </span>
            </span>
          </>
        ) : !unit.effective ? (
          <StatusBadge tone='neutral' size='sm'>
            {t('org.status.archived')}
          </StatusBadge>
        ) : (
          <StatusBadge tone='warning' size='sm'>
            {t('org.status.noHead')}
          </StatusBadge>
        )}
      </div>
      <div className='flex h-8 shrink-0 items-center gap-2 border-t px-2.5 text-xs text-muted-foreground'>
        <span
          className='inline-flex items-center gap-1 tabular-nums'
          title={t('org.tree.facts', { direct: unit.memberCount, total })}
        >
          <UsersRoundIcon className='size-3.5' aria-hidden />
          {t('org.detail.childFigures', { direct: unit.memberCount, total })}
        </span>
        {childCount ? (
          <Button
            variant='link'
            size='xs'
            aria-expanded={open}
            className='nodrag ml-auto px-1'
            onClick={() => onFold(unit.id, !open)}
          >
            {t('org.chart.children', { count: childCount })}
            {open ? (
              <ChevronUpIcon className='size-3.5' />
            ) : (
              <ChevronDownIcon className='size-3.5' />
            )}
          </Button>
        ) : null}
      </div>
      <Handle
        id='out'
        type='source'
        position={Position.Bottom}
        className='invisible'
        isConnectable={false}
      />
    </div>
  );
}

function Elbow({ id, data }: EdgeProps<ElbowEdge>): ReactElement {
  const points = data?.points ?? [];
  const path = points
    .map((point, index) => `${index ? 'L' : 'M'}${point.x} ${point.y}`)
    .join(' ');
  return (
    <BaseEdge
      id={id}
      path={path}
      style={{ stroke: 'var(--border)', strokeWidth: 1.5 }}
    />
  );
}

const nodeTypes = { unit: UnitCard };
const edgeTypes = { elbow: Elbow };
