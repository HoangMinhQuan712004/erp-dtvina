import { topologicalOrder } from '../../../manufacturing/operation-graph.js';

/**
 * "Tự xếp lịch" of a work order: the hours of the workshop and where each operation goes in them. Every time here is in minutes on
 * the company's clock from 1970, as in `client/project/dtvina/output/times.ts`; work goes over a night, and its hours are those of
 * the day alone. Pure: `store.ts` reads what is laid out and keeps it.
 */
const DAY = 24 * 60;
const OPENS = 7 * 60 + 30;
const CLOSES = 17 * 60;
/** The company's clock is seven hours ahead, the whole year. */
const AHEAD = 7 * 60;
/** Between the end of an operation and the start of the next, of its order or on its machine: the time to change over. */
export const GAP = 15;
/** 1 January 1970 was a Thursday. */
const isSunday = (day: number): boolean => (day + 4) % 7 === 0;

export interface Run {
  readonly from: number;
  readonly to: number;
}

export interface PlanStep {
  /** Null: no machine is named, so nothing holds it up. */
  readonly station: string | null;
  readonly minutes: number;
  /** The places of the operations right before it. */
  readonly before: readonly number[];
  /** Hours that stay as they are: typed by hand, or of work begun or done. */
  readonly held: Run | null;
}

/** 07:30 of a day, `YYYY-MM-DD`. */
export const startOf = (day: string): number =>
  Date.parse(`${day}T00:00:00Z`) / 60_000 + OPENS;
export const momentOf = (minutes: number): Date =>
  new Date((minutes - AHEAD) * 60_000);
export const minutesOf = (moment: number): number =>
  Math.round(moment / 60_000) + AHEAD;

/** The first moment of work at this one or after it. */
export function workFrom(at: number): number {
  let day = Math.floor(at / DAY);
  let time = Math.max(at - day * DAY, OPENS);
  if (time >= CLOSES) {
    day += 1;
    time = OPENS;
  }
  while (isSunday(day)) {
    day += 1;
    time = OPENS;
  }
  return day * DAY + time;
}

/** When work of so many minutes ends that begins at the first moment of work after `from`. */
export function workTo(from: number, minutes: number): number {
  let at = workFrom(from);
  let left = Math.max(Math.ceil(minutes), 0);
  for (;;) {
    const evening = Math.floor(at / DAY) * DAY + CLOSES;
    if (left <= evening - at) return at + left;
    left -= evening - at;
    at = workFrom(evening);
  }
}

export const overlaps = (a: Run, b: Run): boolean =>
  a.from < b.to && a.to > b.from;

/** The first run of so many minutes that meets none of `taken`, and leaves the machine its change-over before and after each. */
function firstFree(
  taken: readonly Run[],
  earliest: number,
  minutes: number,
): Run {
  let from = workFrom(earliest);
  for (;;) {
    const run = { from, to: workTo(from, minutes) };
    const met = taken.filter((other) =>
      overlaps(run, { from: other.from - GAP, to: other.to + GAP }),
    );
    if (!met.length) return run;
    from = workFrom(Math.max(...met.map(({ to }) => to + GAP)));
  }
}

/**
 * Where each operation goes: after those before it, from `start` on, at an hour its machine is free. `busy` is what other work
 * orders hold, and when the machine stands still, by station.
 */
export function layOut(
  steps: readonly PlanStep[],
  start: number,
  busy: ReadonlyMap<string, readonly Run[]>,
): Run[] {
  const taken = new Map(
    [...busy].map(([station, runs]) => [station, [...runs]]),
  );
  const book = (station: string | null, run: Run): void => {
    if (station) taken.set(station, [...(taken.get(station) ?? []), run]);
  };
  for (const { station, held } of steps) if (held) book(station, held);
  const runs: Run[] = steps.map(
    ({ held }) => held ?? { from: start, to: start },
  );
  const order =
    topologicalOrder(steps.map(({ before }) => before)) ??
    steps.map((_, index) => index);
  for (const index of order) {
    const { station, minutes, before, held } = steps[index];
    if (held) continue;
    const ready = Math.max(start, ...before.map((at) => runs[at].to + GAP));
    runs[index] = firstFree(
      station ? (taken.get(station) ?? []) : [],
      ready,
      minutes,
    );
    book(station, runs[index]);
  }
  return runs;
}
