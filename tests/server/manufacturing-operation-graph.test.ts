import { describe, expect, test } from 'vitest';

import {
  descendantsOf,
  directPredecessors,
  graphLoss,
  isGraph,
  isStraight,
  longestPath,
  normalizeSteps,
} from '../../server/manufacturing/operation-graph.js';

const rows = (...previous: (string | null)[]) =>
  previous.map((value, index) => ({ sequence: index + 1, previous: value }));

/** The mould of the mock: design; then mill cavity → spark, mill core → grind, drill; then assemble, try. */
const MOULD = rows('0', '1', '1', '1', '2', '3', '4,5,6', '7');
const HOURS = [8, 12, 9, 4, 6, 3, 8, 4].map((hours) => hours * 60);

describe('operations joined in branches', () => {
  test('a mould: 54 machine hours, 38 at the fastest, the cavity path', () => {
    const before = directPredecessors(MOULD);
    const path = longestPath(before, HOURS);
    expect(path.total).toBe(54 * 60);
    expect(path.minutes).toBe(38 * 60);
    expect([...path.rows].sort()).toEqual([0, 1, 4, 6, 7]);
    expect(isStraight(before)).toBe(false);
  });

  test('data of before the branches waits for the nearest smaller sequence', () => {
    const old = [1, 2, 2, 3].map((sequence) => ({ sequence, previous: null }));
    expect(isGraph(old)).toBe(false);
    expect(directPredecessors(old)).toEqual([[], [0], [0], [1, 2]]);
    expect(isStraight(directPredecessors(rows(null, null, null)))).toBe(true);
  });

  test('numbered in topological order, the references moved', () => {
    const done = normalizeSteps([
      { sequence: 1, previous: '2' },
      { sequence: 2, previous: '0' },
    ]);
    expect(done).toEqual({ order: [1, 0], previous: ['0', '1'] });
  });

  test('a loop, itself, a row that is not there and a join twice are refused', () => {
    const code = (...previous: string[]) => {
      const done = normalizeSteps(
        rows(...previous) as never,
      ) as { problem?: { code: string } };
      return done.problem?.code;
    };
    expect(code('2', '1')).toBe('cycle');
    expect(code('1')).toBe('self');
    expect(code('0', '9')).toBe('unknown');
    expect(code('0', '1,1')).toBe('duplicate');
  });

  test('what comes after, however far', () => {
    expect([...descendantsOf(directPredecessors(MOULD), 2)].sort()).toEqual([
      5, 6, 7,
    ]);
  });

  test('where branches meet, a loss is not counted twice', () => {
    // 1 → (2, 3) → 4, a loss of one unit in the first row only.
    const before = directPredecessors(rows('0', '1', '1', '2,3'));
    const loss = graphLoss(before, [
      { completed: 9, loss: 1 },
      { completed: 9, loss: 0 },
      { completed: 9, loss: 0 },
      { completed: 9, loss: 0 },
    ]);
    expect(loss.before).toEqual([0, 1, 1, 1]);
    expect(loss.end).toBe(1);
  });

  test('two branches that both lose take the larger', () => {
    const before = directPredecessors(rows('0', '1', '1', '2,3'));
    const loss = graphLoss(before, [
      { completed: 10, loss: 0 },
      { completed: 8, loss: 2 },
      { completed: 7, loss: 3 },
      { completed: 7, loss: 0 },
    ]);
    expect(loss.end).toBe(3);
  });
});
