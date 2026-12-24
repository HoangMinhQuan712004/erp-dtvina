// The width the columns share must settle: a place that flips between two widths (a scrollbar comes and goes as the rows wrap
// differently) ended in React error #185 on the payment list (audit 2026-12-07). `settlePlace` lets the flip run a few times,
// then keeps the narrower width so the loop ends.
import { describe, expect, it } from 'vitest';

import { settlePlace } from '../../client/components/data-table/table-place.js';

describe('settlePlace', () => {
  it('follows a real change at once and ignores a change of one pixel', () => {
    const recent: number[] = [];
    expect(settlePlace(recent, 0, 1000, 1001)).toBe(1000);
    expect(settlePlace(recent, 10, 1000, 900)).toBe(900);
  });

  it('ends a flip between two widths on the narrower one', () => {
    const recent: number[] = [];
    let shown = 1440;
    const seen: number[] = [];
    // A scrollbar of 15px comes and goes at every pass: a loop of 200 passes is what React cuts off.
    for (let pass = 0; pass < 200; pass += 1) {
      const next = pass % 2 === 0 ? 1425 : 1440;
      shown = settlePlace(recent, pass, shown, next);
      seen.push(shown);
    }
    expect(seen.slice(-50).every((value) => value === 1425)).toBe(true);
    // The widths it handed out changed only a few times before it settled.
    const changes = seen.filter((value, i) => i > 0 && value !== seen[i - 1]);
    expect(changes.length).toBeLessThan(8);
  });

  it('is free again after a quiet moment', () => {
    const recent: number[] = [];
    let shown = 1425;
    for (let pass = 0; pass < 20; pass += 1)
      shown = settlePlace(recent, pass, shown, pass % 2 ? 1440 : 1425);
    expect(shown).toBe(1425);
    expect(settlePlace(recent, 5000, shown, 1440)).toBe(1440);
  });
});
