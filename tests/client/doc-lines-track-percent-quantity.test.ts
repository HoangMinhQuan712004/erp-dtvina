import { describe, expect, it } from 'vitest';

import { trackOf } from '#components/document-form/doc-lines-track';
import type { DocLineColumn } from '#components/document-form/doc-lines';

const column = (role: DocLineColumn['role'], width?: string): DocLineColumn =>
  ({ key: role, header: role, role, width }) as unknown as DocLineColumn;

describe('trackOf: percent and quantity columns', () => {
  it('never lets a percent column be narrower than "100 %" needs', () => {
    expect(trackOf(column('percent'))).toBe('5.5rem');
    expect(trackOf(column('percent', '4rem'))).toBe('5.5rem');
    expect(trackOf(column('percent', '6rem'))).toBe('6rem');
  });

  it('lets a quantity column grow to its figure and unit instead of breaking the line', () => {
    expect(trackOf(column('quantity', '6rem'))).toBe(
      'minmax(6rem,max-content)',
    );
    expect(trackOf(column('quantity'))).toBe('minmax(6rem,max-content)');
  });

  it('lets a price column grow to the figure in its box (the input sizes to its value)', () => {
    expect(trackOf(column('rate', '7rem'))).toBe(
      'minmax(var(--doc-money,5rem),max-content)',
    );
    expect(trackOf(column('rate'))).toBe(
      'minmax(var(--doc-money,5rem),max-content)',
    );
    // A table that asks for more (a journal's 9rem) gets the floor (5rem): the box grows with its figure, the name column keeps the rest.
    expect(trackOf(column('rate', '9rem'))).toBe(
      'minmax(var(--doc-money,5rem),max-content)',
    );
    expect(trackOf(column('rate', 'minmax(9rem,max-content)'))).toBe(
      'minmax(9rem,max-content)',
    );
  });
});
