import { describe, expect, it } from 'vitest';

import {
  barcodeProblem,
  gs1CheckDigit,
} from '../../server/catalogs/barcode-types.js';

describe('barcode check digits (K57a)', () => {
  it('computes the GS1 check digit', () => {
    expect(gs1CheckDigit('400638133393')).toBe('1');
    expect(gs1CheckDigit('629104150021')).toBe('3');
  });

  it('accepts a right EAN-13 and says what the digit should be for a wrong one', () => {
    expect(barcodeProblem('ean13', '4006381333931')).toBeNull();
    expect(barcodeProblem('ean13', '4006381333930')).toEqual({
      kind: 'checkDigit',
      expected: '1',
    });
  });

  it('refuses a code of the wrong shape for its type', () => {
    expect(barcodeProblem('ean13', '12345')).toEqual({ kind: 'shape' });
    expect(barcodeProblem('ean13', 'ABCDEFGHIJKLM')).toEqual({ kind: 'shape' });
  });

  it('checks ISBN-10 and CODE-39 by their own rules and leaves GS1 alone', () => {
    expect(barcodeProblem('isbn10', '0306406152')).toBeNull();
    expect(barcodeProblem('isbn10', '0306406153')).toEqual({
      kind: 'checkDigit',
      expected: '2',
    });
    expect(barcodeProblem('code39', 'ABC-123')).toBeNull();
    expect(barcodeProblem('code39', 'abc')).toEqual({ kind: 'shape' });
    expect(barcodeProblem('gs1', '(01)12345')).toBeNull();
  });
});
