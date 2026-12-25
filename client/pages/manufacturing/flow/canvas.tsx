/* eslint-disable react/refs -- the functions passed here read the ref when pressed, not while drawing */
import { useIsMobile } from '#hooks/use-mobile';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ArrowRight,
  GitFork,
  Link2,
  Maximize,
  Minus,
  Plus,
  X,
} from 'lucide-react';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';

import { indexedSteps, mayJoin, placeSteps, type FlowStep } from './model.js';
import { FlowPhoneList } from './phone-list.js';

/** A name inside a sentence: "Cắt phôi" reads "cắt phôi", a code such as "CNC" or "KQ" keeps its capitals. */
const inSentence = (name: string): string =>
  /^\p{Lu}\p{Ll}/u.test(name) || /^\p{Lu}\s/u.test(name)
    ? name.charAt(0).toLocaleLowerCase('vi') + name.slice(1)
    : name;

export interface FlowSizes {
  readonly width: number;
  readonly height: number;
  readonly gapX: number;
  readonly gapY: number;
}
// eslint-disable-next-line react-refresh/only-export-components -- shared by the screens of this one feature
export const EDIT_SIZES: FlowSizes = {
  width: 182,
  height: 98,
  gapX: 48,
  gapY: 16,
};
// eslint-disable-next-line react-refresh/only-export-components -- shared by the screens of this one feature
export const RUN_SIZES: FlowSizes = {
  width: 182,
  height: 130,
  gapX: 48,
  gapY: 26,
};

const PAD_X = 18;
const PAD_Y = 16;
/** Room right of the last column for its "+". */
const TAIL = 36;
const RADIUS = 8;

export interface FlowActions {
  /** "Làm tiếp theo" and "Làm cùng lúc" after `key`. */
  readonly onAfter: (key: string) => void;
  readonly onBeside: (key: string) => void;
  readonly onJoin: (from: string, to: string) => void;
  readonly onUnjoin: (from: string, to: string) => void;
}

interface Box {
  readonly x: number;
  readonly y: number;
}

/** A polyline with rounded corners. */
function roundPath(points: readonly Box[]): string {
  let path = `M${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i += 1) {
    const prev = points[i - 1];
    const here = points[i];
    const next = points[i + 1];
    const into = Math.min(
      RADIUS,
      Math.hypot(here.x - prev.x, here.y - prev.y) / 2,
    );
    const out = Math.min(
      RADIUS,
      Math.hypot(next.x - here.x, next.y - here.y) / 2,
    );
    const toward = (to: Box, by: number) => {
      const length = Math.hypot(to.x - here.x, to.y - here.y) || 1;
      return {
        x: here.x + ((to.x - here.x) / length) * by,
        y: here.y + ((to.y - here.y) / length) * by,
      };
    };
    const a = toward(prev, into);
    const b = toward(next, out);
    path += ` L${a.x} ${a.y} Q${here.x} ${here.y} ${b.x} ${b.y}`;
  }
  const last = points[points.length - 1];
  return `${path} L${last.x} ${last.y}`;
}

/**
 * The boxes of the operations from left to right with their joins: the boxes are drawn by the host, the "+" and the joins
 * here. The longest path is drawn blue over the grey joins; a straight line is not coloured. Narrower than the drawing,
 * the box scrolls inside its frame.
 */
export function FlowCanvas({
  steps,
  renderCard,
  sizes = EDIT_SIZES,
  critical,
  actions,
  nameOf,
  label,
}: {
  readonly steps: readonly FlowStep[];
  readonly renderCard: (
    step: FlowStep,
    state: { readonly linking: boolean; readonly blocked: boolean },
  ) => ReactNode;
  readonly sizes?: FlowSizes;
  /** `from>to` by index of the joins on the longest path; empty draws no join blue. */
  readonly critical?: ReadonlySet<string>;
  /** Left out: the drawing only shows. */
  readonly actions?: FlowActions;
  readonly nameOf: (step: FlowStep) => string;
  readonly label: string;
}): ReactElement {
  const { t } = useTranslation();
  const text = (key: string, values?: Record<string, unknown>): string =>
    t(`manufacturingShort.flow.${key}`, values);
  const phone = useIsMobile();
  const before = useMemo(() => indexedSteps(steps), [steps]);
  const places = useMemo(() => placeSteps(before), [before]);
  const pitchX = sizes.width + sizes.gapX;
  const pitchY = sizes.height + sizes.gapY;
  const boxes = places.map((place) => ({
    x: PAD_X + place.column * pitchX,
    y: PAD_Y + place.row * pitchY,
  }));
  const columns = places.reduce((most, p) => Math.max(most, p.column + 1), 0);
  const rows = places.reduce((most, p) => Math.max(most, p.row + 1), 0);
  const width = PAD_X * 2 + columns * pitchX - sizes.gapX + TAIL;
  const height = PAD_Y * 2 + Math.max(rows * pitchY - sizes.gapY, sizes.height);

  const frame = useRef<HTMLDivElement>(null);
  // The person's own zoom; until they pick one the flow shrinks to fit its frame, down to 75%, and only a longer one
  // is panned.
  const [own, setOwn] = useState<number | null>(null);
  const [room, setRoom] = useState(0);
  const zoom = own ?? (room && width > room ? Math.max(0.75, room / width) : 1);
  useLayoutEffect(() => {
    const box = frame.current;
    if (!box) return;
    const seen = new ResizeObserver(() => setRoom(box.clientWidth));
    seen.observe(box);
    return () => seen.disconnect();
  }, []);
  // The zoom buttons take a row of their own once the boxes reach their corner.
  const crowded = columns > 1 && room > 0 && width * zoom > room - 130;
  const [linking, setLinking] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => {
    if (!linking && !picked) return;
    const stop = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setLinking(null);
      setPicked(null);
    };
    document.addEventListener('keydown', stop, true);
    return () => document.removeEventListener('keydown', stop, true);
  }, [linking, picked]);
  const fit = (): void => {
    const room = frame.current?.clientWidth ?? 0;
    setOwn(room && width > room ? Math.max(0.5, room / width) : 1);
  };
  // A new box off the right edge is brought into view.
  const count = steps.length;
  const lastCount = useRef(count);
  useLayoutEffect(() => {
    if (count > lastCount.current)
      frame.current
        ?.querySelector('[data-flow-new]')
        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    lastCount.current = count;
  }, [count]);

  const occupied = new Set(places.map((p) => `${p.column}:${p.row}`));
  const joins = before.flatMap((list, to) =>
    list.map((from) => {
      const a = boxes[from];
      const b = boxes[to];
      const start = { x: a.x + sizes.width, y: a.y + sizes.height / 2 };
      const end = { x: b.x - 2, y: b.y + sizes.height / 2 };
      const clear = (row: number, first: number, last: number): boolean => {
        for (let column = first; column <= last; column += 1)
          if (occupied.has(`${column}:${row}`)) return false;
        return true;
      };
      const src = places[from];
      const dst = places[to];
      let points: Box[];
      if (start.y === end.y && clear(src.row, src.column + 1, dst.column - 1))
        points = [start, end];
      else if (clear(src.row, src.column + 1, dst.column - 1)) {
        const x = b.x - 17;
        points = [start, { x, y: start.y }, { x, y: end.y }, end];
      } else if (clear(dst.row, src.column + 1, dst.column - 1)) {
        const x = a.x + sizes.width + 31;
        points = [start, { x, y: start.y }, { x, y: end.y }, end];
      } else {
        // Both rows are taken: the gap between the rows carries the join.
        const x1 = a.x + sizes.width + 31;
        const x2 = b.x - 17;
        const y = a.y - sizes.gapY / 2;
        points = [
          start,
          { x: x1, y: start.y },
          { x: x1, y },
          { x: x2, y },
          { x: x2, y: end.y },
          end,
        ];
      }
      const key = `${from}>${to}`;
      const middle = points[Math.floor((points.length - 1) / 2)];
      const next = points[Math.floor((points.length - 1) / 2) + 1];
      return {
        key,
        from,
        to,
        blue: critical?.has(key) ?? false,
        path: roundPath(points),
        at: { x: (middle.x + next.x) / 2, y: (middle.y + next.y) / 2 },
      };
    }),
  );
  // The blue path on top of the grey.
  const drawn = [...joins].sort((a, b) => Number(a.blue) - Number(b.blue));
  const chosen = joins.find((entry) => entry.key === picked);

  // A phone reads the operations as a list, also on the form that changes them: there each box has its "+" under it
  // ("Làm tiếp theo", "Làm cùng lúc"); joining two boxes by hand is the wide drawing's.
  if (phone)
    return (
      <FlowPhoneList
        stacked={Boolean(actions)}
        steps={steps}
        label={label}
        renderCard={(step) => (
          // The box is as tall as what it says here (on the drawing it fills its place); its "+" stands under it.
          <div className='[&>*:first-child]:h-auto'>
            {renderCard(step, { linking: false, blocked: false })}
            {actions && step.key !== 'pending' && step.values.operationId ? (
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger
                  aria-label={text('add', { operation: nameOf(step) })}
                  className='mx-auto mt-1 grid size-11 place-items-center rounded-md border bg-background text-primary'
                >
                  <Plus className='size-4' aria-hidden />
                </DropdownMenuTrigger>
                <DropdownMenuContent align='center' className='w-72'>
                  {(
                    [
                      [ArrowRight, 'next', () => actions.onAfter(step.key)],
                      [GitFork, 'beside', () => actions.onBeside(step.key)],
                    ] as const
                  ).map(([Icon, key, run]) => (
                    <DropdownMenuItem
                      key={key}
                      className='items-start gap-3 py-2'
                      onClick={run}
                    >
                      <Icon className='mt-0.5 size-4' aria-hidden />
                      <span className='min-w-0'>
                        <span className='block font-medium'>{text(key)}</span>
                        <span className='block text-12 text-muted-foreground'>
                          {text(`${key}Hint`, {
                            operation: inSentence(nameOf(step)),
                          })}
                        </span>
                      </span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </div>
        )}
      />
    );

  return (
    <div
      data-slot='flow-canvas'
      className={cn(
        'relative min-w-0 rounded-xl border bg-muted/40',
        crowded && 'pb-12 pointer-coarse:pb-15',
      )}
    >
      <div
        ref={frame}
        role='group'
        aria-label={label}
        className='overflow-auto'
        onClick={(event) => {
          if (event.target === event.currentTarget) setPicked(null);
        }}
      >
        <div
          className='relative'
          style={{ width: width * zoom, height: height * zoom }}
        >
          <div
            className='absolute top-0 left-0 origin-top-left'
            style={{ width, height, transform: `scale(${zoom})` }}
          >
            <svg
              aria-hidden={actions ? undefined : true}
              className='absolute inset-0 overflow-visible'
              width={width}
              height={height}
            >
              {drawn.map((entry) => (
                <g
                  key={entry.key}
                  data-flow-join={entry.blue ? 'critical' : 'plain'}
                  className={
                    entry.blue ? 'text-primary' : 'text-muted-foreground/50'
                  }
                >
                  <path
                    d={entry.path}
                    fill='none'
                    stroke='currentColor'
                    strokeWidth={
                      picked === entry.key ? 3.5 : entry.blue ? 2 : 1.5
                    }
                  />
                  <path
                    d={`M${boxes[entry.to].x - 1} ${boxes[entry.to].y + sizes.height / 2} l-7 -4.5 v9 z`}
                    fill='currentColor'
                  />
                  {actions ? (
                    <path
                      d={entry.path}
                      fill='none'
                      stroke='transparent'
                      strokeWidth={14}
                      className='cursor-pointer outline-none'
                      tabIndex={0}
                      role='button'
                      aria-label={text('join', {
                        from: nameOf(steps[entry.from]),
                        to: nameOf(steps[entry.to]),
                      })}
                      onClick={() => setPicked(entry.key)}
                      onFocus={() => setPicked(entry.key)}
                      onKeyDown={(event) => {
                        if (
                          event.key === 'Delete' ||
                          event.key === 'Backspace'
                        ) {
                          actions.onUnjoin(
                            steps[entry.from].key,
                            steps[entry.to].key,
                          );
                          setPicked(null);
                        }
                      }}
                    />
                  ) : null}
                </g>
              ))}
            </svg>
            {steps.map((step, index) => {
              const blocked =
                linking !== null && !mayJoin(steps, linking, step.key);
              return (
                <div
                  key={step.key}
                  data-flow-box={step.key}
                  data-flow-new={step.key === 'pending' || undefined}
                  className={cn(
                    'absolute',
                    linking !== null &&
                      !blocked &&
                      'cursor-pointer rounded-[10px] ring-2 ring-primary/40 hover:ring-primary',
                    blocked && linking !== step.key && 'opacity-40',
                  )}
                  style={{
                    left: boxes[index].x,
                    top: boxes[index].y,
                    width: sizes.width,
                    height: sizes.height,
                  }}
                  onClickCapture={(event) => {
                    if (linking === null) return;
                    event.preventDefault();
                    event.stopPropagation();
                    if (!blocked) actions?.onJoin(linking, step.key);
                    setLinking(null);
                  }}
                >
                  {renderCard(step, { linking: linking !== null, blocked })}
                  {actions &&
                  step.key !== 'pending' &&
                  step.values.operationId ? (
                    <DropdownMenu modal={false}>
                      <DropdownMenuTrigger
                        aria-label={text('add', { operation: nameOf(step) })}
                        className='absolute top-1/2 -right-[26px] grid size-[22px] -translate-y-1/2 place-items-center rounded-md border bg-background text-primary hover:bg-muted pointer-coarse:size-11 pointer-coarse:-right-12'
                      >
                        <Plus className='size-3.5' aria-hidden />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align='start' className='w-72'>
                        {(
                          [
                            [
                              ArrowRight,
                              'next',
                              () => actions.onAfter(step.key),
                            ],
                            [
                              GitFork,
                              'beside',
                              () => actions.onBeside(step.key),
                            ],
                            [Link2, 'link', () => setLinking(step.key)],
                          ] as const
                        ).map(([Icon, key, run]) => (
                          <DropdownMenuItem
                            key={key}
                            className='items-start gap-3 py-2'
                            onClick={run}
                          >
                            <Icon className='mt-0.5 size-4' aria-hidden />
                            <span className='min-w-0'>
                              <span className='block font-medium'>
                                {text(key)}
                              </span>
                              <span className='block text-12 text-muted-foreground'>
                                {text(`${key}Hint`, {
                                  operation: inSentence(nameOf(step)),
                                })}
                              </span>
                            </span>
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : null}
                </div>
              );
            })}
            {actions && chosen ? (
              <button
                type='button'
                className='absolute z-10 flex h-8 -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 rounded-md border bg-background px-2.5 text-13 font-medium text-destructive shadow-sm pointer-coarse:h-11'
                style={{ left: chosen.at.x, top: chosen.at.y }}
                onClick={() => {
                  actions.onUnjoin(
                    steps[chosen.from].key,
                    steps[chosen.to].key,
                  );
                  setPicked(null);
                }}
              >
                <X className='size-3.5' aria-hidden />
                {text('unjoin')}
              </button>
            ) : null}
          </div>
        </div>
      </div>
      {linking !== null ? (
        <p
          role='status'
          className='absolute bottom-2 left-3 rounded-md border bg-background px-2.5 py-1.5 text-13'
        >
          {text('linking')}
        </p>
      ) : null}
      {columns > 1 ? (
        <div className='absolute right-3 bottom-3 flex overflow-hidden rounded-lg border bg-background'>
          {(
            [
              [Minus, 'zoomOut', () => setOwn(Math.max(0.5, zoom - 0.15))],
              [Plus, 'zoomIn', () => setOwn(Math.min(1.6, zoom + 0.15))],
              [Maximize, 'fit', fit],
            ] as const
          ).map(([Icon, key, run]) => (
            <button
              key={key}
              type='button'
              aria-label={text(key)}
              className='grid size-[34px] place-items-center border-l first:border-l-0 hover:bg-muted pointer-coarse:size-11'
              onClick={run}
            >
              <Icon className='size-4' aria-hidden />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
