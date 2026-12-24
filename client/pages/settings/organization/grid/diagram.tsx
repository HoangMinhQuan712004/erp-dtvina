/**
 * "Sơ đồ" (mocks `mau-to-chuc-5/sd2-*`): the company as a chart of equal white cards on a dotted ground. The head of the
 * board and the deputy stand on one blue card at the top; departments without teams are one column on the left, the
 * others are columns of their own, a department with grandchildren spreads its units into columns side by side. The
 * lines are an SVG measured from the cards where they really stand, so folding, resizing or new data redraws them.
 * A phone and a tablet under 768px get the same tree as vertical rows (no zoom, no drag).
 *
 * The view (zoom 50–150 %, drag, Ctrl + wheel) is a transform on one layer; a card is a button that opens its unit.
 */
import { useTranslation } from '@nocobase/i18n/client';
import {
  Building2Icon,
  ChevronRightIcon,
  ChevronUpIcon,
  MaximizeIcon,
  MinusIcon,
  PlusIcon,
  UserRoundXIcon,
  UsersIcon,
} from 'lucide-react';
import { createPortal, flushSync } from 'react-dom';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from 'react';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import { useMediaQuery } from '#components/list-detail';
import { PersonAvatar } from '#components/person-avatar';
import { Button } from '#components/ui/button';

import { useBrand } from '../../../../lib/brand-theme.js';
import { companyTop, fold, unitsUnder, type GridUnit } from './data.js';
import {
  branchPeople,
  iconOfUnit,
  toneOfUnit,
  useOrgScreen,
  useSeatWords,
} from './model.js';

const TOP_ID = '__top';
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 1.5;
/** The smallest zoom the chart opens at by itself. */
const OPEN_ZOOM = 0.6;
const PAD = 16;
/** Where the top card stands from the frame's upper edge. */
const TOP_GAP = 20;
/** How far in from the frame's sides the floating bars reach: a top card closer than this goes below them. */
const BARS = 290;

type Kind = 'phong' | 'xuong' | 'to';

interface ChartNode {
  readonly unit: GridUnit;
  readonly kids: ChartNode[];
  readonly kind: Kind;
  readonly people: number;
  /** Columns it takes side by side: a column of teams is one. */
  readonly cols: number;
}

interface Chart {
  /** The unit the top card shows, when there is one. */
  readonly top: GridUnit | null;
  readonly leaves: ChartNode[];
  readonly blocks: ChartNode[];
  readonly all: ChartNode[];
}

/** A unit's name on the chart: "Phòng" dropped, unless what is left reads as a common word ("Phòng màu"). */
function short(title: string): string {
  const rest = title.replace(/^Phòng\s+/u, '');
  return rest === title || rest[0] === rest[0]?.toLowerCase() ? title : rest;
}

const modeOf = (node: ChartNode): 'none' | 'v' | 'h' =>
  !node.kids.length
    ? 'none'
    : node.kids.every((kid) => !kid.kids.length)
      ? 'v'
      : 'h';

/** The board of directors: a top unit with no unit under it, found by its name. */
const isBoard = (title: string) =>
  /giam doc|director|board|lanh dao/u.test(fold(title));

function useChart(): Chart {
  const { grid, draft } = useOrgScreen();
  return useMemo(() => {
    // The structure follows what is waiting in the bar, as the tree on the left does.
    const units = grid.units.map((unit) => ({
      ...unit,
      parentId: draft.units.get(unit.id)?.parent ?? null,
    }));
    const members = (id: string) => [...(draft.units.get(id)?.members ?? [])];
    const build = (unit: GridUnit, depth: number): ChartNode => {
      const kids = unitsUnder(units, unit.id).map((kid) =>
        build(kid, depth + 1),
      );
      return {
        unit,
        kids,
        kind: depth === 0 ? 'phong' : kids.length ? 'xuong' : 'to',
        people: branchPeople(units, unit.id, members).length,
        cols:
          !kids.length || kids.every((kid) => !kid.kids.length)
            ? 1
            : kids.reduce((sum, kid) => sum + kid.cols, 0),
      };
    };
    const roots = unitsUnder(units, null);
    const top =
      roots.find(
        (unit) => isBoard(unit.title) && !unitsUnder(units, unit.id).length,
      ) ??
      companyTop(units) ??
      null;
    const under = top ? unitsUnder(units, top.id) : [];
    const all = [...under, ...roots.filter((unit) => unit.id !== top?.id)].map(
      (unit) => build(unit, 0),
    );
    const leaves = all.filter((node) => !node.kids.length);
    const rest = all.filter((node) => node.kids.length);
    // The widest stands in the middle, the narrower ones on both sides of it.
    const blocks = rest.length > 2 ? [] : [...rest];
    if (rest.length > 2)
      [...rest]
        .sort((a, b) => b.cols - a.cols)
        .forEach((node, index) =>
          index % 2 ? blocks.push(node) : blocks.unshift(node),
        );
    return { top, leaves, blocks, all };
  }, [grid.units, draft]);
}

/** What stays folded while the person is on the page. */
const FOLDED = new Set<string>();

function Count({
  node,
  size = 14,
}: {
  readonly node: ChartNode;
  readonly size?: number;
}) {
  const { t } = useTranslation();
  return (
    <span
      className='flex shrink-0 items-center gap-1 font-semibold tabular-nums'
      aria-label={t('orgGrid.diagram.people', { count: node.people })}
    >
      {node.kind === 'to' ? null : (
        <UsersIcon aria-hidden style={{ width: size - 2, height: size - 2 }} />
      )}
      {node.people}
    </span>
  );
}

function NoHead() {
  const { t } = useTranslation();
  return (
    <span className='rounded-[5px] border border-(--status-warning)/35 bg-(--status-warning-background) px-1.5 text-[13px] font-semibold text-(--status-warning)'>
      {t('orgGrid.overview.noHead')}
    </span>
  );
}

function Card({
  node,
  folded,
  toggle,
  pick,
  listed = false,
}: {
  readonly node: ChartNode;
  readonly folded: ReadonlySet<string>;
  readonly toggle: (id: string) => void;
  readonly pick: (id: string) => void;
  /** A team inside its unit's column: a little narrower. */
  readonly listed?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const { grid, draft, users } = useOrgScreen();
  const id = node.unit.id;
  const head = draft.units.get(id)?.head;
  const closed = folded.has(id);
  const Icon = node.kind === 'to' ? null : iconOfUnit(grid.units, id);
  return (
    <div
      data-card={id}
      className={cn('relative z-[1]', listed ? 'w-[164px]' : 'w-[180px]')}
    >
      <button
        type='button'
        className={cn(
          'block w-full rounded-[10px] border bg-card px-2.5 py-2 text-left shadow-xs outline-none hover:border-primary focus-visible:ring-2 focus-visible:ring-ring',
          node.kids.length && 'pb-3',
        )}
        onClick={() => pick(id)}
      >
        <span className='flex min-h-8 items-center gap-2'>
          {Icon ? (
            <IconTile
              icon={Icon}
              tone={toneOfUnit(grid.units, id)}
              variant={node.kind === 'phong' ? 'vivid' : 'soft'}
              size={32}
            />
          ) : null}
          <b className='min-w-0 flex-1 text-[15px] leading-tight font-semibold break-words text-balance'>
            {short(node.unit.title)}
          </b>
        </span>
        <span className='mt-1 flex items-center justify-between gap-1 text-[14px] text-muted-foreground'>
          {head ? (
            <span className='min-w-0 flex-1 leading-tight break-words'>
              {users.get(head)?.name ?? head}
            </span>
          ) : (
            <NoHead />
          )}
          <Count node={node} />
        </span>
      </button>
      {node.kids.length ? (
        <button
          type='button'
          data-nopan
          aria-expanded={!closed}
          aria-label={t(
            closed ? 'orgGrid.diagram.expand' : 'orgGrid.diagram.collapse',
            {
              unit: node.unit.title,
            },
          )}
          className='absolute -bottom-3 left-1/2 z-[2] grid size-6 -translate-x-1/2 place-items-center pointer-coarse:size-8 rounded-full border bg-card text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring print:hidden'
          onClick={() => toggle(id)}
        >
          <ChevronUpIcon
            aria-hidden
            className={cn(
              'size-3.5 transition-transform',
              closed && 'rotate-180',
            )}
          />
        </button>
      ) : null}
    </div>
  );
}

function Block({
  node,
  folded,
  toggle,
  pick,
}: {
  readonly node: ChartNode;
  readonly folded: ReadonlySet<string>;
  readonly toggle: (id: string) => void;
  readonly pick: (id: string) => void;
}): ReactElement {
  const open = !folded.has(node.unit.id);
  const mode = modeOf(node);
  return (
    <div className='flex flex-col items-center'>
      <Card node={node} folded={folded} toggle={toggle} pick={pick} />
      {open && mode === 'v' ? (
        <div className='mt-5 flex w-[164px] flex-col gap-2 self-end'>
          {node.kids.map((kid) => (
            <Card
              key={kid.unit.id}
              node={kid}
              folded={folded}
              toggle={toggle}
              pick={pick}
              listed
            />
          ))}
        </div>
      ) : null}
      {open && mode === 'h' ? (
        <div className='mt-10 flex items-start gap-3.5'>
          {node.kids.map((kid) => (
            <Block
              key={kid.unit.id}
              node={kid}
              folded={folded}
              toggle={toggle}
              pick={pick}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** The blue card: the head on the left, the deputies on the right; the company's name when no unit stands for it. */
function TopCard({
  top,
  pick,
}: {
  readonly top: GridUnit | null;
  readonly pick: (id: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { draft, users, grid } = useOrgScreen();
  const seatWords = useSeatWords();
  const brand = useBrand();
  const own = top ? draft.units.get(top.id) : undefined;
  const person = (id: string, seat: 'head' | 'deputy') => (
    <span
      key={id}
      className='flex items-center gap-3 py-3 pr-5 pl-3.5 [&+&]:border-l [&+&]:border-white/25'
    >
      <PersonAvatar
        id={id}
        name={users.get(id)?.name}
        size={40}
        decorative
        className={cn(
          'size-10',
          seat === 'head'
            ? '[&>*]:!bg-white [&>*]:!text-[color-mix(in_srgb,var(--primary)_60%,black)]'
            : '[&>*]:!bg-white/25 [&>*]:!text-white',
        )}
      />
      <span className='flex flex-col leading-tight'>
        <small className='text-[14px] text-white/85'>
          {own?.titles.get(id) || seatWords(seat, false)}
        </small>
        <b className='text-[16px] font-semibold'>{users.get(id)?.name ?? id}</b>
      </span>
    </span>
  );
  const body = !top ? (
    <span className='flex items-center gap-3 px-4 py-3'>
      <span className='grid size-10 place-items-center rounded-full bg-white text-primary'>
        <Building2Icon aria-hidden className='size-5' />
      </span>
      <span className='flex flex-col leading-tight'>
        <b className='text-[16px] font-semibold'>
          {brand.companyName || t('orgGrid.diagram.company')}
        </b>
        <small className='text-[14px] text-white/85'>
          {t('orgGrid.diagram.people', { count: grid.people })}
        </small>
      </span>
    </span>
  ) : (
    <>
      {own?.head ? (
        person(own.head, 'head')
      ) : (
        <span className='flex items-center gap-3 px-4 py-3'>
          <span className='grid size-10 place-items-center rounded-full border-[1.5px] border-dashed border-white/60'>
            <PlusIcon aria-hidden className='size-4' />
          </span>
          <span className='flex flex-col items-start gap-0.5 leading-tight'>
            <small className='text-[14px] text-white/85'>
              {seatWords('head', false)}
            </small>
            <NoHead />
          </span>
        </span>
      )}
      {[...(own?.deputies ?? [])].map((id) => person(id, 'deputy'))}
    </>
  );
  const frame =
    'relative z-[1] flex rounded-xl bg-primary text-white dark:bg-[color-mix(in_srgb,var(--primary)_55%,black)] shadow-lg shadow-primary/25';
  return top ? (
    <button
      type='button'
      data-card={TOP_ID}
      className={cn(
        frame,
        'text-left outline-none focus-visible:ring-2 focus-visible:ring-ring',
      )}
      onClick={() => pick(top.id)}
    >
      {body}
    </button>
  ) : (
    <div data-card={TOP_ID} className={frame}>
      {body}
    </div>
  );
}

interface View {
  readonly x: number;
  readonly y: number;
  readonly k: number;
}

export interface DiagramProps {
  readonly onPick: (unitId: string) => void;
  readonly onNoUnit: () => void;
}

/** A person in no unit, counted as the list on the left counts them. */
function useFree(): number {
  const { draft, users } = useOrgScreen();
  return useMemo(() => {
    const inUnits = new Set(
      [...draft.units.values()].flatMap((unit) => [...unit.members]),
    );
    return [...users.values()].filter(
      (user) => !user.disabled && !inUnits.has(user.id),
    ).length;
  }, [draft, users]);
}

function FreeButton({
  onNoUnit,
  className,
}: {
  readonly onNoUnit: () => void;
  readonly className?: string;
}) {
  const { t } = useTranslation();
  const free = useFree();
  if (!free) return null;
  return (
    <button
      type='button'
      data-nopan
      className={cn(
        'flex h-11 items-center gap-2 rounded-[10px] border border-(--status-warning)/35 bg-(--status-warning-background) px-3 text-[15px] font-semibold text-(--status-warning) outline-none focus-visible:ring-2 focus-visible:ring-ring',
        className,
      )}
      onClick={onNoUnit}
    >
      <UserRoundXIcon aria-hidden className='size-4' />
      {t('orgGrid.diagram.noUnit', { count: free })}
    </button>
  );
}

/** The lines of the chart, measured from where the cards really stand inside `node` (scaled or not). */
function linesOf(
  node: HTMLElement,
  chart: Chart,
  shown: ReadonlySet<string>,
): string[] {
  const origin = node.getBoundingClientRect();
  const scale = origin.width / node.offsetWidth || 1;
  const rect = (id: string) => {
    const el = node.querySelector(`[data-card="${CSS.escape(id)}"]`);
    if (!el) return null;
    const q = el.getBoundingClientRect();
    return {
      l: (q.left - origin.left) / scale,
      t: (q.top - origin.top) / scale,
      b: (q.bottom - origin.top) / scale,
      x: (q.left + q.right) / 2 / scale - origin.left / scale,
      y: (q.top + q.bottom) / 2 / scale - origin.top / scale,
    };
  };
  type Box = NonNullable<ReturnType<typeof rect>>;
  const out: string[] = [];
  const R = 8;
  const down = (from: Box, to: Box[], toggleBelow: boolean) => {
    if (!to.length) return 0;
    const y =
      (from.b + Math.min(...to.map((box) => box.t))) / 2 +
      (toggleBelow ? 4 : 0);
    out.push(`M${from.x} ${from.b}V${y}`);
    for (const box of to) {
      const dir = Math.sign(box.x - from.x);
      out.push(
        Math.abs(box.x - from.x) < 1
          ? `M${from.x} ${y}V${box.t}`
          : `M${from.x} ${y}H${box.x - dir * R}Q${box.x} ${y} ${box.x} ${y + R}V${box.t}`,
      );
    }
    return y;
  };
  const side = (x: number, y0: number, to: Box[]) => {
    for (const box of to)
      out.push(
        `M${x} ${y0}V${box.y - R}Q${x} ${box.y} ${x + R} ${box.y}H${box.l}`,
      );
  };
  const walk = (nodeOf: ChartNode) => {
    if (shown.has(nodeOf.unit.id)) return;
    const own = rect(nodeOf.unit.id);
    const kids = nodeOf.kids.map((kid) => rect(kid.unit.id));
    if (!own || kids.some((kid) => !kid)) return;
    const boxes = kids as Box[];
    if (modeOf(nodeOf) === 'v') side(own.l + 8, own.b, boxes);
    else if (modeOf(nodeOf) === 'h') down(own, boxes, true);
    nodeOf.kids.forEach(walk);
  };
  chart.all.forEach(walk);
  const top = rect(TOP_ID);
  const heads = chart.blocks
    .map((block) => rect(block.unit.id))
    .filter(Boolean) as Box[];
  const col = chart.leaves
    .map((leaf) => rect(leaf.unit.id))
    .filter(Boolean) as Box[];
  if (top && (heads.length || col.length)) {
    const y = heads.length ? down(top, heads, false) : top.b + 20;
    if (!heads.length) out.push(`M${top.x} ${top.b}V${y}`);
    if (col.length) {
      const x = col[0].l - 12;
      out.push(`M${top.x} ${y}H${x + R}Q${x} ${y} ${x} ${y + R}`);
      side(x, y + R, col);
    }
  }
  return [...new Set(out)];
}

export function Diagram({ onPick, onNoUnit }: DiagramProps): ReactElement {
  const phone = useMediaQuery('(max-width: 767px)');
  return phone ? (
    <PhoneTree onPick={onPick} onNoUnit={onNoUnit} />
  ) : (
    <Canvas onPick={onPick} onNoUnit={onNoUnit} />
  );
}

function ChartLayer({
  layerRef,
  chart,
  shown,
  paths,
  toggle,
  pick,
}: {
  readonly layerRef: RefObject<HTMLDivElement | null>;
  readonly chart: Chart;
  readonly shown: ReadonlySet<string>;
  readonly paths: readonly string[];
  readonly toggle: (id: string) => void;
  readonly pick: (id: string) => void;
}): ReactElement {
  return (
    <div
      ref={layerRef}
      className='relative flex w-max flex-col items-center gap-10 pb-6'
    >
      <svg
        aria-hidden
        className='pointer-events-none absolute top-0 left-0 size-full overflow-visible fill-none stroke-[1.5] [stroke:color-mix(in_srgb,var(--muted-foreground)_42%,var(--card))]'
      >
        {paths.map((d) => (
          <path key={d} d={d} />
        ))}
      </svg>
      <TopCard top={chart.top} pick={pick} />
      {chart.leaves.length || chart.blocks.length ? (
        <div className='flex items-start gap-3.5'>
          {chart.leaves.length ? (
            <div className='flex w-[180px] flex-col gap-2'>
              {chart.leaves.map((leaf) => (
                <Card
                  key={leaf.unit.id}
                  node={leaf}
                  folded={shown}
                  toggle={toggle}
                  pick={pick}
                />
              ))}
            </div>
          ) : null}
          {chart.blocks.map((block) => (
            <Block
              key={block.unit.id}
              node={block}
              folded={shown}
              toggle={toggle}
              pick={pick}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

/**
 * The chart for paper: every branch open, one landscape page, drawn off-screen until the browser prints and shown
 * alone then (the rest of the page is hidden in print). Rendered only while printing.
 */
function PrintSheet({ chart }: { readonly chart: Chart }): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  const [paths, setPaths] = useState<string[]>([]);
  const [size, setSize] = useState({ k: 1, w: 0, h: 0 });
  const none = useMemo<ReadonlySet<string>>(() => new Set(), []);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const k = Math.min(1, 1030 / node.offsetWidth, 690 / node.offsetHeight);
    setSize({ k, w: node.offsetWidth * k, h: node.offsetHeight * k });
  }, []);
  useLayoutEffect(() => {
    const node = ref.current;
    if (node) setPaths(linesOf(node, chart, none));
  }, [chart, none, size]);
  return createPortal(
    <div className='org-print-root bg-white p-1'>
      <style>{`@media screen{.org-print-root{position:absolute;left:-20000px;top:0}}@media print{@page{size:A4 landscape;margin:8mm}body>:not(.org-print-root){display:none!important}}`}</style>
      <div style={{ width: size.w || undefined, height: size.h || undefined }}>
        <div
          className='origin-top-left'
          style={{ transform: `scale(${size.k})` }}
        >
          <ChartLayer
            layerRef={ref}
            chart={chart}
            shown={none}
            paths={paths}
            toggle={() => undefined}
            pick={() => undefined}
          />
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Canvas({ onPick, onNoUnit }: DiagramProps): ReactElement {
  const { t } = useTranslation();
  const chart = useChart();
  const { draft } = useOrgScreen();
  const frame = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const [folded, setFolded] = useState<ReadonlySet<string>>(
    () => new Set(FOLDED),
  );
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 });
  const [ready, setReady] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [paths, setPaths] = useState<string[]>([]);
  // Printing: the chart is drawn again on a sheet of its own (PrintSheet), every branch open.
  const [printing, setPrinting] = useState(false);
  const viewRef = useRef(view);
  useLayoutEffect(() => {
    viewRef.current = view;
  });
  const touched = useRef(false);
  const shown = folded;

  const toggle = useCallback((id: string) => {
    touched.current = true;
    setFolded((old) => {
      const next = new Set(old);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      FOLDED.clear();
      next.forEach((value) => FOLDED.add(value));
      return next;
    });
  }, []);

  const measure = useCallback(() => {
    const box = frame.current;
    const node = layer.current;
    if (!box || !node) return null;
    const top = node.querySelector<HTMLElement>(`[data-card="${TOP_ID}"]`);
    return {
      fw: box.clientWidth,
      fh: box.clientHeight,
      cw: node.offsetWidth,
      ch: node.offsetHeight,
      topX: top ? top.offsetLeft + top.offsetWidth / 2 : node.offsetWidth / 2,
      topW: top ? top.offsetWidth : 0,
    };
  }, []);

  const clamp = useCallback(
    (next: View): View => {
      const size = measure();
      if (!size) return next;
      return {
        k: next.k,
        x: Math.min(size.fw - 100, Math.max(100 - size.cw * next.k, next.x)),
        y: Math.min(size.fh - 60, Math.max(60 - size.ch * next.k, next.y)),
      };
    },
    [measure],
  );

  /** The whole chart in the frame: as it opens, and by "Xem toàn bộ". */
  const fit = useCallback(
    (opening: boolean) => {
      const size = measure();
      if (!size || !size.fw || !size.cw) return;
      const by = Math.min(
        (size.fw - PAD * 2) / size.cw,
        (size.fh - PAD - TOP_GAP) / size.ch,
      );
      const k = opening
        ? by >= 1
          ? 1
          : Math.max(by, OPEN_ZOOM)
        : Math.min(1, Math.max(by, MIN_ZOOM));
      const whole = size.cw * k <= size.fw - PAD * 2 + 0.5;
      setReady(true);
      setView({
        k,
        x: whole ? (size.fw - size.cw * k) / 2 : size.fw / 2 - size.topX * k,
        y: (size.fw - size.topW * k) / 2 < BARS ? TOP_GAP + 52 : TOP_GAP,
      });
    },
    [measure],
  );

  // The lines, from where the cards really stand.
  const draw = useCallback(() => {
    const node = layer.current;
    if (!node) return;
    const lines = linesOf(node, chart, shown);
    setPaths((old) => (old.join() === lines.join() ? old : lines));
  }, [chart, shown]);

  useLayoutEffect(() => {
    draw();
  }, [draw]);

  // The first view comes from the observer's first call; later calls refit while nobody has moved the chart.
  useEffect(() => {
    const box = frame.current;
    const node = layer.current;
    if (!box || !node || typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(() => {
      draw();
      if (!touched.current) fit(true);
    });
    watch.observe(box);
    watch.observe(node);
    void document.fonts?.ready.then(() => {
      draw();
      if (!touched.current) fit(true);
    });
    return () => watch.disconnect();
  }, [draw, fit]);
  useEffect(() => {
    // New data (a move, a new unit) redraws the lines; the view stays where the person left it.
    draw();
  }, [draft, draw]);

  // Ctrl + wheel zooms around the pointer; the wheel alone scrolls.
  useEffect(() => {
    const box = frame.current;
    if (!box) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      touched.current = true;
      const now = viewRef.current;
      if (event.ctrlKey || event.metaKey) {
        const at = box.getBoundingClientRect();
        const px = event.clientX - at.left;
        const py = event.clientY - at.top;
        const k = Math.min(
          MAX_ZOOM,
          Math.max(MIN_ZOOM, now.k * Math.exp(-event.deltaY * 0.0015)),
        );
        setView(
          clamp({
            k,
            x: px - (px - now.x) * (k / now.k),
            y: py - (py - now.y) * (k / now.k),
          }),
        );
      } else
        setView(
          clamp({ k: now.k, x: now.x - event.deltaX, y: now.y - event.deltaY }),
        );
    };
    box.addEventListener('wheel', onWheel, { passive: false });
    return () => box.removeEventListener('wheel', onWheel);
  }, [clamp]);

  const zoomBy = (step: number) => {
    touched.current = true;
    const box = frame.current;
    const now = viewRef.current;
    if (!box) return;
    const k = Math.min(
      MAX_ZOOM,
      Math.max(MIN_ZOOM, Math.round((now.k + step) * 10) / 10),
    );
    const px = box.clientWidth / 2;
    const py = box.clientHeight / 2;
    setView(
      clamp({
        k,
        x: px - (px - now.x) * (k / now.k),
        y: py - (py - now.y) * (k / now.k),
      }),
    );
  };

  // Dragging the ground moves the chart; a drag that began on a card must not click it.
  const swallow = useRef(false);
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target as Element).closest('[data-nopan]'))
      return;
    const start = {
      x: event.clientX,
      y: event.clientY,
      ox: viewRef.current.x,
      oy: viewRef.current.y,
      k: viewRef.current.k,
    };
    let moved = false;
    const move = (e: PointerEvent) => {
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      if (!moved && Math.hypot(dx, dy) < 4) return;
      if (!moved) {
        moved = true;
        touched.current = true;
        setDragging(true);
      }
      setView(clamp({ k: start.k, x: start.ox + dx, y: start.oy + dy }));
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      setDragging(false);
      if (moved) {
        swallow.current = true;
        window.setTimeout(() => (swallow.current = false), 60);
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  // Printing, by the menu or by Ctrl + P: a sheet of its own, in the light colours whatever the screen shows.
  useEffect(() => {
    let dark = false;
    const before = () => {
      const root = document.documentElement;
      dark = root.classList.contains('dark');
      if (dark) {
        root.classList.remove('dark');
        root.classList.add('light');
      }
      flushSync(() => setPrinting(true));
    };
    const after = () => {
      const root = document.documentElement;
      if (dark) {
        root.classList.remove('light');
        root.classList.add('dark');
        dark = false;
      }
      setPrinting(false);
    };
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
    };
  }, []);

  const dots = 22 * view.k;
  return (
    <div
      ref={frame}
      role='group'
      aria-label={t('orgGrid.diagram.label')}
      data-testid='org-diagram'
      className={cn(
        'org-diagram relative min-h-0 flex-1 touch-none overflow-hidden rounded-xl border bg-muted/40 select-none',
        dragging ? 'cursor-grabbing' : 'cursor-grab',
      )}
      style={{
        backgroundImage:
          'radial-gradient(color-mix(in srgb, var(--muted-foreground) 28%, transparent) 1px, transparent 1.3px)',
        backgroundSize: `${dots}px ${dots}px`,
        backgroundPosition: `${view.x}px ${view.y}px`,
      }}
      onPointerDown={onPointerDown}
      onClickCapture={(event) => {
        if (!swallow.current) return;
        event.stopPropagation();
        event.preventDefault();
      }}
    >
      {printing ? <PrintSheet chart={chart} /> : null}
      <div
        className={cn(
          'absolute top-0 left-0 origin-top-left',
          !ready && 'invisible',
        )}
        style={{
          transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`,
        }}
      >
        <ChartLayer
          layerRef={layer}
          chart={chart}
          shown={shown}
          paths={paths}
          toggle={toggle}
          pick={onPick}
        />
      </div>
      <div className='print:hidden'>
        <FreeButton onNoUnit={onNoUnit} className='absolute top-3.5 left-3.5' />
        <div
          data-nopan
          className='absolute top-3.5 right-3.5 flex h-10 items-center gap-0.5 rounded-[10px] border bg-card p-1 shadow-sm'
        >
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label={t('orgGrid.diagram.zoomOut')}
            disabled={view.k <= MIN_ZOOM}
            onClick={() => zoomBy(-0.1)}
          >
            <MinusIcon aria-hidden />
          </Button>
          <span
            className='w-12 text-center text-[14px] font-semibold text-muted-foreground tabular-nums'
            aria-live='polite'
          >
            {Math.round(view.k * 100)}%
          </span>
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label={t('orgGrid.diagram.zoomIn')}
            disabled={view.k >= MAX_ZOOM}
            onClick={() => zoomBy(0.1)}
          >
            <PlusIcon aria-hidden />
          </Button>
          <span aria-hidden className='mx-1 h-5 w-px bg-border' />
          <Button
            variant='ghost'
            size='sm'
            className='gap-1.5 text-primary'
            onClick={() => {
              touched.current = true;
              fit(false);
            }}
          >
            <MaximizeIcon aria-hidden className='size-4' />
            {t('orgGrid.diagram.fit')}
          </Button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ phone: the tree as rows */

function Row({
  node,
  open,
  toggle,
  pick,
  children,
}: {
  readonly node: ChartNode;
  readonly open: boolean;
  readonly toggle: (id: string) => void;
  readonly pick: (id: string) => void;
  readonly children?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const { grid, draft, users } = useOrgScreen();
  const id = node.unit.id;
  const head = draft.units.get(id)?.head;
  const Icon = node.kind === 'to' ? null : iconOfUnit(grid.units, id);
  return (
    <div className='relative'>
      <div className='flex min-h-[62px] items-center rounded-xl border bg-card shadow-xs'>
        <button
          type='button'
          className='flex min-h-[62px] min-w-0 flex-1 items-center gap-3 rounded-xl py-2 pl-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring'
          onClick={() => pick(id)}
        >
          {Icon ? (
            <IconTile
              icon={Icon}
              tone={toneOfUnit(grid.units, id)}
              variant={node.kind === 'phong' ? 'vivid' : 'soft'}
              size={40}
            />
          ) : null}
          <span className='flex min-w-0 flex-1 flex-col items-start gap-0.5 leading-tight'>
            <b className='text-[16px] font-semibold break-words'>
              {short(node.unit.title)}
            </b>
            {head ? (
              <span className='text-[15px] text-muted-foreground'>
                {users.get(head)?.name ?? head}
              </span>
            ) : (
              <NoHead />
            )}
          </span>
          <span className='pr-1 text-[15px] text-muted-foreground'>
            <Count node={node} size={16} />
          </span>
        </button>
        {node.kids.length ? (
          <button
            type='button'
            aria-expanded={open}
            aria-label={t(
              open ? 'orgGrid.diagram.collapse' : 'orgGrid.diagram.expand',
              {
                unit: node.unit.title,
              },
            )}
            className='grid size-11 shrink-0 place-items-center rounded-xl text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring'
            onClick={() => toggle(id)}
          >
            <ChevronRightIcon
              aria-hidden
              className={cn('size-5 transition-transform', open && 'rotate-90')}
            />
          </button>
        ) : (
          <span aria-hidden className='w-2 shrink-0' />
        )}
      </div>
      {open && children ? (
        <div className='relative mt-2 ml-3.5 grid gap-2 pl-3'>{children}</div>
      ) : null}
    </div>
  );
}

function Tail({ children }: { readonly children: ReactNode }): ReactElement {
  // The elbow that joins a row to the line of its unit (the nest's own left line).
  return (
    <div className='relative before:absolute before:-top-[9px] before:-left-3 before:h-[41px] before:w-3 before:rounded-bl-lg before:border-b-[1.5px] before:border-l-[1.5px] before:border-border not-last:after:absolute not-last:after:top-0 not-last:after:-bottom-2 not-last:after:-left-3 not-last:after:border-l-[1.5px] not-last:after:border-border'>
      {children}
    </div>
  );
}

function PhoneTree({ onPick, onNoUnit }: DiagramProps): ReactElement {
  const chart = useChart();
  const { draft, users } = useOrgScreen();
  const seatWords = useSeatWords();
  const biggest = useMemo(
    () =>
      [...chart.all]
        .filter((node) => node.kids.length)
        .sort((a, b) => b.people - a.people)[0]?.unit.id,
    [chart.all],
  );
  const [open, setOpen] = useState<ReadonlySet<string>>(
    () => new Set(biggest ? [biggest] : []),
  );
  const toggle = (id: string) =>
    setOpen((old) => {
      const next = new Set(old);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const nodes = [
    ...chart.all.filter((node) => node.unit.id === biggest),
    ...chart.all.filter((node) => node.unit.id !== biggest && node.kids.length),
    ...chart.leaves,
  ];
  const own = chart.top ? draft.units.get(chart.top.id) : undefined;
  const brand = useBrand();
  const { t } = useTranslation();
  const { grid } = useOrgScreen();
  const seats = [
    ...(own?.head ? [{ id: own.head, seat: 'head' as const }] : []),
    ...[...(own?.deputies ?? [])].map((id) => ({
      id,
      seat: 'deputy' as const,
    })),
  ];
  const nest = (node: ChartNode): ReactElement => (
    <Row
      key={node.unit.id}
      node={node}
      open={open.has(node.unit.id)}
      toggle={toggle}
      pick={onPick}
    >
      {node.kids.map((kid) => (
        <Tail key={kid.unit.id}>{nest(kid)}</Tail>
      ))}
    </Row>
  );
  return (
    <div
      data-testid='org-diagram'
      className='flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto overscroll-contain pb-6 [&>*]:shrink-0'
    >
      <div className='grid overflow-hidden rounded-xl bg-primary text-white dark:bg-[color-mix(in_srgb,var(--primary)_55%,black)] shadow-md shadow-primary/20'>
        {chart.top && seats.length ? (
          seats.map(({ id, seat }) => (
            <button
              key={id}
              type='button'
              className='flex items-center gap-3 px-3.5 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring [&+&]:border-t [&+&]:border-white/25'
              onClick={() => onPick(chart.top!.id)}
            >
              <PersonAvatar
                id={id}
                name={users.get(id)?.name}
                size={40}
                decorative
                className={cn(
                  'size-10',
                  seat === 'head'
                    ? '[&>*]:!bg-white [&>*]:!text-[color-mix(in_srgb,var(--primary)_60%,black)]'
                    : '[&>*]:!bg-white/25 [&>*]:!text-white',
                )}
              />
              <span className='flex flex-col leading-tight'>
                <small className='text-[15px] text-white/85'>
                  {own?.titles.get(id) || seatWords(seat, false)}
                </small>
                <b className='text-[16px] font-semibold'>
                  {users.get(id)?.name ?? id}
                </b>
              </span>
            </button>
          ))
        ) : chart.top ? (
          <span className='flex items-center gap-3 px-3.5 py-3'>
            <span className='flex flex-col items-start gap-1 leading-tight'>
              <small className='text-[15px] text-white/85'>
                {seatWords('head', false)}
              </small>
              <NoHead />
            </span>
          </span>
        ) : (
          <span className='flex items-center gap-3 px-3.5 py-3'>
            <Building2Icon aria-hidden className='size-6' />
            <b className='text-[16px] font-semibold'>
              {brand.companyName || t('orgGrid.diagram.company')}
            </b>
            <small className='ml-auto text-[15px] text-white/85'>
              {t('orgGrid.diagram.people', { count: grid.people })}
            </small>
          </span>
        )}
      </div>
      <FreeButton onNoUnit={onNoUnit} className='h-11 w-full' />
      {nodes.map(nest)}
    </div>
  );
}
