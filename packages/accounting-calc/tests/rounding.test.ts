import { describe, expect, it } from 'vitest';
import {
  pyRound,
  roundBasedOnSmallestCurrencyFraction,
  rounded,
  toNumber,
  type RoundingMethod,
} from '../src/index.ts';
import cases from './fixtures/rounding-cases.json' with { type: 'json' };

interface RoundingCase {
  method: RoundingMethod;
  precision: number;
  value: number;
  expected: number;
}

const table = cases as RoundingCase[];

describe('rounded() against Frappe', () => {
  it('has the table', () => {
    expect(table.length).toBeGreaterThan(1000);
  });

  for (const method of ['bankers', 'bankersLegacy', 'commercial'] as const) {
    it(`gives the same double as frappe.utils.rounded for ${method}`, () => {
      const wrong = table
        .filter((row) => row.method === method)
        .filter(
          (row) =>
            rounded(row.value, row.precision, row.method) !== row.expected,
        )
        .map((row) => ({
          value: row.value,
          precision: row.precision,
          expected: row.expected,
          got: rounded(row.value, row.precision, row.method),
        }));
      expect(wrong).toEqual([]);
    });
  }
});

describe('pyRound', () => {
  it('rounds the exact binary value, ties to even, like Python round()', () => {
    expect(pyRound(0.5)).toBe(0);
    expect(pyRound(1.5)).toBe(2);
    expect(pyRound(2.5)).toBe(2);
    expect(pyRound(-2.5)).toBe(-2);
    expect(pyRound(0.125, 2)).toBe(0.12);
    expect(pyRound(0.375, 2)).toBe(0.38);
    // 2.675 is stored as 2.67499999999999982236431605997495353221893310546875
    expect(pyRound(2.675, 2)).toBe(2.67);
    expect(pyRound(1.005, 2)).toBe(1);
  });
});

describe('toNumber', () => {
  it('reads numbers like flt()', () => {
    expect(toNumber(null)).toBe(0);
    expect(toNumber(undefined)).toBe(0);
    expect(toNumber('1,234.5')).toBe(1234.5);
    expect(toNumber('abc')).toBe(0);
    expect(toNumber(7)).toBe(7);
  });
});

describe('roundBasedOnSmallestCurrencyFraction', () => {
  it('rounds to whole numbers when the currency has no smallest fraction', () => {
    expect(roundBasedOnSmallestCurrencyFraction(123.4, 0, 2, 'bankers')).toBe(
      123,
    );
    expect(roundBasedOnSmallestCurrencyFraction(123.6, 0, 2, 'bankers')).toBe(
      124,
    );
  });
  it('rounds to the smallest fraction when it has one', () => {
    expect(
      roundBasedOnSmallestCurrencyFraction(97.83, 0.05, 2, 'bankers'),
    ).toBe(97.85);
    expect(
      roundBasedOnSmallestCurrencyFraction(97.82, 0.05, 2, 'bankers'),
    ).toBe(97.8);
  });
});
