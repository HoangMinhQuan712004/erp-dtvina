import { describe, expect, it } from 'vitest';

import { chargeLines } from '../../client/pages/accounting/invoices/charges-text.js';
import {
  shownValue,
  type TotalsLine,
} from '../../client/pages/accounting/invoices/totals.js';

// R1-D step 0: the partly paid view shows what was paid as a positive figure, and the tax-and-charges text is read as sentences.

describe('invoice view, step 0', () => {
  it('shows the paid and settled lines without a minus sign but keeps the model value', () => {
    const paid: TotalsLine = {
      key: 'paid',
      label: 'paid',
      value: -2000000,
      unsigned: true,
    };
    expect(shownValue(paid)).toBe(2000000);
    expect(paid.value).toBe(-2000000);
    expect(shownValue({ key: 'discount', label: 'discount', value: -5 })).toBe(
      -5,
    );
  });

  it('turns the raw charge line into formatted figures', () => {
    const lines = chargeLines(
      '1/1: 37470000 × 10 = 3747000\n2/1: 100 x 8 = 8\nnot a line',
      'vi-VN',
    );
    expect(lines).toHaveLength(2);
    expect(lines[0]).toEqual({
      item: '1',
      tax: '1',
      taxable: '37.470.000',
      rate: '10',
      amount: '3.747.000',
    });
    expect(lines[1].amount).toBe('8');
  });
});
