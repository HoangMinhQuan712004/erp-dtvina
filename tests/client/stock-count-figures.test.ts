// K57b: the difference of a count line (client/pages/stock/count/model.ts), the figures a person reads while counting.
import { describe, expect, it } from 'vitest';

import { figuresOf } from '../../client/pages/stock/count/model.js';

const line = (values: Record<string, string>) => ({ key: 'line', values });

describe('figuresOf of a count line', () => {
  it('values the extra piece at the book rate when no rate is typed', () => {
    const figures = figuresOf(line({ currentQty: '3', currentValuationRate: '100', qty: '4' }));
    expect(figures.diffQty).toBe(1);
    expect(figures.diffValue).toBe(100);
  });

  it('revalues the whole count when a rate is typed: 4 at 1.200.000 against 3 at the book 100', () => {
    // This is the figure of the sample count: 4 x 1,200,000 - 3 x 100 = 4,799,700, not 1 x 1,200,000.
    const figures = figuresOf(
      line({ currentQty: '3', currentValuationRate: '100', valuationRate: '1200000', qty: '4' }),
    );
    expect(figures.diffQty).toBe(1);
    expect(figures.rate).toBe(1_200_000);
    expect(figures.diffValue).toBe(4_799_700);
  });

  it('keeps the book figure of a line nobody counted', () => {
    const figures = figuresOf(line({ currentQty: '3', currentValuationRate: '100' }));
    expect(figures.state).toBe('uncounted');
    expect(figures.diffValue).toBe(0);
  });
});
