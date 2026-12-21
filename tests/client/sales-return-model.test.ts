import { describe, expect, it } from 'vitest';

import {
  draftOfSource,
  newReturnPath,
  returnBody,
  typedRows,
  type ReturnSource,
} from '../../client/pages/sales/return/model';

const line = { sourceLineId: 'l1', itemCode: 'i1', itemName: 'Máy bơm', uom: 'u', uomName: 'cái', warehouse: 'w', returned: 0, remaining: 4, rate: 100 };
const note: ReturnSource = { type: 'deliveryNote', id: 'n1', number: 'PGH-1', customer: 'c', customerName: 'K', postingDate: null, reason: null, canCreate: true, lines: [{ ...line, delivered: 4 }] };
const invoice: ReturnSource = { ...note, type: 'salesInvoice', id: 'v1', outstanding: 500, lines: [{ ...line, sold: 4 }] };

describe('sales return draft', () => {
  it('starts with nothing to return and only counts typed rows', () => {
    const draft = draftOfSource(note);
    expect(typedRows(draft)).toEqual([]);
    draft.lines.items![0]!.values.qty = '2';
    expect(typedRows(draft)).toHaveLength(1);
  });

  it('sends a note positive quantities against the row it returns', () => {
    const draft = draftOfSource(note);
    draft.lines.items![0]!.values.qty = '3';
    draft.values.returnReason = 'Hàng lỗi';
    const body = returnBody(note, draft);
    expect(body.values).toMatchObject({ isReturn: true, returnAgainst: 'n1', returnReason: 'Hàng lỗi' });
    expect(body.lines.items[0]!.values).toEqual({ dnDetail: 'l1', qty: 3 });
  });

  it('sends an invoice return negative at the source price, and a reduction as one unit at the amount', () => {
    const draft = draftOfSource(invoice);
    draft.lines.items![0]!.values.qty = '2';
    expect(returnBody(invoice, draft).lines.items[0]!.values).toMatchObject({ salesInvoiceItem: 'l1', qty: -2, rate: 100 });
    draft.values.returnKind = 'discount';
    draft.lines.items![0]!.values.amount = '50';
    expect(returnBody(invoice, draft).lines.items[0]!.values).toMatchObject({ qty: -1, rate: 50 });
  });

  it('offsets the original invoice by default while it still has a debt', () => {
    expect(draftOfSource(invoice).values.updateOutstandingForSelf).toBe('');
    expect(draftOfSource({ ...invoice, outstanding: 0 }).values.updateOutstandingForSelf).toBe('true');
    expect(newReturnPath('deliveryNote', 'a b')).toBe('/sales/returns/new?returnType=deliveryNote&returnOf=a%20b');
  });
});
