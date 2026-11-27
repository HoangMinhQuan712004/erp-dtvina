import { buildPaymentSchedule, calculateInvoice } from '@erp2/accounting-calc';
import { describe, expect, it } from 'vitest';

/**
 * The invoice calculation package is imported by name from client code (the browser bundle). The full comparison with
 * ERPNext lives in packages/accounting-calc/tests; this only proves the import resolves in the client project and runs.
 */
describe('@erp2/accounting-calc in the client', () => {
  it('calculates an invoice with a tax included in the price', () => {
    const result = calculateInvoice({
      kind: 'sales',
      items: [{ qty: 3, rate: 110000 }],
      taxes: [
        {
          chargeType: 'onNetTotal',
          accountHead: 'VAT',
          rate: 10,
          includedInPrintRate: true,
        },
      ],
    });
    expect(result.netTotal).toBe(300000);
    expect(result.totalTaxesAndCharges).toBe(30000);
    expect(result.grandTotal).toBe(330000);
  });

  it('splits a payment over two terms', () => {
    const result = buildPaymentSchedule({
      kind: 'sales',
      totals: {
        grandTotal: 330001,
        baseGrandTotal: 330001,
        roundedTotal: 330001,
        baseRoundedTotal: 330001,
        totalAdvance: 0,
        conversionRate: 1,
        currency: 'VND',
      },
      postingDate: '2026-03-10',
      terms: [
        {
          invoicePortion: 50,
          dueDateBasedOn: 'daysAfterInvoiceDate',
          creditDays: 0,
        },
        {
          invoicePortion: 50,
          dueDateBasedOn: 'daysAfterInvoiceDate',
          creditDays: 30,
        },
      ],
    });
    expect(result.rows.map((row) => row.dueDate)).toEqual([
      '2026-03-10',
      '2026-04-09',
    ]);
    // The rows add up to the amount to pay.
    expect(result.rows.reduce((sum, row) => sum + row.paymentAmount, 0)).toBe(
      330001,
    );
  });
});
