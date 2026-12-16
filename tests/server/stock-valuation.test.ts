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

  it('knows seven strategies (K1c adds Specific Identification) and refuses the others by name', () => {
    expect(strategyOf('FIFO')).toBe(fifo);
    expect(strategyOf('Moving Average')).toBe(movingAverage);
    for (const name of ['Weighted Average (Period)', 'Retail', 'Standard Cost', 'Book Rate'])
      expect(strategyOf(name).name).toBe(name);
    expect(() => strategyOf('LIFO')).toThrow();
    expect(strategyOf('Specific Identification').name).toBe('Specific Identification');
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

describe('the method gate for the four methods of K1b', () => {
  const kinds = {
    material: stockKindOf('152'),
    tools: stockKindOf('153'),
    finished: stockKindOf('155'),
    goods: stockKindOf('156'),
    other: stockKindOf('211'),
  };
  const open = (framework: 'tt99' | 'tt133', kind: keyof typeof kinds, inventoryMethod: 'perpetual' | 'periodic' = 'perpetual') =>
    allowedMethods(framework, kinds[kind], inventoryMethod);

  it('Weighted Average (Period) is open to every named kind under both regimes and both inventory methods', () => {
    for (const kind of ['material', 'tools', 'finished', 'goods'] as const)
      for (const method of ['perpetual', 'periodic'] as const) {
        expect(open('tt99', kind, method)).toContain('Weighted Average (Period)');
        expect(open('tt133', kind, method)).toContain('Weighted Average (Period)');
      }
  });

  it('Retail: TT99 every kind, TT133 the goods (156) only', () => {
    expect(open('tt99', 'material')).toContain('Retail');
    expect(open('tt133', 'goods')).toContain('Retail');
    for (const kind of ['material', 'tools', 'finished'] as const) expect(open('tt133', kind)).not.toContain('Retail');
  });

  it('Standard Cost: TT99 and perpetual only', () => {
    expect(open('tt99', 'goods')).toContain('Standard Cost');
    expect(open('tt133', 'goods')).not.toContain('Standard Cost');
    expect(open('tt99', 'goods', 'periodic')).not.toContain('Standard Cost');
  });

  it('Book Rate: 152 and 155 only, perpetual only, under both regimes', () => {
    for (const framework of ['tt99', 'tt133'] as const) {
      expect(open(framework, 'material')).toContain('Book Rate');
      expect(open(framework, 'finished')).toContain('Book Rate');
      expect(open(framework, 'goods')).not.toContain('Book Rate');
      expect(open(framework, 'tools')).not.toContain('Book Rate');
      expect(open(framework, 'material', 'periodic')).not.toContain('Book Rate');
    }
  });

  it('refuses Book Rate on goods by the gate, and lets Specific Identification through (K1c; the item must be kept by batch)', () => {
    const base = { framework: 'tt99' as const, inventoryMethod: 'perpetual' as const };
    expect(() => assertMethodAllowed('Book Rate', { ...base, kind: kinds.goods })).toThrow(/not a method the circular allows/);
    expect(() => assertMethodAllowed('Book Rate', { ...base, kind: kinds.material })).not.toThrow();
    expect(() => assertMethodAllowed('Standard Cost', { ...base, framework: 'tt133', kind: kinds.goods })).toThrow(/not a method the circular allows/);
    expect(() => assertMethodAllowed('Specific Identification', { ...base, kind: kinds.goods })).not.toThrow();
  });
});
