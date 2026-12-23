// The three lists of one customer on "Thu tiền": switching between them keeps what is ticked (chủ dự án 2026-12-22).
import { describe, expect, it } from 'vitest';

import {
  switchMode,
  type PayForm,
  type PayOpen,
} from '../../client/pages/sales/receipts/model';
import { emptyForm } from '../../client/pages/sales/receipts/use-pay';

const open = {
  credits: [
    { invoiceId: 'r1', number: 'HDB-9', currency: 'VND', amount: 50 },
    { invoiceId: 'r2', number: 'HDB-10', currency: 'VND', amount: 30 },
  ],
} as unknown as PayOpen;

const ticked: PayForm = {
  ...emptyForm('2026-12-22'),
  customer: 'c1',
  invoices: { i1: '200' },
  orders: { o1: '40' },
  credits: { r1: '50' },
  amount: '190',
};

describe('switching the list of a receipt', () => {
  it('keeps the ticked invoices and orders, so one receipt takes both', () => {
    const next = switchMode(ticked, 'orders', open, 'VND');
    expect(next.invoices).toEqual({ i1: '200' });
    expect(next.orders).toEqual({ o1: '40' });
    expect(next.amount).toBe('190');
  });

  it('pays returns back with ticks of its own and gives the others back', () => {
    const refund = switchMode(ticked, 'refund', open, 'VND');
    expect(refund.credits).toEqual({ r1: '50', r2: '30' });
    expect(refund.amount).toBe('80');
    const back = switchMode(refund, 'invoices', open, 'VND');
    expect(back.invoices).toEqual({ i1: '200' });
    expect(back.credits).toEqual({ r1: '50' });
    expect(back.amount).toBe('190');
  });
});
