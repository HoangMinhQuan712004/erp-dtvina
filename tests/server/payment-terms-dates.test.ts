import { expect, test } from 'vitest';

import {
  addDays,
  discountDateOf,
  dueDateOf,
  lastDayOfMonth,
  latestDueDate,
} from '../../server/accounting/payment-terms.js';

// The dates a payment term sets (accounts/services/payment_schedule.py 454 to 476, accounts/party.py 767 to 784).
test('a due date follows the term: days after the invoice, after its month, or months after its month', () => {
  expect(addDays('2026-01-30', 5)).toBe('2026-02-04');
  expect(lastDayOfMonth('2028-02-10')).toBe('2028-02-29');
  const date = '2026-01-15';
  expect(
    dueDateOf({ dueDateBasedOn: 'daysAfterInvoiceDate', creditDays: 30 }, date),
  ).toBe('2026-02-14');
  expect(
    dueDateOf(
      { dueDateBasedOn: 'daysAfterEndOfInvoiceMonth', creditDays: 10 },
      date,
    ),
  ).toBe('2026-02-10');
  expect(
    dueDateOf(
      { dueDateBasedOn: 'monthsAfterEndOfInvoiceMonth', creditMonths: 2 },
      date,
    ),
  ).toBe('2026-03-31');
  expect(dueDateOf({}, date)).toBeNull();
});

test('the discount date counts days or months by its own basis, and the invoice is due at its latest term', () => {
  expect(
    discountDateOf(
      { discountValidityBasedOn: 'daysAfterInvoiceDate', discountValidity: 7 },
      '2026-03-01',
    ),
  ).toBe('2026-03-08');
  expect(
    discountDateOf(
      {
        discountValidityBasedOn: 'monthsAfterEndOfInvoiceMonth',
        discountValidity: 1,
      },
      '2026-03-01',
    ),
  ).toBe('2026-04-30');
  expect(
    latestDueDate(
      [
        { dueDateBasedOn: 'daysAfterInvoiceDate', creditDays: 10 },
        { dueDateBasedOn: 'daysAfterInvoiceDate', creditDays: 40 },
      ],
      '2026-01-01',
    ),
  ).toBe('2026-02-10');
  expect(latestDueDate([], '2026-01-01')).toBeNull();
});
