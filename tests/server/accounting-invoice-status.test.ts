import { expect, test } from 'vitest';

import {
  invoiceStatus,
  isOverdue,
  settleSchedule,
  type InvoiceStatusInput,
} from '../../server/accounting/invoice-status.js';

const base: InvoiceStatusInput = {
  kind: 'sales',
  lifecycle: 'approved',
  isReturn: false,
  outstanding: 1000,
  total: 1000,
  dueDate: '2026-12-31',
  schedule: [],
  hasApprovedReturn: false,
  today: '2026-11-28',
};
const status = (change: Partial<InvoiceStatusInput>) =>
  invoiceStatus({ ...base, ...change });

// hoa-don.md 2.5: the payment status of an invoice, read back from what the ledger says is owed.
test('the payment status follows the approval step and the outstanding amount', () => {
  expect(status({ lifecycle: 'draft' })).toBe('draft');
  expect(status({ lifecycle: 'cancelled' })).toBe('cancelled');
  expect(status({})).toBe('unpaid');
  expect(status({ outstanding: 400 })).toBe('partlyPaid');
  expect(status({ outstanding: 0 })).toBe('paid');
  expect(status({ isReturn: true, outstanding: -300, total: -300 })).toBe(
    'return',
  );
});

test('an invoice that fell due is overdue, by its due date or by its schedule', () => {
  expect(status({ dueDate: '2026-11-27' })).toBe('overdue');
  expect(status({ dueDate: '2026-11-28' })).toBe('unpaid');
  // Paid 400 of 1000; the row due in the past is 500: 400 < 500 is overdue, 600 paid is not.
  const schedule = [
    { dueDate: '2026-11-01', paymentAmount: 500 },
    { dueDate: '2026-12-31', paymentAmount: 500 },
  ];
  expect(status({ schedule, outstanding: 600 })).toBe('overdue');
  expect(status({ schedule, outstanding: 400 })).toBe('partlyPaid');
  expect(isOverdue({ ...base, schedule, outstanding: 0 })).toBe(false);
});

test('a paid invoice with an approved return becomes a credit or a debit note issued', () => {
  expect(status({ outstanding: 0, hasApprovedReturn: true })).toBe(
    'creditNoteIssued',
  );
  expect(
    status({ kind: 'purchase', outstanding: 0, hasApprovedReturn: true }),
  ).toBe('debitNoteIssued');
});

// accounts/utils.py sync_payment_schedule_outstanding: a payment clears the oldest term first.
test('a payment settles the rows of the schedule from the earliest due date', () => {
  const round = (value: number) => Math.round(value * 100) / 100;
  const rows = [
    { paymentAmount: 500, dueDate: '2026-12-31' },
    { paymentAmount: 500, dueDate: '2026-11-01' },
  ];
  expect(settleSchedule(rows, 700, round)).toEqual([
    { paid: 0, outstanding: 500 },
    { paid: 300, outstanding: 200 },
  ]);
  expect(settleSchedule(rows, 0, round)).toEqual([
    { paid: 500, outstanding: 0 },
    { paid: 500, outstanding: 0 },
  ]);
});
