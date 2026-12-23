import { describe, expect, test } from 'vitest';

import {
  NO_CONTEXT,
  recalculate,
  type CalcContext,
} from '../../client/pages/accounting/invoices/calc.js';
import {
  editableTax,
  machineTax,
} from '../../client/pages/purchasing/invoice/invoice-short-model.js';

const context: CalcContext = {
  ...NO_CONTEXT,
  kind: 'sales',
  addItemTaxRows: true,
  itemTaxTemplates: { own: [{ taxType: 'vat', taxRate: 8 }] },
};

const line = (key: string, template: string) => ({
  key,
  values: {
    itemCode: key,
    qty: '1',
    priceListRate: '100000',
    rate: '100000',
    itemTaxTemplate: template,
  },
});

describe('the preview of a line tax on an invoice with none chosen', () => {
  const draft = {
    values: { postingDate: '2026-12-22' },
    lines: { items: [line('a', 'own'), line('b', '')], taxes: [] },
  };

  test('brings the row the save adds, and takes it back with the line', () => {
    const made = recalculate(draft, context).draft;
    expect(made.values.grandTotal).toBe('208000');
    expect(made.lines.taxes).toHaveLength(1);
    // Not typed over: the save would drop a row it added itself.
    expect(editableTax(made.lines.taxes ?? [])).toBeUndefined();
    const again = recalculate(made, context).draft;
    expect(again.lines.taxes).toHaveLength(1);
    const without = recalculate(
      { ...made, lines: { ...made.lines, items: [line('b', '')] } },
      context,
    ).draft;
    expect(without.lines.taxes).toEqual([]);
    expect(without.values.grandTotal).toBe('100000');
  });

  test('adds nothing with the setting off or on a return', () => {
    expect(
      recalculate(draft, { ...context, addItemTaxRows: false }).draft.lines
        .taxes,
    ).toEqual([]);
    expect(
      recalculate(
        {
          ...draft,
          values: { ...draft.values, isReturn: 'true', returnAgainst: 'x' },
        },
        context,
      ).draft.lines.taxes,
    ).toEqual([]);
  });
});

// Books off: the invoice's own tax row comes without its account (the field is not readable), yet a line's own rate still
// replaces it, as the save does with the account the server puts on the row.
describe('a line tax on an invoice whose tax row has no readable account', () => {
  const invoice = {
    values: { postingDate: '2026-12-22' },
    lines: {
      items: [
        { key: 'a', values: { ...line('a', 'own').values, rate: '9500000' } },
        { key: 'b', values: { ...line('b', '').values, rate: '5725000' } },
      ],
      taxes: [
        {
          key: 'template-tax-0',
          values: { chargeType: 'onNetTotal', rate: '10' },
        },
      ],
    },
  };
  const priced = {
    ...invoice,
    lines: {
      ...invoice.lines,
      items: invoice.lines.items.map((row) => ({
        ...row,
        values: { ...row.values, priceListRate: row.values.rate },
      })),
    },
  };

  test('8% on its line, 10% on the other: 1.332.500, one tax row', () => {
    const made = recalculate(priced, context).draft;
    expect(made.lines.taxes).toHaveLength(1);
    expect(made.values.totalTaxesAndCharges).toBe('1332500');
    expect(made.values.grandTotal).toBe('16557500');
    const one = editableTax(made.lines.taxes ?? []);
    expect(machineTax(made.lines.items ?? [], one!, 0)).toBe(1332500);
    // Nothing is written on the row: the server alone says which account it is.
    expect(one?.values.accountHead).toBeUndefined();
  });
});
