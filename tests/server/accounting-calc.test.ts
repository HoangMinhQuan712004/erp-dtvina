import { calculateInvoice } from '@erp2/accounting-calc';
import { describe, expect, it } from 'vitest';

/** The same package from server code. The full comparison with ERPNext lives in packages/accounting-calc/tests. */
describe('@erp2/accounting-calc on the server', () => {
  it('calculates an invoice', () => {
    const result = calculateInvoice({
      kind: 'purchase',
      items: [{ qty: 10, rate: 87000 }],
      taxes: [{ chargeType: 'onNetTotal', accountHead: 'VAT', rate: 10 }],
    });
    expect(result.netTotal).toBe(870000);
    expect(result.grandTotal).toBe(957000);
  });
});
