// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { pageByGroups } from '../../server/accounting/reports/shared.js';

/** Rows of groups `sizes` (group `g0`, `g1`…), each row naming its group. */
const rowsOf = (...sizes: number[]): string[] =>
  sizes.flatMap((size, group) =>
    Array.from({ length: size }, () => `g${group}`),
  );
const pagesOf = (rows: string[], limit: number) => {
  const first = pageByGroups(rows, (row) => row, 1, limit);
  return Array.from({ length: first.pageCount }, (_, index) =>
    pageByGroups(rows, (row) => row, index + 1, limit),
  );
};

describe('pageByGroups: pages that never cut a group across', () => {
  it('adds whole groups until the page holds the limit, and may run to the end of its last group', () => {
    const rows = rowsOf(4, 4, 4, 4, 4);
    const pages = pagesOf(rows, 10);
    // 4 + 4 = 8 < 10, a third group makes 12 <= 15: the page closes at 12.
    expect(pages.map((page) => page.end - page.start)).toEqual([12, 8]);
    expect(
      pages.every((page) =>
        page.segments.every(
          (segment) => !segment.continued && segment.complete,
        ),
      ),
    ).toBe(true);
  });

  it('moves a group to the next page when it would pass limit * 1.5', () => {
    const rows = rowsOf(8, 8);
    const pages = pagesOf(rows, 10);
    expect(pages.map((page) => page.end - page.start)).toEqual([8, 8]);
  });

  it('cuts a group larger than limit * 1.5 into pages of the limit and says which part it is', () => {
    const rows = rowsOf(2, 35, 3);
    const pages = pagesOf(rows, 10);
    const sizes = pages.map((page) => page.end - page.start);
    expect(sizes.reduce((a, b) => a + b, 0)).toBe(rows.length);
    const big = pages
      .flatMap((page) => page.segments)
      .filter((segment) => segment.key === 'g1');
    expect(big.map((segment) => segment.continued)).toEqual([
      false,
      true,
      true,
      true,
    ]);
    expect(big.map((segment) => segment.complete)).toEqual([
      false,
      false,
      false,
      true,
    ]);
    expect(big.every((segment) => segment.size === 35)).toBe(true);
    // The pages are contiguous and cover every row once.
    let at = 0;
    for (const page of pages) {
      expect(page.start).toBe(at);
      at = page.end;
    }
    expect(at).toBe(rows.length);
  });

  it('is the same page every time, holds a page past the end to the last one, and is one empty page for no rows', () => {
    const rows = rowsOf(5, 5, 5);
    expect(pageByGroups(rows, (row) => row, 2, 5)).toEqual(
      pageByGroups(rows, (row) => row, 2, 5),
    );
    expect(pageByGroups(rows, (row) => row, 99, 5).page).toBe(3);
    const none = pageByGroups([], (row: string) => row, 1, 5);
    expect(none).toMatchObject({ page: 1, pageCount: 1, start: 0, end: 0 });
  });
});
