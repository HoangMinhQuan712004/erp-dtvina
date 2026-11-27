/**
 * Every case in fixtures/schedule-cases.json was run through ERPNext's PaymentScheduleService (see
 * fixtures/generate_erpnext_fixtures.py). With `absorbRoundingInLastRow: false` the rows must be ERPNext's exactly.
 */
import { describe, expect, it } from 'vitest';
import {
  AccountingCalcError,
  addDays,
  addMonths,
  buildPaymentSchedule,
  discountDateOf,
  dueDateOf,
  lastDayOfMonth,
  validatePaymentScheduleAmount,
  validatePaymentScheduleDates,
  validatePaymentTermsTemplate,
  type PaymentScheduleInput,
  type PaymentTermInput,
} from '../src/index.ts';
import cases from './fixtures/schedule-cases.json' with { type: 'json' };

interface ScheduleCase {
  name: string;
  description: string;
  kind: 'sales' | 'purchase';
  postingDate: string;
  billDate: string | null;
  dueDate: string | null;
  isPaid: boolean;
  isReturn: boolean;
  terms: PaymentTermInput[];
  totals: PaymentScheduleInput['totals'];
  expected: {
    rows: Record<string, unknown>[];
    dueDate: string | null;
    erpnextRefusesTheTotal: string | null;
  };
}

const KEYS = [
  'dueDate',
  'invoicePortion',
  'paymentAmount',
  'basePaymentAmount',
  'outstanding',
  'baseOutstanding',
  'discountDate',
] as const;

function inputOf(c: ScheduleCase, absorb: boolean): PaymentScheduleInput {
  return {
    kind: c.kind,
    totals: c.totals,
    postingDate: c.postingDate,
    billDate: c.billDate,
    dueDate: c.dueDate,
    terms: c.terms,
    isPaid: c.isPaid,
    isReturn: c.isReturn,
    absorbRoundingInLastRow: absorb,
  };
}

const list = cases as unknown as ScheduleCase[];

describe('buildPaymentSchedule against ERPNext', () => {
  for (const c of list) {
    it(`${c.name}: ${c.description}`, () => {
      const result = buildPaymentSchedule(inputOf(c, false));
      expect(result.rows).toHaveLength(c.expected.rows.length);
      c.expected.rows.forEach((want, i) => {
        for (const key of KEYS) {
          const got =
            (result.rows[i] as unknown as Record<string, unknown>)[key] ?? null;
          expect([i, key, got]).toEqual([i, key, want[key] ?? null]);
        }
      });
      expect(result.dueDate).toBe(c.expected.dueDate);
      // ERPNext's own total check says the same thing about its rows.
      const check = () =>
        validatePaymentScheduleAmount(
          result.rows,
          result.amountToPay,
          result.baseAmountToPay,
        );
      if (c.expected.erpnextRefusesTheTotal) {
        expect(check).toThrow(AccountingCalcError);
      } else {
        expect(check).not.toThrow();
      }
    });

    it(`${c.name}: the last row can take the rounding`, () => {
      const strict = buildPaymentSchedule(inputOf(c, false));
      const result = buildPaymentSchedule(inputOf(c, true));
      expect(result.rows).toHaveLength(strict.rows.length);
      // The rows now add up to what is owed, so ERPNext's own check accepts them.
      expect(() =>
        validatePaymentScheduleAmount(
          result.rows,
          result.amountToPay,
          result.baseAmountToPay,
        ),
      ).not.toThrow();
      // Only the last row differs, and by the rounding left.
      result.rows.forEach((row, i) => {
        if (i < result.rows.length - 1) expect(row).toEqual(strict.rows[i]);
      });
      if (!c.expected.erpnextRefusesTheTotal)
        expect(result.rows).toEqual(strict.rows);
    });
  }

  it('shows the difference the last row absorbs', () => {
    const c = list.find((row) => row.name === 'odd-total-split-50-50')!;
    const strict = buildPaymentSchedule(inputOf(c, false));
    const result = buildPaymentSchedule(inputOf(c, true));
    expect(strict.rows.map((row) => row.paymentAmount)).toEqual([
      500000, 500000,
    ]);
    expect(result.rows.map((row) => row.paymentAmount)).toEqual([
      500000, 500001,
    ]);
    expect(result.rows[1].outstanding).toBe(500001);
  });

  it('keeps what was paid settled when a submitted invoice is saved again', () => {
    const c = list.find((row) => row.name === 'split-50-50')!;
    const result = buildPaymentSchedule({
      ...inputOf(c, true),
      rows: [
        {
          dueDate: '2026-03-10',
          invoicePortion: 50,
          paidAmount: 100000,
          basePaidAmount: 100000,
          discountedAmount: 0,
        },
        { dueDate: '2026-04-09', invoicePortion: 50 },
      ],
      keepSettled: true,
    });
    expect(result.rows[0].outstanding).toBe(
      result.rows[0].paymentAmount - 100000,
    );
    expect(result.rows[1].outstanding).toBe(result.rows[1].paymentAmount);
  });

  it('turns a row typed without a portion into base currency only', () => {
    const c = list.find((row) => row.name === 'no-template')!;
    const result = buildPaymentSchedule({
      ...inputOf(c, true),
      terms: [],
      rows: [{ dueDate: '2026-04-01', paymentAmount: 1000 }],
    });
    expect(result.rows[0].paymentAmount).toBe(1000);
    expect(result.rows[0].basePaymentAmount).toBe(1000);
  });
});

describe('due dates', () => {
  it('counts days, days after the month end, and months after the month end', () => {
    expect(
      dueDateOf(
        { dueDateBasedOn: 'daysAfterInvoiceDate', creditDays: 30 },
        '2026-01-31',
      ),
    ).toBe('2026-03-02');
    expect(
      dueDateOf(
        { dueDateBasedOn: 'daysAfterEndOfInvoiceMonth', creditDays: 15 },
        '2026-02-10',
      ),
    ).toBe('2026-03-15');
    expect(
      dueDateOf(
        { dueDateBasedOn: 'monthsAfterEndOfInvoiceMonth', creditMonths: 1 },
        '2026-01-31',
      ),
    ).toBe('2026-02-28');
    expect(
      dueDateOf(
        { dueDateBasedOn: 'monthsAfterEndOfInvoiceMonth', creditMonths: 13 },
        '2026-01-15',
      ),
    ).toBe('2027-02-28');
    expect(dueDateOf({ dueDateBasedOn: null }, '2026-01-31')).toBeNull();
  });
  it('counts the discount validity the same ways', () => {
    expect(
      discountDateOf(
        {
          discountValidityBasedOn: 'daysAfterInvoiceDate',
          discountValidity: 10,
        },
        '2026-02-20',
      ),
    ).toBe('2026-03-02');
    expect(
      discountDateOf(
        {
          discountValidityBasedOn: 'monthsAfterEndOfInvoiceMonth',
          discountValidity: 1,
        },
        '2026-05-15',
      ),
    ).toBe('2026-06-30');
    expect(discountDateOf({}, '2026-05-15')).toBeNull();
  });
  it('has the date helpers', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(lastDayOfMonth('2028-02-10')).toBe('2028-02-29');
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-03-31', -1)).toBe('2026-02-28');
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28');
  });
});

describe('validations', () => {
  it('wants the template portions to add up to 100', () => {
    expect(() =>
      validatePaymentTermsTemplate([
        { invoicePortion: 50 },
        { invoicePortion: 50 },
      ]),
    ).not.toThrow();
    expect(() =>
      validatePaymentTermsTemplate([
        { invoicePortion: 33.33 },
        { invoicePortion: 33.33 },
        { invoicePortion: 33.34 },
      ]),
    ).not.toThrow();
    expect(() =>
      validatePaymentTermsTemplate([
        { invoicePortion: 50 },
        { invoicePortion: 40 },
      ]),
    ).toThrow(/100/);
  });
  it('refuses a discount date after the due date and two rows due on one day', () => {
    expect(() =>
      validatePaymentScheduleDates([
        { dueDate: '2026-03-10', discountDate: '2026-03-11', discount: 2 },
      ]),
    ).toThrow(/discount date/);
    // No discount: the date does not count.
    expect(() =>
      validatePaymentScheduleDates([
        { dueDate: '2026-03-10', discountDate: '2026-03-11', discount: 0 },
      ]),
    ).not.toThrow();
    expect(() =>
      validatePaymentScheduleDates([
        { dueDate: '2026-03-10' },
        { dueDate: '2026-03-10' },
      ]),
    ).toThrow(/same due date/);
  });
});
