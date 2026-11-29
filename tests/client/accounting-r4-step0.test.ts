import { describe, expect, it } from 'vitest';

import { documentKindKey } from '../../client/components/accounting-document/kind-label';
import { totalsShown } from '../../client/pages/accounting/payments/totals-shown';

describe('payment totals card: lines that repeat the head are left out', () => {
  it('hides "Tổng đã phân bổ" when it equals the amount and "Chênh lệch" when it is 0', () => {
    expect(
      totalsShown({
        transfer: false,
        paid: 2_000_000,
        allocated: 2_000_000,
        difference: 0,
      }),
    ).toEqual({ allocated: false, difference: false });
  });

  it('shows what differs', () => {
    expect(
      totalsShown({
        transfer: false,
        paid: 2_000_000,
        allocated: 1_500_000,
        difference: 0,
      }),
    ).toEqual({ allocated: true, difference: false });
    expect(
      totalsShown({
        transfer: false,
        paid: 2_000_000,
        allocated: 2_000_000,
        difference: 1_000,
      }),
    ).toEqual({ allocated: false, difference: true });
  });

  it('a transfer never has an allocated line', () => {
    expect(
      totalsShown({ transfer: true, paid: 5, allocated: 0, difference: 0 })
        .allocated,
    ).toBe(false);
  });
});

describe('document kind named in a payment', () => {
  it('a return invoice is a return, not a plain invoice', () => {
    expect(documentKindKey('salesInvoice', true)).toBe(
      'accountingPayment.unreconcile.returnTypes.salesInvoice',
    );
    expect(documentKindKey('purchaseInvoice', true)).toBe(
      'accountingPayment.unreconcile.returnTypes.purchaseInvoice',
    );
  });
  it('a plain invoice and other documents keep their own label', () => {
    expect(documentKindKey('salesInvoice', false)).toBe(
      'accountingPayment.unreconcile.types.salesInvoice',
    );
    expect(documentKindKey('journalEntry', true)).toBe(
      'accountingPayment.unreconcile.types.journalEntry',
    );
  });
});
