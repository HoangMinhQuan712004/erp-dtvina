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
  pointAt,
  readingAt,
  ROWS,
  summaryOf,
} from '../../client/pages/settings/system-status/rows.js';

/** The pure parts of the chart of Tình trạng hệ thống (docs/design/tinh-trang-2.md). */
const H = 3_600_000;
const row = (key: string) => ROWS.find((r) => r.key === key)!;
const empty = {
  uptime: [],
  uptimeMs: [],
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
  it('are nine in three groups, each with its own icon', () => {
    expect(GROUPS.map((g) => g.rows.length)).toEqual([1, 4, 4]);
    expect(ROWS).toHaveLength(9);
    expect(new Set(ROWS.map((r) => r.icon)).size).toBe(9);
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
    // Share of the range it could be opened, and the mean answer time beside it.
    const up = summaryOf(
      row('uptime'),
      { key: 'uptime', level: 'ok', code: 'ok' },
      data({
        uptime: [
          [0, 1],
          [H, 1],
          [2 * H, 0],
          [3 * H, 1],
        ],
        uptimeMs: [
          [0, 100],
          [H, 200],
        ],
      }),
    );
    expect(up?.main).toEqual({ unit: 'percent', value: 75 });
    expect(up?.sub).toEqual({ unit: 'milliseconds', value: 150 });
    // Not connected has no number to show.
    expect(
      summaryOf(
        row('uptime'),
        { key: 'uptime', level: 'ok', code: 'notConnected' },
        data({ uptime: [[0, 1]] }),
      ),
    ).toBeUndefined();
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
    expect(readingAt(row('uptime'), [0, 0.5])).toEqual({
      kind: 'state',
      state: 'partial',
    });
    expect(readingAt(row('backup'), [0, -1])).toEqual({ kind: 'failedNight' });
  });

  it('put the axis on local days, hours for one day', () => {
    const from = new Date(2026, 11, 5, 8, 0).getTime();
    const to = new Date(2026, 11, 12, 8, 0).getTime();
    const days = axisTicks('7d', from, to);
    expect(days).toHaveLength(7);
    expect(days.every((tick) => new Date(tick.at).getHours() === 0)).toBe(true);
    const hours = axisTicks(
      '24h',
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

describe('the note "Đang thu số liệu từ …"', () => {
  const data = (firstAt: string | null) =>
    ({
      range: '7d',
      from: '2026-12-05T00:00:00.000Z',
      to: '2026-12-12T00:00:00.000Z',
      stepMs: 3_600_000,
      firstAt,
      series: {},
      episodes: {},
    }) as never;

  it('shows when the numbers began after the range did, the same at every range', async () => {
    const { collectingSince } =
      await import('../../client/pages/settings/system-status/rows.js');
    expect(collectingSince(data('2026-12-11T10:00:00.000Z'))).toBe(
      Date.parse('2026-12-11T10:00:00.000Z'),
    );
    expect(collectingSince(data('2026-12-04T00:00:00.000Z'))).toBeUndefined();
    // Nothing taken yet: the note names the present.
    expect(collectingSince(data(null))).toBe(
      Date.parse('2026-12-12T00:00:00.000Z'),
    );
  });
});
