/**
 * Every case in fixtures/invoice-cases.json was calculated by ERPNext (see fixtures/generate_erpnext_fixtures.py) and
 * the package must give the same number in every field the fixture records. One decided difference: a unit price keeps at
 * least two decimals (`rateDecimals`), so the `rate`, `netRate` and `discountAmount` numbers that ERPNext rounds to whole
 * dong are recorded here with their two decimals.
 */
import { describe, expect, it } from 'vitest';
import {
  AccountingCalcError,
  calculateInvoice,
  getItemTaxMap,
  type CalcOptions,
  type InvoiceCalculation,
  type InvoiceInput,
} from '../src/index.ts';
import cases from './fixtures/invoice-cases.json' with { type: 'json' };

interface InvoiceCase {
  name: string;
  description: string;
  options: CalcOptions;
  input: InvoiceInput;
  expected: {
    totals: Record<string, unknown>;
    items: Record<string, unknown>[];
    taxes: Record<string, unknown>[];
    itemWiseTaxDetails: Record<string, unknown>[];
  };
}

function same(path: string, got: unknown, want: unknown): string[] {
  if (want === null || want === undefined) {
    // ERPNext leaves a number it never touched empty; here it is 0.
    return got === null || got === 0 || got === undefined
      ? []
      : [`${path}: want ${String(want)}, got ${String(got)}`];
  }
  if (typeof want === 'number') {
    return typeof got === 'number' && Math.abs(got - want) < 1e-6
      ? []
      : [`${path}: want ${want}, got ${String(got)}`];
  }
  if (typeof want === 'object') {
    const problems: string[] = [];
    for (const key of Object.keys(want as object)) {
      problems.push(
        ...same(
          `${path}.${key}`,
          (got as Record<string, unknown> | undefined)?.[key],
          (want as Record<string, unknown>)[key],
        ),
      );
    }
    return problems;
  }
  return got === want
    ? []
    : [`${path}: want ${String(want)}, got ${String(got)}`];
}

function differences(result: InvoiceCalculation, c: InvoiceCase): string[] {
  const problems = same('totals', result, c.expected.totals);
  c.expected.items.forEach((want, i) =>
    problems.push(...same(`items[${i}]`, result.items[i], want)),
  );
  c.expected.taxes.forEach((want, i) =>
    problems.push(...same(`taxes[${i}]`, result.taxes[i], want)),
  );
  if (result.items.length !== c.expected.items.length)
    problems.push('item count');
  if (result.taxes.length !== c.expected.taxes.length)
    problems.push('tax count');
  if (
    result.itemWiseTaxDetails.length !== c.expected.itemWiseTaxDetails.length
  ) {
    problems.push(
      `item wise tax details: want ${c.expected.itemWiseTaxDetails.length}, got ${result.itemWiseTaxDetails.length}`,
    );
  }
  c.expected.itemWiseTaxDetails.forEach((want, i) =>
    problems.push(
      ...same(`itemWiseTaxDetails[${i}]`, result.itemWiseTaxDetails[i], want),
    ),
  );
  return problems;
}

const list = cases as unknown as InvoiceCase[];

describe('calculateInvoice against ERPNext', () => {
  for (const c of list) {
    it(`${c.name}: ${c.description}`, () => {
      const result = calculateInvoice(c.input, c.options);
      expect(differences(result, c)).toEqual([]);
    });
  }

  it('covers every kind of case the task asks for', () => {
    const names = list.map((c) => c.name).join(' ');
    for (const word of [
      'multi-rate',
      'inclusive',
      'previous-row-amount',
      'previous-row-total',
      'actual',
      'on-item-quantity',
      'line-discount-percent',
      'line-discount-amount',
      'additional-discount-grand-total',
      'additional-discount-net-total',
      'rounded-total',
      'sales-return',
    ]) {
      expect(names).toContain(word);
    }
  });
});

describe('calculateInvoice itself', () => {
  const base: InvoiceInput = {
    kind: 'sales',
    items: [{ qty: 2, rate: 100000 }],
    taxes: [{ chargeType: 'onNetTotal', accountHead: 'VAT', rate: 10 }],
  };

  it('does not change its input', () => {
    const input = structuredClone(base);
    calculateInvoice(input);
    expect(input).toEqual(base);
  });

  it('is deterministic', () => {
    expect(calculateInvoice(base)).toEqual(calculateInvoice(base));
  });

  it('returns zeros for an invoice without items', () => {
    const result = calculateInvoice({ kind: 'sales', items: [] });
    expect(result.grandTotal).toBe(0);
    expect(result.items).toEqual([]);
  });

  it('computes the plain case by hand', () => {
    const result = calculateInvoice(base);
    expect(result.netTotal).toBe(200000);
    expect(result.totalTaxesAndCharges).toBe(20000);
    expect(result.grandTotal).toBe(220000);
    expect(result.itemWiseTaxDetails).toEqual([
      {
        itemRow: 1,
        taxRow: 1,
        itemKey: '1',
        rate: 10,
        amount: 20000,
        taxableAmount: 200000,
      },
    ]);
  });

  it('refuses a tax row that refers to a later row', () => {
    const run = () =>
      calculateInvoice({
        ...base,
        taxes: [
          { chargeType: 'onNetTotal', accountHead: 'A', rate: 5 },
          {
            chargeType: 'onPreviousRowAmount',
            rowId: 2,
            accountHead: 'B',
            rate: 5,
          },
        ],
      });
    expect(run).toThrow(AccountingCalcError);
    try {
      run();
    } catch (error) {
      expect((error as AccountingCalcError).code).toBe(
        'TAX_ROW_REFERENCE_FORWARD',
      );
      expect((error as AccountingCalcError).row).toBe(2);
    }
  });

  it('refuses a previous row charge on the first row, and a missing row id', () => {
    const first = () =>
      calculateInvoice({
        ...base,
        taxes: [
          {
            chargeType: 'onPreviousRowTotal',
            rowId: 1,
            accountHead: 'A',
            rate: 5,
          },
        ],
      });
    expect(first).toThrow(/first tax row/);
    const missing = () =>
      calculateInvoice({
        ...base,
        taxes: [
          { chargeType: 'onNetTotal', accountHead: 'A', rate: 5 },
          { chargeType: 'onPreviousRowTotal', accountHead: 'B', rate: 5 },
        ],
      });
    expect(missing).toThrow(/specify the row/);
  });

  it('refuses a row id on a charge that cannot have one', () => {
    expect(() =>
      calculateInvoice({
        ...base,
        taxes: [
          { chargeType: 'onNetTotal', rowId: 1, accountHead: 'A', rate: 5 },
        ],
      }),
    ).toThrow(AccountingCalcError);
  });

  it('keeps the rate of a typed purchase tax and splits it by each line’s own rate', () => {
    const result = calculateInvoice({
      kind: 'purchase',
      items: [
        { qty: 1, rate: 100_000 },
        { qty: 1, rate: 100_000, itemTaxTemplate: 'five' },
      ],
      itemTaxTemplates: { five: [{ taxType: 'VAT', taxRate: 5 }] },
      taxes: [
        {
          chargeType: 'actual',
          accountHead: 'VAT',
          rate: 10,
          taxAmount: 15_002,
          keepsRate: true,
        },
      ],
    });
    expect(result.taxes[0]?.rate).toBe(10);
    expect(result.itemWiseTaxDetails.map((line) => line.rate)).toEqual([10, 5]);
    const amounts = result.itemWiseTaxDetails.map((line) => line.amount);
    expect(amounts.reduce((sum, amount) => sum + amount, 0)).toBe(15_002);
    expect(amounts).toEqual([10_001, 5_001]);
  });

  it('refuses an actual charge included in the price', () => {
    expect(() =>
      calculateInvoice({
        ...base,
        taxes: [
          {
            chargeType: 'actual',
            accountHead: 'A',
            taxAmount: 5,
            includedInPrintRate: true,
          },
        ],
      }),
    ).toThrow(/cannot be included/);
  });

  it('refuses an inclusive previous row whose row is not inclusive', () => {
    expect(() =>
      calculateInvoice({
        ...base,
        taxes: [
          { chargeType: 'onNetTotal', accountHead: 'A', rate: 5 },
          {
            chargeType: 'onPreviousRowAmount',
            rowId: 1,
            accountHead: 'B',
            rate: 5,
            includedInPrintRate: true,
          },
        ],
      }),
    ).toThrow(/must be included/);
  });

  it('needs an exchange rate for a foreign currency', () => {
    expect(() => calculateInvoice({ ...base, currency: 'USD' })).toThrow(
      /Exchange rate/,
    );
    expect(calculateInvoice({ ...base, currency: 'VND' }).conversionRate).toBe(
      1,
    );
  });

  it('refuses a discount above the total, and advances above what is owed, only when asked to validate', () => {
    const big = {
      ...base,
      discountAmount: 999999999,
      advances: [{ allocatedAmount: 999999999 }],
    };
    expect(() => calculateInvoice(big)).not.toThrow();
    expect(() => calculateInvoice(big, { validate: true })).toThrow(
      /cannot exceed/,
    );
    expect(() =>
      calculateInvoice(
        { ...base, advances: [{ allocatedAmount: 999999999 }] },
        { validate: true },
      ),
    ).toThrow(/advance/);
  });

  it('bills the rejected quantity of a purchase when the setting says so', () => {
    const input: InvoiceInput = {
      kind: 'purchase',
      items: [{ qty: 10, rejectedQty: 2, rate: 1000 }],
    };
    expect(calculateInvoice(input).netTotal).toBe(10000);
    expect(
      calculateInvoice(input, { billsRejectedQuantity: true }).netTotal,
    ).toBe(12000);
  });
});

describe('getItemTaxMap', () => {
  it('starts from the tax rows and lets the template win', () => {
    expect(
      getItemTaxMap(
        [
          { accountHead: 'VAT', rate: 10 },
          { accountHead: 'ADDED', rate: 3, setByItemTaxTemplate: true },
        ],
        [
          { taxType: 'VAT', taxRate: 5 },
          { taxType: 'ENV', notApplicable: true },
        ],
      ),
    ).toEqual({ VAT: 5, ENV: 'N/A' });
  });
});

describe('a unit price keeps two decimals, an amount rounds to the currency', () => {
  const vnd: CalcOptions = { precision: { currency: 0, float: 3 } };
  it('350 less 5% is 332.5, ten thousand of them 3,325,000', () => {
    const result = calculateInvoice(
      {
        kind: 'sales',
        items: [{ qty: 10000, priceListRate: 350, discountPercentage: 5 }],
        taxes: [],
        currency: 'VND',
        companyCurrency: 'VND',
        conversionRate: 1,
      } as unknown as InvoiceInput,
      vnd,
    );
    expect(result.items[0]).toMatchObject({
      discountAmount: 17.5,
      rate: 332.5,
      netRate: 332.5,
      baseRate: 332.5,
      amount: 3325000,
      netAmount: 3325000,
    });
    expect(result.grandTotal).toBe(3325000);
  });
});
