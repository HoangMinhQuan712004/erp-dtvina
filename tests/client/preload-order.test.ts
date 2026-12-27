import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  isScreen,
  mostVisited,
  visited,
} from '../../client/routing/frequent-screens.js';

/** .agents/rules/performance.md: a preload never takes the connections ahead of the screen being opened. */
describe('preloading', () => {
  it.each(['create-warmup', 'record-warmup', 'frequent-screens'])(
    '%s waits until nothing is downloading, not only for a free main thread',
    (name) => {
      const source = readFileSync(`client/routing/${name}.ts`, 'utf8');
      expect(source).toContain('whenQuiet(');
      expect(source).not.toContain('requestIdleCallback');
    },
  );

  it('keeps the five screens a person opens most', () => {
    let counts: Record<string, number> = {};
    for (const [times, path] of [
      [3, '/sales/orders'],
      [1, '/a'],
      [1, '/b'],
      [1, '/c'],
      [1, '/d'],
      [2, '/stock/items'],
    ] as const)
      for (let i = 0; i < times; i += 1) counts = visited(counts, path);
    expect(mostVisited(counts).slice(0, 2)).toEqual([
      '/sales/orders',
      '/stock/items',
    ]);
    expect(mostVisited(counts)).toHaveLength(5);
  });

  it('counts screens only, not records or new papers', () => {
    expect(isScreen('/sales/orders')).toBe(true);
    expect(isScreen('/sales/orders/new')).toBe(false);
    expect(isScreen('/sales/orders/9aa71b96-fde5-4944-a614-92260eeae23f')).toBe(
      false,
    );
  });
});
