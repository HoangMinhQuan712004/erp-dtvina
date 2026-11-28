// The invoice form's logic (docs/design/accounting-ui.md section 5): the totals the person sees are those of
// `@erp2/accounting-calc`, a cell shows only when its rule holds, the server's refusal lands on the exact cell, and a
// refused calculation says why instead of showing wrong money.
import { calculateInvoice } from '@erp2/accounting-calc';
import { ApiClientError } from '@nocobase/app-client';
import { describe, expect, it } from 'vitest';

import { fieldErrorsOf } from '../../client/components/record-page/model.js';
import {
  fieldShown,
  type CatalogDraft,
} from '../../client/pages/catalogs/form-model.js';
import {
  amountOf,
  inputOf,
  NO_CONTEXT,
  recalculate,
  type CalcContext,
} from '../../client/pages/accounting/invoices/calc.js';
import {
  INVOICE_KINDS,
  checkConfigOf,
} from '../../client/pages/accounting/invoices/kinds.js';
import { draftFromOriginal } from '../../client/pages/accounting/invoices/draft.js';
import { isFrozenDay } from '../../client/components/accounting-document/frozen-controls.js';

const sales: CalcContext = { ...NO_CONTEXT, kind: 'sales' };

const draft = (
  values: Record<string, string>,
  items: Record<string, string>[],
  taxes: Record<string, string>[] = [],
): CatalogDraft => ({
  values: { postingDate: '2026-11-28', ...values },
  lines: {
    items: items.map((row, index) => ({ key: `item-${index}`, values: row })),
    taxes: taxes.map((row, index) => ({ key: `tax-${index}`, values: row })),
  },
});

const VAT = {
  chargeType: 'onNetTotal',
  accountHead: 'a33311',
  description: 'VAT 10%',
  rate: '10',
};

describe('invoice totals on the form', () => {
  const typed = draft(
    {},
    [
      { itemCode: 'a', qty: '2', rate: '1500000' },
      { itemCode: 'b', qty: '3', rate: '9990000' },
    ],
    [VAT],
  );

  it('are those of the calculation package, row by row', () => {
    const result = recalculate(typed, sales);
    expect(result.refusal).toBeUndefined();
    const expected = calculateInvoice(inputOf(typed, sales), {
      roundingMethod: 'bankers',
    });
    expect(amountOf(result.draft.values.netTotal)).toBe(expected.netTotal);
    expect(amountOf(result.draft.values.grandTotal)).toBe(expected.grandTotal);
    expect(result.draft.values.grandTotal).toBe('36267000');
    expect(amountOf(result.draft.lines.items?.[0]?.values.amount)).toBe(3000000);
  });

  it('follow a changed quantity', () => {
    const changed = draft(
      {},
      [
        { itemCode: 'a', qty: '5', rate: '1500000' },
        { itemCode: 'b', qty: '3', rate: '9990000' },
      ],
      [VAT],
    );
    const before = amountOf(recalculate(typed, sales).draft.values.grandTotal);
    const after = amountOf(recalculate(changed, sales).draft.values.grandTotal);
    expect(after).toBeGreaterThan(before);
    expect(after - before).toBeCloseTo(3 * 1500000 * 1.1, 0);
  });

  it('leave a row nobody typed in out of the sum', () => {
    const withBlank = draft({}, [
      { itemCode: 'a', qty: '1', rate: '100000' },
      { itemCode: '', qty: '', rate: '' },
    ]);
    expect(recalculate(withBlank, sales).draft.values.netTotal).toBe('100000');
  });

  it('say why the package refused instead of showing wrong money', () => {
    const wrong = draft(
      {},
      [{ itemCode: 'a', qty: '1', rate: '100000' }],
      [{ ...VAT, chargeType: 'onPreviousRowAmount', rowId: '' }],
    );
    const result = recalculate(wrong, sales);
    expect(result.refusal?.code).toMatch(/^TAX_ROW_REFERENCE_/u);
    // what was typed is kept
    expect(result.draft).toBe(wrong);
  });
});

describe('cells that show only when their rule holds', () => {
  const purchase = checkConfigOf(INVOICE_KINDS.purchase);
  it('the cash block of a purchase shows once "paid at once" is ticked', () => {
    expect(fieldShown(purchase, 'paidAmount', { isPaid: 'false' })).toBe(false);
    expect(fieldShown(purchase, 'paidAmount', { isPaid: 'true' })).toBe(true);
    expect(fieldShown(purchase, 'modeOfPayment', { isPaid: 'true' })).toBe(true);
  });

  it('the posting time shows only when it is set by hand', () => {
    const config = checkConfigOf(INVOICE_KINDS.sales);
    expect(fieldShown(config, 'postingTime', { setPostingTime: '' })).toBe(false);
    expect(fieldShown(config, 'postingTime', { setPostingTime: 'true' })).toBe(
      true,
    );
  });
});

describe('a refusal of the server', () => {
  it('lands on the cell the refusal names', () => {
    const error = new ApiClientError('refused', {
      status: 400,
      payload: {
        error: {
          message: 'The posting date is in a closed period.',
          metadata: { location: { field: 'postingDate' } },
        },
      },
    } as never);
    expect(fieldErrorsOf(error)).toEqual({
      postingDate: 'The posting date is in a closed period.',
    });
  });

  it('names the row of a line cell, counting from the first', () => {
    const error = new ApiClientError('refused', {
      status: 400,
      payload: {
        error: {
          message: 'Pick an income account.',
          metadata: { location: { field: 'incomeAccount', line: 'items', row: 2 } },
        },
      },
    } as never);
    expect(fieldErrorsOf(error)).toEqual({
      'lines.items.1.incomeAccount': 'Pick an income account.',
    });
  });
});

describe('the frozen books', () => {
  it('refuse a posting date on or before the closing day, never a later one', () => {
    expect(isFrozenDay('2026-11-30', '2026-11-30')).toBe(true);
    expect(isFrozenDay('2026-11-01', '2026-11-30')).toBe(true);
    expect(isFrozenDay('2026-12-01', '2026-11-30')).toBe(false);
    expect(isFrozenDay('2026-11-01', '')).toBe(false);
  });
});

describe('a return made from an invoice', () => {
  const field = (name: string) => ({ name, type: 'string' });
  const description = {
    fields: ['customer', 'isReturn', 'isDebitNote', 'returnAgainst', 'postingDate', 'dueDate'].map(field),
    lines: [
      { key: 'items', fields: ['itemCode', 'qty', 'rate', 'salesInvoiceItem'].map(field) },
      { key: 'taxes', fields: [] },
    ],
  } as never;
  const original = {
    id: 'inv-1',
    customer: 'c1',
    lines: { items: [{ id: 'row-1', itemCode: 'a', qty: '3', rate: '100000' }] },
  };

  it('negates the quantities and links each row to the row it returns', () => {
    const draft = draftFromOriginal(INVOICE_KINDS.sales, description, original, 'return', 'bankers');
    expect(draft.values.isReturn).toBe('true');
    expect(draft.values.returnAgainst).toBe('inv-1');
    expect(draft.lines.items?.[0]?.values).toMatchObject({ qty: '-3', salesInvoiceItem: 'row-1' });
  });

  it('carries only fields the invoice type has: a sales invoice has no isPaid or onHold, which the server refuses', () => {
    const draft = draftFromOriginal(INVOICE_KINDS.sales, description, original, 'return', 'bankers');
    for (const name of ['isPaid', 'onHold', 'releaseDate', 'holdComment', 'paidAmount'])
      expect(name in draft.values).toBe(false);
  });
});
