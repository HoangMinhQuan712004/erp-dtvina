// Chạy thử qt-mold mục 11: "Thu tiền" on a sales invoice, with no Kế toán, opened /sales/receipts/new?fromInvoice=…, a parameter
// that screen does not read, so the customer and the amount were blank (the buying side, `?invoice=`, was filled).
import { describe, expect, it } from 'vitest';

import { paymentNewPath } from '../../client/pages/accounting/invoices/payment-link.js';

const base = { type: 'salesInvoice', id: 'inv 1', customer: 'c-1' };

describe('where "Thu tiền" of an invoice goes', () => {
  it('opens the receipt screen of Bán hàng with the invoice named, so the customer and the amount are filled, without Kế toán', () => {
    const path = paymentNewPath({ ...base, booksOff: true, refund: false });
    expect(path).toBe('/sales/receipts/new?invoice=inv%201');
    expect(path).not.toContain('fromInvoice');
  });

  it('names the customer for money paid back, without Kế toán', () => {
    expect(paymentNewPath({ ...base, booksOff: true, refund: true })).toBe(
      '/sales/receipts/new?refund=1&customer=c-1',
    );
  });

  it('keeps the payment entry and `fromInvoice` with Kế toán', () => {
    expect(paymentNewPath({ ...base, booksOff: false, refund: false })).toMatch(
      /^\/accounting\/.+\/new\?fromInvoice=salesInvoice:inv%201$/u,
    );
  });
});
