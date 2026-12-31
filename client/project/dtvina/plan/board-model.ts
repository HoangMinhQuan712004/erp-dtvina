import type { BoardBlock } from '../../../../server/project/dtvina/plan/blocks.js';
import type {
  Board,
  BoardWork,
} from '../../../../server/project/dtvina/plan/board.js';

export type { Board, BoardBlock, BoardWork };

export const SPANS = ['7', '14', '30'] as const;
export type Span = (typeof SPANS)[number];
export const VIEWS = ['order', 'machine'] as const;
export type View = (typeof VIEWS)[number];

const DAY = 86_400_000;
const AHEAD = 7 * 3_600_000;
/** The hours a day of the calendar is drawn for: those of the workshop, in minutes. */
const OPENS = 7 * 60 + 30;
const CLOSES = 17 * 60;

export const rightNow = (): string => new Date().toISOString();
export const addDays = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY)
    .toISOString()
    .slice(0, 10);
/** 0 is Sunday. */
export const weekday = (day: string): number =>
  new Date(`${day}T00:00:00Z`).getUTCDay();
/** The Monday of the week a day falls in. */
export const mondayOf = (day: string): string =>
  addDays(day, -((weekday(day) + 6) % 7));
export const daysFrom = (first: string, count: number): string[] =>
  Array.from({ length: count }, (_, at) => addDays(first, at));

/**
 * Where a moment stands on the calendar, in days from its first: each day is as wide as the hours of the workshop, so a moment of
 * the night is at the edge between two.
 */
export function placeOf(moment: string, first: string): number {
  const at = Date.parse(moment) + AHEAD;
  const days = Math.floor(at / DAY);
  const minutes = (at - days * DAY) / 60_000;
  return (
    days -
    Date.parse(`${first}T00:00:00Z`) / DAY +
    Math.min(Math.max((minutes - OPENS) / (CLOSES - OPENS), 0), 1)
  );
}

export interface Bar {
  /** In parts of the whole width, 0 to 1. */
  readonly left: number;
  readonly width: number;
}
/** What of a run is seen in `count` days from `first`; undefined when none is. */
export function barOf(
  run: { readonly from: string; readonly to: string },
  first: string,
  count: number,
): Bar | undefined {
  const from = Math.max(placeOf(run.from, first), 0);
  const to = Math.min(placeOf(run.to, first), count);
  return to > from
    ? { left: from / count, width: (to - from) / count }
    : undefined;
}

/** The lane of each run in its row: the first where nothing is still going on when it starts. */
export function lanesOf(
  runs: readonly { readonly from: string; readonly to: string }[],
): number[] {
  const lanes: number[] = runs.map(() => 0);
  const ends: number[] = [];
  const order = runs
    .map((run, at) => ({
      at,
      from: Date.parse(run.from),
      to: Date.parse(run.to),
    }))
    .sort((a, b) => a.from - b.from || a.to - b.to);
  for (const { at, from, to } of order) {
    const free = ends.findIndex((end) => end <= from);
    const lane = free < 0 ? ends.length : free;
    ends[lane] = to;
    lanes[at] = lane;
  }
  return lanes;
}

export interface BoardRow {
  readonly key: string;
  /** The order of the row; undefined in the view by machine. */
  readonly order?: Pick<
    BoardWork,
    'orderId' | 'number' | 'itemName' | 'end' | 'late' | 'priority'
  >;
  /** The machine of the row; null holds the work given to none. */
  readonly station?: { readonly id: string; readonly name: string } | null;
  readonly works: readonly BoardWork[];
  readonly blocks: readonly BoardBlock[];
}

/** By order, those with work in these days; by machine, every machine, so that a free one is seen, then what has none. */
export function rowsOf(board: Board, view: View): BoardRow[] {
  if (view === 'order')
    return [
      ...new Map(board.works.map((work) => [work.orderId, work])).values(),
    ].map((order) => ({
      key: order.orderId,
      order,
      works: board.works.filter(({ orderId }) => orderId === order.orderId),
      blocks: [],
    }));
  const without = board.works.filter(({ stationId }) => !stationId);
  return [
    ...board.stations.map((station) => ({
      key: station.id,
      station,
      works: board.works.filter(({ stationId }) => stationId === station.id),
      blocks: board.blocks.filter(({ stationId }) => stationId === station.id),
    })),
    ...(without.length
      ? [{ key: '', station: null, works: without, blocks: [] }]
      : []),
  ];
}
