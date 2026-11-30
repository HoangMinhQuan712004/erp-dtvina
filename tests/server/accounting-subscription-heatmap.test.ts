import { describe, expect, it } from 'vitest';

import {
  heatmapStatus,
  heatmapWindow,
  invoicedPeriods,
  type HeatmapInvoice,
} from '../../server/accounting/subscription-heatmap.js';

const invoice = (over: Partial<HeatmapInvoice> = {}): HeatmapInvoice => ({
  id: 'i1',
  fromDate: '2026-01-01',
  toDate: '2026-01-31',
  lifecycle: 'approved',
  paymentStatus: 'unpaid',
  dueDate: '2026-02-15',
  grandTotal: 100,
  isReturn: false,
  returnAgainst: null,
  ...over,
});

describe('billing heatmap', () => {
  it('colours a period: cancelled, credited, paid, late, unpaid in that order', () => {
    const today = '2026-03-01';
    expect(heatmapStatus(invoice({ lifecycle: 'cancelled' }), true, today)).toBe('cancelled');
    expect(heatmapStatus(invoice(), true, today)).toBe('refunded');
    expect(heatmapStatus(invoice({ paymentStatus: 'paid' }), false, today)).toBe('paid');
    expect(heatmapStatus(invoice(), false, today)).toBe('overdue');
    expect(heatmapStatus(invoice(), false, '2026-02-01')).toBe('unpaid');
  });

  it('skips returns as periods and marks the invoice they credit', () => {
    const periods = invoicedPeriods(
      [
        invoice(),
        invoice({ id: 'r1', isReturn: true, returnAgainst: 'i1', grandTotal: -100 }),
      ],
      '2026-02-01',
    );
    expect(periods).toHaveLength(1);
    expect(periods[0]?.status).toBe('refunded');
  });

  it('spans twelve months from the first day of the start month', () => {
    expect(heatmapWindow('2026-03-17', '2026-06-01')).toEqual({
      start: '2026-03-01',
      end: '2027-02-28',
    });
    expect(heatmapWindow(null, '2026-06-10').start).toBe('2026-06-01');
  });
});
