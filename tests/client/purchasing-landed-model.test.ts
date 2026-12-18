import { describe, expect, it } from 'vitest';
import {
  blankCharge,
  isEditable,
  landedBody,
  previewBody,
  receiptRow,
  statusOfRecord,
  sumCharges,
  typedCharges,
} from '../../client/pages/purchasing/landed/model.js';
import type { CatalogDraft } from '../../client/pages/catalogs/form-model.js';

const draft = (): CatalogDraft => ({
  values: { postingDate: '2026-12-18', distributeBy: 'amount', remarks: '' },
  lines: {
    receipts: [
      receiptRow({
        receiptType: 'purchaseReceipt',
        receiptId: 'r1',
        number: 'PNH-1',
        date: '2026-12-18',
        supplierName: 'Thép Hòa',
        isImport: false,
      }),
    ],
    charges: [
      {
        key: 'a',
        values: {
          chargeType: 'transport',
          sourceKind: 'invoice',
          purchaseInvoiceItem: 'line1',
          amount: '1600000',
        },
      },
      {
        key: 'b',
        values: {
          chargeType: 'handling',
          sourceKind: 'manual',
          paymentSource: 'cash',
          payeeName: 'Tổ bốc xếp',
          amount: '417000',
        },
      },
      blankCharge('c'),
    ],
  },
});

describe('landed cost voucher draft', () => {
  it('drops the blank row and totals the charges that count', () => {
    expect(typedCharges(draft())).toHaveLength(2);
    expect(sumCharges(draft())).toBe(2017000);
  });

  it('sends invoice charges by their line and typed charges by payee and source', () => {
    const body = landedBody(draft());
    expect(body.lines.receipts).toEqual([
      { values: { receiptType: 'purchaseReceipt', receiptId: 'r1' } },
    ]);
    expect(body.lines.charges[0]?.values).toMatchObject({
      sourceKind: 'invoice',
      purchaseInvoiceItem: 'line1',
      amount: 1600000,
    });
    expect(body.lines.charges[0]?.values).not.toHaveProperty('paymentSource');
    expect(body.lines.charges[1]?.values).toMatchObject({
      sourceKind: 'manual',
      paymentSource: 'cash',
      payeeName: 'Tổ bốc xếp',
      amount: 417000,
    });
    expect(body.lines.items).toEqual([]);
  });

  it('asks the preview for the same charges without their wording', () => {
    const asked = JSON.parse(previewBody(draft(), undefined)) as {
      receipts: unknown[];
      charges: { amount: number }[];
    };
    expect(asked.receipts).toHaveLength(1);
    expect(asked.charges.map((one) => one.amount)).toEqual([1600000, 417000]);
  });

  it('reads the state of a record', () => {
    expect(statusOfRecord('approved')).toBe('confirmed');
    expect(statusOfRecord('draft')).toBe('draft');
    expect(isEditable('returned')).toBe(true);
    expect(isEditable('approved')).toBe(false);
  });
});
