import { describe, expect, it } from 'vitest';

import {
  differenceOf,
  flowOf,
  keepPicked,
  keyOf,
  mappingReady,
  monthStartText,
  planAllocation,
  sizeOf,
  type Suggestion,
} from '../../client/pages/accounting/bank/model.js';

const voucher = (id: string, paidAmount: number): Suggestion => ({
  rank: 1,
  paymentDocument: 'paymentEntry',
  id,
  number: id,
  paidAmount,
  referenceNo: null,
  referenceDate: null,
  party: null,
  partyType: null,
  partyName: null,
  postingDate: null,
  currency: null,
});

describe('planAllocation (the sums of the reconciliation drawer)', () => {
  it('gives each voucher what it can, in the order picked, and says what is left', () => {
    const plan = planAllocation(1_500_000, [voucher('a', 1_000_000)]);
    expect(plan.allocated).toBe(1_000_000);
    expect(plan.remaining).toBe(500_000);
    expect(plan.over).toBe(false);
  });

  it('matches several vouchers to one transaction', () => {
    const plan = planAllocation(2_500_000, [
      voucher('a', 1_000_000),
      voucher('b', 1_000_000),
      voucher('c', 500_000),
    ]);
    expect(plan.rows.map((row) => row.amount)).toEqual([1_000_000, 1_000_000, 500_000]);
    expect(plan.remaining).toBe(0);
    expect(plan.over).toBe(false);
  });

  it('cuts the vouchers that hold more than what is left, like the server', () => {
    const plan = planAllocation(1_200_000, [voucher('a', 1_000_000), voucher('b', 1_000_000)]);
    expect(plan.rows.map((row) => row.amount)).toEqual([1_000_000, 200_000]);
    expect(plan.remaining).toBe(0);
    expect(plan.over).toBe(true);
  });

  it('gives nothing to a voucher that comes after the money ran out', () => {
    const plan = planAllocation(100, [voucher('a', 100), voucher('b', 50)]);
    expect(plan.rows[1]?.amount).toBe(0);
    expect(plan.over).toBe(true);
  });

  it('does not drift on cents', () => {
    const plan = planAllocation(0.3, [voucher('a', 0.1), voucher('b', 0.2)]);
    expect(plan.remaining).toBe(0);
  });
});

describe('the figures and the keys', () => {
  it('reads the side and the size of a transaction', () => {
    expect(flowOf({ deposit: 10, withdrawal: 0 })).toBe('in');
    expect(flowOf({ deposit: 0, withdrawal: 10 })).toBe('out');
    expect(sizeOf({ deposit: 0, withdrawal: 55_000.5 })).toBe(55_000.5);
  });

  it('the difference is the statement less the books', () => {
    expect(differenceOf(1_000, 400.1)).toBe(599.9);
    expect(differenceOf(500, 500)).toBe(0);
  });

  it('keeps only the ticks that are still on the list', () => {
    const kept = keepPicked(new Set(['a', 'b']), [{ id: 'b' }, { id: 'c' }]);
    expect([...kept]).toEqual(['b']);
  });

  it('a voucher key joins its type and its id', () => {
    expect(keyOf({ paymentDocument: 'journalEntry', id: 'x' })).toBe('journalEntry:x');
  });

  it('the range opens on the first day of the month', () => {
    expect(monthStartText('2026-11-29')).toBe('2026-11-01');
  });
});

describe('mappingReady (the statement import)', () => {
  it('needs the date and one amount column', () => {
    expect(mappingReady(['date', 'description'])).toBe(false);
    expect(mappingReady(['description', 'deposit'])).toBe(false);
    expect(mappingReady(['date', 'amount'])).toBe(true);
    expect(mappingReady(['date', 'withdrawal', 'deposit'])).toBe(true);
  });
});
