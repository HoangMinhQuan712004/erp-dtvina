// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { evaluateFormula, FormulaError } from '../../server/stock/quality-formula.js';
import { judgeReading, parseReading } from '../../server/stock/quality-readings.js';

/** The acceptance formula and the judgement of a reading (quality_inspection.py), without a database. */
const scope = { reading_1: 78, reading_2: 81, reading_3: 76, mean: 78.3, reading_value: 'Chua nhẹ' };

describe('acceptance formula', () => {
  it('reads comparisons, and, or, not and brackets', () => {
    expect(evaluateFormula('mean >= 75', scope)).toBe(true);
    expect(evaluateFormula('mean >= 75 and reading_1 > 79', scope)).toBe(false);
    expect(evaluateFormula('mean >= 90 or reading_2 == 81', scope)).toBe(true);
    expect(evaluateFormula('not (reading_3 < 70)', scope)).toBe(true);
    expect(evaluateFormula('(reading_1 + reading_2) / 2 > 79', scope)).toBe(true);
  });

  it('chains comparisons as Python does', () => {
    expect(evaluateFormula('70 < mean <= 80', scope)).toBe(true);
    expect(evaluateFormula('70 < mean < 78', scope)).toBe(false);
  });

  it('reads text and lists', () => {
    expect(evaluateFormula("reading_value == 'Chua nhẹ'", scope)).toBe(true);
    expect(evaluateFormula("reading_value in ('Chua nhẹ', 'Ngọt')", scope)).toBe(true);
    expect(evaluateFormula("reading_value not in ['Mốc']", scope)).toBe(true);
  });

  it('names an unknown reading and refuses anything that is not a formula', () => {
    expect(() => evaluateFormula('reading_11 > 1', scope)).toThrowError(FormulaError);
    try {
      evaluateFormula('foo > 1', scope);
    } catch (error) {
      expect((error as FormulaError).kind).toBe('name');
    }
    for (const bad of ['__import__("os")', 'mean >', 'mean ; 1', 'process.exit()', '1 / 0', '(mean']) {
      expect(() => evaluateFormula(bad, scope)).toThrowError(FormulaError);
    }
  });
});

describe('readings', () => {
  it('reads a number the way the application writes it', () => {
    expect(parseReading('7,5')).toBe(7.5);
    expect(parseReading('1.250,5')).toBe(1250.5);
    expect(parseReading('1.250')).toBe(1250);
    expect(parseReading('7.5')).toBe(7.5);
    expect(parseReading('-3')).toBe(-3);
    expect(parseReading('abc')).toBeNull();
    expect(parseReading('7,5,1')).toBeNull();
    expect(parseReading('')).toBeNull();
  });

  const number = { numeric: true, minValue: 0, maxValue: 7.5 };
  it('accepts a number row when every reading is in the range, rejects one outside, and a row with none', () => {
    expect(judgeReading({ ...number, reading1: '7,1', reading2: '7,4' }, 0)).toBe('Accepted');
    expect(judgeReading({ ...number, reading1: '7,1', reading2: '8,2' }, 0)).toBe('Rejected');
    expect(judgeReading({ ...number }, 0)).toBe('Rejected');
  });

  it('compares the text of a row that is not a number with the standard', () => {
    expect(judgeReading({ numeric: false, value: 'Chua nhẹ', readingValue: 'Chua nhẹ' }, 0)).toBe('Accepted');
    expect(judgeReading({ numeric: false, value: 'Chua nhẹ', readingValue: 'Mốc' }, 0)).toBe('Rejected');
  });

  it('judges by the formula, with mean of what was typed', () => {
    const row = { numeric: true, formulaBasedCriteria: true, acceptanceFormula: 'mean >= 75', reading1: '78', reading2: '81', reading3: '76' };
    expect(judgeReading(row, 0)).toBe('Accepted');
    expect(judgeReading({ ...row, reading3: '60' }, 0)).toBe('Rejected');
  });

  it('keeps the status of a row judged by hand and refuses a reading that is not a number', () => {
    expect(judgeReading({ ...number, manualInspection: true, status: 'Accepted', reading1: '99' }, 0)).toBe('Accepted');
    expect(() => judgeReading({ ...number, reading1: 'abc' }, 2)).toThrowError(/not a number/u);
  });
});
