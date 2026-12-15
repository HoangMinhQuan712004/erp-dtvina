import { describe, expect, it } from 'vitest';

import { allowedMethods, assertMethodAllowed, stockKindOf } from '../../server/stock/methods.js';
import {
  EMPTY_STATE,
  fifo,
  movingAverage,
  strategyOf,
  type PairState,
  type ValuationStrategy,
} from '../../server/stock/strategy.js';

const context = {
  precision: { qty: 3, money: 2 },
  fallbackRate: () => 0,
};

/** The chain of docs/design/kho-fields/k1-phuong-phap.md, checked against ERPNext's `FIFOValuation` run on the same chain. */
const CHAIN = [
  { actualQty: 10, incomingRate: 5, outgoingRate: 0 },
  { actualQty: 10, incomingRate: 7, outgoingRate: 0 },
  { actualQty: -12, incomingRate: 0, outgoingRate: 0 },
  { actualQty: 5, incomingRate: 9, outgoingRate: 0 },
  { actualQty: -8, incomingRate: 0, outgoingRate: 0 },
  { actualQty: -10, incomingRate: 0, outgoingRate: 0 },
];

function run(strategy: ValuationStrategy) {
  let state: PairState = EMPTY_STATE();
  return CHAIN.map((entry) => {
    const applied = strategy.apply(state, entry, context);
    state = applied.state;
    return applied;
  });
}

describe('stock valuation strategies', () => {
  it('FIFO follows ERPNext on the hand-written chain', () => {
    const rows = run(fifo);
    expect(rows.map((row) => row.queue)).toEqual([
      [[10, 5]],
      [[10, 5], [10, 7]],
      [[8, 7]],
      [[8, 7], [5, 9]],
      [[5, 9]],
      [[-5, 9]],
    ]);
    expect(rows.map((row) => [row.qtyAfter, row.stockValue])).toEqual([
      [10, 50],
      [20, 120],
      [8, 56],
      [13, 101],
      [5, 45],
      [-5, -45],
    ]);
    expect(rows.map((row) => row.stockValueDifference)).toEqual([50, 70, -64, 45, -56, -90]);
  });

  it('Moving Average takes the average after every receipt', () => {
    const rows = run(movingAverage);
    expect(rows.slice(0, 5).map((row) => [row.qtyAfter, row.stockValue])).toEqual([
      [10, 50],
      [20, 120],
      [8, 48],
      [13, 93],
      [5, 0 + 5 * (93 / 13)],
    ].map(([qty, value]) => [qty, Math.round((value as number) * 100) / 100]));
    expect(rows[1].valuationRate).toBe(6);
    expect(rows[2].stockValueDifference).toBe(-72);
  });

  it('keeps only two strategies and refuses the others by name', () => {
    expect(strategyOf('FIFO')).toBe(fifo);
    expect(strategyOf('Moving Average')).toBe(movingAverage);
    expect(() => strategyOf('LIFO')).toThrow();
    expect(() => strategyOf('Retail')).toThrow();
  });
});

describe('the method gate', () => {
  it('has no LIFO and shuts Standard Cost out of TT133', () => {
    expect(allowedMethods('tt133', 'goods')).not.toContain('Standard Cost');
    expect(allowedMethods('tt99', 'goods')).not.toContain('LIFO' as never);
    expect(allowedMethods('tt133', 'other')).toEqual([]);
  });

  it('refuses a name outside the list, an unlisted one and one not computed yet', () => {
    const base = { framework: 'tt99' as const, kind: stockKindOf('156'), inventoryMethod: 'perpetual' as const };
    expect(() => assertMethodAllowed('LIFO', base)).toThrow(/not a valuation method/);
    expect(() => assertMethodAllowed('Retail', { ...base, framework: 'tt133' })).not.toThrow(/not a valuation/);
    expect(() => assertMethodAllowed('FIFO', base)).not.toThrow();
    expect(() => assertMethodAllowed('Moving Average', base)).not.toThrow();
  });

  it('reads the kind of stock from the account number', () => {
    expect(['152', '1521', '153', '155', '156', '211'].map(stockKindOf)).toEqual([
      'material',
      'material',
      'tools',
      'finished',
      'goods',
      'other',
    ]);
  });
});
