// The approval progress beside a Song song (docs/design/luong-duyet-dag.md, 7): branches that share the same earlier
// steps are one row of lanes, a run of the first shape stays a line, and "Đang chờ A và B" names at most two steps.
import { describe, expect, it } from 'vitest';

import {
  progressRows,
  waitingTitles,
  type ProgressLevel,
} from '../../client/components/approval/model.js';

const level = (index: number, after?: number[]): ProgressLevel => ({
  index,
  key: `k${index}`,
  title: `Bước ${index}`,
  status: 'waiting',
  skipReason: null,
  after,
  pass: 0,
  groups: [],
  tasks: [],
});
const t = (key: string, options?: Record<string, unknown>) =>
  key === 'luotChay.and' ? ' và ' : `${key}:${String(options?.count ?? '')}`;

describe('progressRows', () => {
  it('keeps levels without `after` as a line of single rows', () => {
    const rows = progressRows([level(0), level(1), level(2)]);
    expect(rows.map((row) => row.kind)).toEqual(['single', 'single', 'single']);
  });

  it('puts the two branches of a fork in one parallel row, then the join step after it', () => {
    const rows = progressRows([
      level(0, []),
      level(1, [0]),
      level(2, [0]),
      level(3, [1, 2]),
    ]);
    expect(rows.map((row) => row.kind)).toEqual([
      'single',
      'parallel',
      'single',
    ]);
    const fork = rows[1];
    expect(
      fork?.kind === 'parallel' && fork.lanes.map((lane) => lane.length),
    ).toEqual([1, 1]);
  });
});

describe('waitingTitles', () => {
  it('names one or two steps and counts more', () => {
    expect(waitingTitles([{ title: 'A' }], t)).toBe('A');
    expect(waitingTitles([{ title: 'A' }, { title: 'B' }], t)).toBe('A và B');
    expect(
      waitingTitles([{ title: 'A' }, { title: 'B' }, { title: 'C' }], t),
    ).toBe('luotChay.parallelCount:3');
  });
});
