import { describe, expect, it } from 'vitest';

import type {
  SystemCheck,
  SystemPoint,
  SystemSeries,
} from '../../client/hooks/use-system-status.js';
import {
  linePaths,
  scaleOf,
} from '../../client/pages/settings/system-status/geometry.js';
import {
  axisTicks,
  GROUPS,
  PAGE_ORDER,
  pointAt,
  readingAt,
  ROWS,
  summaryOf,
} from '../../client/pages/settings/system-status/rows.js';

/** The pure parts of the chart of Tình trạng hệ thống (docs/design/tinh-trang-2.md). */
const H = 3_600_000;
const row = (key: string) => ROWS.find((r) => r.key === key)!;
const empty = {
  disk: [],
  ram: [],
  cpu: [],
  dbSize: [],
  dbConnections: [],
  errors: [],
  jobsFailed: [],
  emailFailed: [],
  backup: [],
} as const;
const data = (series: Partial<SystemSeries['series']>): SystemSeries => ({
  range: '7d',
  from: new Date(0).toISOString(),
  to: new Date(10 * H).toISOString(),
  stepMs: H,
  series: { ...empty, ...series },
  episodes: { ...empty } as never,
});

describe('the rows', () => {
  it('are ten in two groups, each with its own icon, and the page orders every one', () => {
    expect(GROUPS.map((g) => g.rows.length)).toEqual([4, 6]);
    expect(ROWS).toHaveLength(10);
    expect(new Set(ROWS.map((r) => r.icon)).size).toBe(10);
    expect([...PAGE_ORDER].sort()).toEqual(ROWS.map((r) => r.key).sort());
  });

  it('say the number of now for a level and the total of the range for a count', () => {
    const disk: SystemCheck = {
      key: 'disk',
      level: 'ok',
      code: 'ok',
      params: { used: 48 },
    };
    expect(summaryOf(row('disk'), disk, data({}))?.main).toEqual({
      unit: 'percent',
      value: 48,
    });
    const points: SystemPoint[] = [
      [0, 2],
      [H, 0],
      [2 * H, 3],
    ];
    expect(
      summaryOf(row('errors'), undefined, data({ errors: points }))?.main,
    ).toEqual({ unit: 'errors', value: 5 });
  });

  it('find the point under the pointer, and none inside a gap in the data', () => {
    const points: SystemPoint[] = [
      [0, 1],
      [H, 2],
      [5 * H, 9],
    ];
    expect(pointAt(points, H, 0.5 * H)?.[1]).toBe(1);
    expect(pointAt(points, H, 1.9 * H)?.[1]).toBe(2);
    expect(pointAt(points, H, 3 * H)).toBeUndefined();
    expect(pointAt(points, H, 5.2 * H)?.[1]).toBe(9);
    expect(readingAt(row('backup'), [0, -1])).toEqual({ kind: 'failedNight' });
  });

  it('put the axis on local days, hours for one day', () => {
    const from = new Date(2026, 11, 5, 8, 0).getTime();
    const to = new Date(2026, 11, 12, 8, 0).getTime();
    const days = axisTicks(from, to);
    expect(days).toHaveLength(7);
    expect(days.every((tick) => new Date(tick.at).getHours() === 0)).toBe(true);
    const hours = axisTicks(
      new Date(2026, 11, 11, 8, 30).getTime(),
      new Date(2026, 11, 12, 8, 30).getTime(),
    );
    expect(hours.map((tick) => new Date(tick.at).getHours())).toEqual([
      12, 16, 20, 0, 4, 8,
    ]);
  });
});

describe('the drawing', () => {
  const span = { from: 0, to: 10 * H };
  it('scales a share from 0 to 100 and a size to its own range', () => {
    expect(scaleOf(row('cpu'), [[0, 5]])).toEqual({ min: 0, max: 100 });
    const size = scaleOf(row('database'), [
      [0, 400],
      [H, 410],
    ]);
    expect(size.min).toBeGreaterThan(300);
    expect(size.max).toBeGreaterThan(410);
    // A column of one error is still tall enough to see.
    expect(scaleOf(row('errors'), [[0, 1]]).max).toBe(3);
  });

  it('breaks a line where the data has a gap, so a missing stretch is not drawn as a flat run', () => {
    const { line } = linePaths(
      [
        [0, 10],
        [H, 20],
        [6 * H, 30],
      ],
      H,
      span,
      { min: 0, max: 100 },
      56,
    );
    expect(line.match(/M/gu)).toHaveLength(2);
    expect(linePaths([], H, span, { min: 0, max: 100 }, 56).line).toBe('');
  });
});

describe('the span of the axis', () => {
  it('begins the axis at the first number, never shows less than three hours, and names the smallest range that holds the numbers', async () => {
    const { spanOf, rangeCovering } =
      await import('../../client/pages/settings/system-status/rows.js');
    const to = '2026-12-12T00:00:00.000Z';
    const at = (firstAt: string | null) =>
      spanOf({ from: '2026-12-05T00:00:00.000Z', to, firstAt }, '7d');
    expect(at('2026-12-11T10:00:00.000Z').from).toBe(
      Date.parse('2026-12-11T10:00:00.000Z'),
    );
    // Only twenty minutes of numbers: three hours of axis, not a dot at the edge of seven days.
    expect(at('2026-12-11T23:40:00.000Z').from).toBe(
      Date.parse('2026-12-11T21:00:00.000Z'),
    );
    expect(at('2026-12-01T00:00:00.000Z').from).toBe(
      Date.parse('2026-12-05T00:00:00.000Z'),
    );
    expect(at(null).from).toBe(Date.parse('2026-12-05T00:00:00.000Z'));
    const now = Date.parse(to);
    expect(rangeCovering(null, now)).toBe('24h');
    expect(rangeCovering('2026-12-11T10:00:00.000Z', now)).toBe('24h');
    expect(rangeCovering('2026-12-09T00:00:00.000Z', now)).toBe('7d');
    expect(rangeCovering('2026-11-20T00:00:00.000Z', now)).toBe('30d');
    expect(rangeCovering('2026-08-01T00:00:00.000Z', now)).toBe('90d');
  });
});
