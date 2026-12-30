/** When the runs of a sheet of output are proposed. Every time here is in minutes on the company's clock, from 1970. */
const DAY = 24 * 60;
const OPENS = 7 * 60 + 30;
const CLOSES = 17 * 60;
const SUNDAY = 0;
/** 1 January 1970 was a Thursday. */
const weekdayOf = (day: number): number => (day + 4) % 7;

export interface Run {
  readonly from: number;
  readonly to: number;
}

/** The last moment of work no later than this one: from 07:30 to 17:00, any day but Sunday. */
function workBefore(at: number): number {
  let day = Math.floor(at / DAY);
  let time = Math.min(at - day * DAY, CLOSES);
  while (time <= OPENS || weekdayOf(day) === SUNDAY) {
    day -= 1;
    time = CLOSES;
  }
  return day * DAY + time;
}

/**
 * The runs laid back from `end` in the hours of work. None goes over a night, which the core would count as worked: one that does
 * not fit before the morning ends the evening before, and one longer than a day of work goes on outside the hours.
 */
function inHours(takes: readonly number[], end: number): Run[] {
  const runs: Run[] = [];
  let at = end;
  for (const minutes of [...takes].reverse()) {
    if (!minutes) {
      runs.push({ from: at, to: at });
      continue;
    }
    let to = workBefore(at);
    const morning = Math.floor(to / DAY) * DAY + OPENS;
    if (minutes <= CLOSES - OPENS && to - minutes < morning)
      to = workBefore(morning);
    at = to - minutes;
    runs.push({ from: at, to });
  }
  return runs.reverse();
}

/**
 * The runs one right after the other up to `end`, at any hour, drawn closer where there is no room since `first`: down to a minute
 * each, and what is left is shared by the time they take. The last are left without a minute when even that is too much.
 */
function drawnIn(takes: readonly number[], end: number, first: number): Run[] {
  const count = takes.filter((minutes) => minutes > 0).length;
  const need = takes.reduce((all, minutes) => all + minutes, 0);
  const span = Math.min(need, Math.max(0, end - first));
  const scale = need > count ? Math.max(0, span - count) / (need - count) : 0;
  let passed = 0;
  const at = (): number => end - span + Math.min(passed, span);
  return takes.map((minutes) => {
    const from = at();
    if (minutes) passed += 1 + (minutes - 1) * scale;
    return { from, to: at() };
  });
}

/** One run for each number of minutes, none for 0: in the hours of work, or outside them when those since `first` are too few. */
export function runsOf(
  takes: readonly number[],
  end: number,
  first: number,
): Run[] {
  const runs = inHours(takes, end);
  return runs.length && runs[0].from >= first
    ? runs
    : drawnIn(takes, end, first);
}
