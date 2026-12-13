import { describe, expect, it } from 'vitest';

import {
  cellLevel,
  hourCells,
  STRIP_HOURS,
} from '../../client/pages/settings/system-status/strip.js';
import { pointLevel } from '../../server/system-status/series.js';

const H = 3_600_000;
const NOW = Date.UTC(2026, 11, 12, 18, 40);
const HOUR_NOW = Math.floor(NOW / H) * H;

describe('the hourly strip', () => {
  it('has 24 cells ending at the hour now, an hour with no number is not measured', () => {
    const cells = hourCells('errors', [[HOUR_NOW - 2 * H + 600_000, 3]], NOW);
    expect(cells).toHaveLength(STRIP_HOURS);
    expect(cells.at(-1)!.at).toBe(HOUR_NOW);
    expect(cells.at(-3)).toMatchObject({ level: 'warn', value: 3 });
    expect(cells.at(-2)!.level).toBe('none');
    expect(cells[0]!.at).toBe(HOUR_NOW - 23 * H);
  });

  it('adds the counts of an hour and averages the levels', () => {
    const six = Array.from({ length: 6 }, (_, i): [number, number] => [
      HOUR_NOW - H + i * 600_000,
      2,
    ]);
    expect(hourCells('errors', six, NOW).at(-2)).toMatchObject({
      level: 'down',
      value: 12,
    });
    const cpu = six.map(([at], i): [number, number] => [at, i < 3 ? 90 : 30]);
    expect(hourCells('cpu', cpu, NOW).at(-2)).toMatchObject({
      level: 'ok',
      value: 60,
    });
  });

  it('judges a number the way the server does', () => {
    for (const [series, values] of [
      ['disk', [10, 86, 96]],
      ['cpu', [10, 81, 96]],
      ['errors', [0, 1, 10]],
      ['jobsFailed', [0, 1]],
      ['storageOk', [1, 0.8, 0]],
      ['aiOk', [1, 0]],
      ['dbConnections', [10, 81]],
    ] as const)
      for (const value of values)
        expect(cellLevel(series, value), `${series} ${value}`).toBe(
          pointLevel(series, value),
        );
  });
});
