// A figure is formatted by a formatter made once per language: making one cost 15 ms at CPU x4 and a line's panel formats a
// dozen figures each time it is worked out (opening a line of an approved 20-line invoice, 256 ms, a third of it in
// `new Intl.NumberFormat`; .agents/rules/performance.md, "Browser" item 11).
import { describe, expect, it, vi } from 'vitest';

import {
  formatAmount,
  parseAmount,
} from '../../client/pages/catalogs/form-model.js';

describe('formatting figures', () => {
  it('makes one formatter per language, not one per figure', () => {
    const real = Intl.NumberFormat;
    const made = vi.fn();
    class Counting extends real {
      constructor(...args: ConstructorParameters<typeof Intl.NumberFormat>) {
        super(...args);
        made();
      }
    }
    vi.stubGlobal('Intl', { ...Intl, NumberFormat: Counting });
    try {
      // A language no earlier test of this file used, so the first call must make its formatter.
      for (let at = 0; at < 50; at += 1) formatAmount(`${at}.5`, 'de-DE');
      for (let at = 0; at < 50; at += 1) parseAmount('1.234,5', 'de-DE');
      expect(made.mock.calls.length).toBeLessThanOrEqual(2);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(formatAmount('1234.5', 'en-US')).toBe('1,234.5');
    expect(formatAmount('1234.5', 'vi-VN')).toBe('1.234,5');
    expect(parseAmount('50.000.000', 'vi-VN')).toBe('50000000');
  });
});
