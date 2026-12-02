// How spare table width is shared (docs/design/table.md, "Bề rộng dư"; owner, 2026-11-28): the name column first, then the
// text columns, and only what no column can take stays with the filler cell.
import { describe, expect, it } from 'vitest';

import { growColumns } from '../../client/components/data-table/column-settings.js';

describe('growColumns', () => {
  it('gives the first group the room first, up to its cap, and the rest to the next group', () => {
    const grown = growColumns(
      { name: 200, note: 100, status: 90 },
      [
        { ids: ['name'], cap: () => 480 },
        { ids: ['note', 'status'], cap: (_id, width) => width * 2 },
      ],
      500,
    );
    expect(grown.name).toBe(480);
    // 500 - 280 leaves 220 for the others, but each can only double: 100 -> 200 and 90 -> 180, 30 stays with the filler.
    expect(grown.note).toBe(200);
    expect(grown.status).toBe(180);
  });

  it('keeps the room no column can take for the filler, and never shrinks a column', () => {
    const grown = growColumns(
      { name: 500, status: 100 },
      [{ ids: ['name', 'status'], cap: () => 480 }],
      300,
    );
    expect(grown.name).toBeUndefined();
    expect(grown.status).toBe(400);
  });

  it('shares evenly and ignores a column that was not measured', () => {
    const grown = growColumns(
      { a: 100, b: 100 },
      [{ ids: ['a', 'b', 'missing'], cap: () => 1000 }],
      101,
    );
    expect(grown.missing).toBeUndefined();
    expect((grown.a ?? 100) + (grown.b ?? 100)).toBe(301);
  });

  it('does nothing without spare room', () => {
    expect(
      growColumns({ a: 100 }, [{ ids: ['a'], cap: () => 1000 }], 0),
    ).toEqual({});
  });

  it('hands room left past every cap to the overflow columns in proportion, leaving the filler only odd pixels', () => {
    // Two columns at their caps on a 1850px place (Tên 480 + Loại 320, minus 40 for the gear): about 1000px is left.
    const widths = { name: 480, kind: 320 };
    const groups = [
      { ids: ['name'], cap: () => 480 },
      { ids: ['kind'], cap: (_id: string, width: number) => width },
    ];
    const slack = 1850 - 40 - 800;
    const grown = growColumns(widths, groups, slack, ['name', 'kind']);
    const sum = (grown.name ?? 480) + (grown.kind ?? 320);
    expect(1850 - 40 - sum).toBeLessThan(5);
    expect(grown.name! / grown.kind!).toBeCloseTo(1.5, 1);
  });

  it('does the same for three columns, and leaves the table as it was without overflow columns', () => {
    const widths = { a: 320, b: 320, c: 200 };
    const groups = [{ ids: ['a', 'b', 'c'], cap: (_id: string, width: number) => width }];
    const grown = growColumns(widths, groups, 1000, ['a', 'b', 'c']);
    const total = (grown.a ?? 320) + (grown.b ?? 320) + (grown.c ?? 200);
    expect(840 + 1000 - total).toBeLessThan(5);
    expect(growColumns(widths, groups, 1000)).toEqual({});
  });
});
