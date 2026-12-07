import { describe, expect, it } from 'vitest';

import {
  clampWidth,
  MAX_COLUMN_WIDTH,
  resolveColumns,
  sameRowSet,
  toSettings,
} from '#components/data-table/column-settings';

const declared = ['number', 'status', 'kind', 'date', 'total'];

describe('pinned columns: what is saved and read back', () => {
  it('hiding one column and pinning another in one update keeps both after a reload', () => {
    const before = resolveColumns(declared, null);
    const next = {
      ...before,
      hidden: new Set(['date']),
      pinned: new Set(['status']),
    };
    const saved = toSettings(declared, next);
    expect(saved).toEqual({ hidden: ['date'], pinned: ['status'] });
    const after = resolveColumns(declared, saved);
    expect([...after.hidden]).toEqual(['date']);
    expect([...after.pinned]).toEqual(['status']);
  });

  it('keeps a hidden column hidden when columns that were default-hidden stay in the set', () => {
    const defaultHidden = ['total'];
    const before = resolveColumns(declared, null, defaultHidden);
    const next = {
      ...before,
      hidden: new Set([...before.hidden, 'date']),
      pinned: new Set(['number']),
    };
    const saved = toSettings(declared, next, defaultHidden);
    const after = resolveColumns(declared, saved, defaultHidden);
    expect(new Set(after.hidden)).toEqual(new Set(['total', 'date']));
    expect([...after.pinned]).toEqual(['number']);
  });

  it('a pinned column that is also hidden is not dropped from the saved pins', () => {
    const before = resolveColumns(declared, null);
    const saved = toSettings(declared, {
      ...before,
      hidden: new Set(['status']),
      pinned: new Set(['status']),
    });
    expect(saved).toEqual({ hidden: ['status'], pinned: ['status'] });
  });

  it('a width is clamped to the grid’s own 600px ceiling (ERPNext: 60 to 600)', () => {
    expect(MAX_COLUMN_WIDTH).toBe(600);
    expect(clampWidth(5000)).toBe(600);
    expect(clampWidth(473)).toBe(473);
    const after = resolveColumns(declared, { widths: { status: 1800 } });
    expect(after.widths.status).toBe(600);
  });
});

describe('sorting a list does not measure it again', () => {
  const a = { id: 'a', original: { id: 'a', total: 1 } };
  const b = { id: 'b', original: { id: 'b', total: 2 } };
  const c = { id: 'c', original: { id: 'c', total: 3 } };
  it('the same rows in another order are the same rows', () => {
    expect(sameRowSet([a, b, c], [c, a, b])).toBe(true);
  });
  it('rows built again with the same values are the same rows', () => {
    expect(
      sameRowSet([a, b], [{ id: 'a', original: { id: 'a', total: 1 } }, b]),
    ).toBe(true);
  });
  it('other values, other rows or no earlier list are measured again', () => {
    expect(
      sameRowSet([a, b], [{ id: 'a', original: { id: 'a', total: 9 } }, b]),
    ).toBe(false);
    expect(sameRowSet([a, b], [a, b, c])).toBe(false);
    expect(sameRowSet([a, b], [a, c])).toBe(false);
    expect(sameRowSet(null, [a])).toBe(false);
    expect(
      sameRowSet(
        [{ id: 'a', original: { cell: { text: 'x' } } }],
        [{ id: 'a', original: { cell: { text: 'x' } } }],
      ),
    ).toBe(false);
  });
});
