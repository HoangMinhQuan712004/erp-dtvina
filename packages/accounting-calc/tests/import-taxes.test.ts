import { describe, expect, it } from 'vitest';

import {
  calculateImportTaxes,
  importAmountsToRecompute,
  importVatRateOfTemplate,
} from '../src/index.ts';

// docs/design/nhap-khau.md, 4: invoice rate 26.300, customs rate 26.150, import duty 10 %.
const customsExchangeRate = 26150;

describe('calculateImportTaxes', () => {
  it('example A: duty and VAT of 10 %', () => {
    const { lines, totals } = calculateImportTaxes(
      [{ netAmount: 10000, importDutyRate: 10, importVatRate: 10 }],
      { customsExchangeRate },
    );
    expect(lines[0]).toMatchObject({
      customsValue: 261_500_000,
      importDutyAmount: 26_150_000,
      vatBase: 287_650_000,
      importVatAmount: 28_765_000,
      costTax: 26_150_000,
    });
    expect(totals).toMatchObject({
      duty: 26_150_000,
      vat: 28_765_000,
      deductibleVat: 28_765_000,
      payable: 54_915_000,
      costTax: 26_150_000,
    });
  });

  it('VAT that may not be deducted goes into the cost', () => {
    const { totals } = calculateImportTaxes(
      [
        {
          netAmount: 10000,
          importDutyRate: 10,
          importVatRate: 10,
          importVatDeductible: false,
        },
      ],
      { customsExchangeRate },
    );
    // 263.000.000 of goods + 54.915.000 = 317.915.000
    expect(totals.costTax).toBe(54_915_000);
    expect(totals.deductibleVat).toBe(0);
  });

  it('example B: not subject to VAT has no VAT and no VAT base, unlike 0 %', () => {
    const none = calculateImportTaxes(
      [{ netAmount: 5000, importDutyRate: 10, importVatRate: null }],
      { customsExchangeRate },
    );
    expect(none.lines[0]).toMatchObject({
      importDutyAmount: 13_075_000,
      importVatAmount: 0,
      vatBase: 0,
    });
    const zero = calculateImportTaxes(
      [{ netAmount: 5000, importDutyRate: 10, importVatRate: 0 }],
      { customsExchangeRate },
    );
    expect(zero.lines[0]).toMatchObject({
      importVatAmount: 0,
      vatBase: 143_825_000,
    });
  });

  it('excise on value and duty; the environment tax joins the VAT base', () => {
    const { lines, totals } = calculateImportTaxes(
      [
        {
          netAmount: 1000,
          importDutyRate: 20,
          exciseRate: 50,
          environmentTaxAmount: 1_000_000,
          importVatRate: 10,
        },
      ],
      { customsExchangeRate },
    );
    // 26.150.000; duty 5.230.000; excise 15.690.000; VAT base 48.070.000
    expect(lines[0]).toMatchObject({
      importDutyAmount: 5_230_000,
      exciseAmount: 15_690_000,
      vatBase: 48_070_000,
      importVatAmount: 4_807_000,
    });
    expect(totals.payable).toBe(5_230_000 + 15_690_000 + 1_000_000 + 4_807_000);
  });

  it('keeps an amount typed by hand and builds what follows on it', () => {
    const { lines } = calculateImportTaxes(
      [
        {
          netAmount: 10000,
          customsValue: 262_000_000,
          importDutyRate: 10,
          importDutyAmount: 26_200_001,
          importVatRate: 10,
        },
      ],
      { customsExchangeRate },
    );
    expect(lines[0]).toMatchObject({
      customsValue: 262_000_000,
      importDutyAmount: 26_200_001,
      importVatAmount: 28_820_000,
    });
  });

  it('rounds half up to the dong after every step', () => {
    const { lines } = calculateImportTaxes(
      [{ netAmount: 0.5, importDutyRate: 50, importVatRate: 10 }],
      { customsExchangeRate: 25 },
    );
    // 12,5 -> 13; duty 6,5 -> 7; VAT base 20; VAT 2
    expect(lines[0]).toMatchObject({
      customsValue: 13,
      importDutyAmount: 7,
      importVatAmount: 2,
    });
  });

  it('an invoice in the company currency has a customs rate of 1', () => {
    const { totals } = calculateImportTaxes(
      [{ netAmount: 100_000_000, importDutyRate: 5, importVatRate: 8 }],
      { customsExchangeRate: 1 },
    );
    expect(totals).toMatchObject({ duty: 5_000_000, vat: 8_400_000 });
  });

  it('without a customs rate there is nothing to work out', () => {
    expect(
      calculateImportTaxes(
        [{ netAmount: 100, importDutyRate: 5, importVatRate: 10 }],
        { customsExchangeRate: null },
      ).totals.payable,
    ).toBe(0);
  });
});

describe('importAmountsToRecompute', () => {
  it('a new value or duty rate empties what follows', () => {
    expect(importAmountsToRecompute('netAmount', {})).toEqual([
      'customsValue',
      'importDutyAmount',
      'importVatAmount',
    ]);
    expect(
      importAmountsToRecompute('importDutyRate', { exciseRate: 5 }),
    ).toEqual(['importDutyAmount', 'exciseAmount', 'importVatAmount']);
    expect(importAmountsToRecompute('importVatRate', {})).toEqual([
      'importVatAmount',
    ]);
  });
});

describe('importVatRateOfTemplate', () => {
  it('follows the item, else 10 %', () => {
    expect(importVatRateOfTemplate(null)).toBe(10);
    expect(importVatRateOfTemplate({ vatKind: 'byRate', rates: [5] })).toBe(5);
    expect(importVatRateOfTemplate({ vatKind: 'exempt', rates: [0] })).toBe(
      null,
    );
    expect(importVatRateOfTemplate({ rates: [0] })).toBe(0);
  });
});
