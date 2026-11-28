import { describe, expect, it } from 'vitest';

import {
  CARRIED,
  isBaseCopy,
  PURCHASE_PLACES,
  ROW_PLACES,
  SALES_PLACES,
  type Cell,
} from '../../client/pages/accounting/invoices/places.js';
import { editedCells } from '../../client/pages/accounting/invoices/edited.js';
import {
  cellUnit,
  itemDiffShown,
  plainDiffShown,
} from '../../client/pages/accounting/invoices/row-rules.js';
import { invoiceTotals } from '../../client/pages/accounting/invoices/totals.js';
import { INVOICE_KINDS } from '../../client/pages/accounting/invoices/kinds.js';
import {
  ITEM_WISE_TAX_FIELDS,
  PAYMENT_SCHEDULE_FIELDS,
  PURCHASE_ADVANCE_FIELDS,
  PURCHASE_HEADER_FIELDS,
  PURCHASE_ITEM_FIELDS,
  PURCHASE_TAX_FIELDS,
  SALES_ADVANCE_FIELDS,
  SALES_HEADER_FIELDS,
  SALES_ITEM_FIELDS,
  SALES_TAX_FIELDS,
} from '../../server/accounting/invoice-fields.js';

// Where every stage-1 field of the sales and the purchase invoice stands (docs/design/accounting-ui.md "Ô của từng loại chứng từ",
// tables 1.1 to 1.9, checked against docs/design/accounting-fields/hoa-don.md): the counts are the design's own, and the union of
// the places is the server's field list, so a field added on the server cannot be left without a place.

const names = (cells: readonly Cell[] | undefined): string[] =>
  (cells ?? []).map(([name]) => name);
const all = (groups: Readonly<Record<string, readonly Cell[] | undefined>>) =>
  Object.values(groups).flatMap((cells) => names(cells));
const unique = (list: readonly string[]): boolean =>
  new Set(list).size === list.length;

describe('the invoice head places every field once', () => {
  it('counts the design’s 57 cells of the sales invoice and 65 of the purchase invoice', () => {
    const sales = all(SALES_PLACES);
    const purchase = all(PURCHASE_PLACES);
    expect(sales).toHaveLength(57);
    expect(purchase).toHaveLength(65);
    expect(unique(sales)).toBe(true);
    expect(unique(purchase)).toBe(true);
  });

  it('holds the union of the places to the server’s field list', () => {
    // The line tables and the system's own columns are not head cells.
    const tables = new Set([
      'items',
      'taxes',
      'advances',
      'paymentSchedule',
      'itemWiseTaxDetails',
    ]);
    const placed = (list: readonly string[]) =>
      new Set(list.filter((name) => !tables.has(name)));
    const server = (fields: Readonly<Record<string, unknown>>) =>
      Object.keys(fields).filter(
        (name) =>
          name !== 'company' && !CARRIED.includes(name) && !isBaseCopy(name),
      );
    for (const [placedNames, fields] of [
      [placed(all(SALES_PLACES)), SALES_HEADER_FIELDS],
      [placed(all(PURCHASE_PLACES)), PURCHASE_HEADER_FIELDS],
    ] as const) {
      expect(server(fields).filter((name) => !placedNames.has(name))).toEqual(
        [],
      );
    }
  });
});

describe('the line tables place every column once', () => {
  const columns = (
    rows: Readonly<Record<string, readonly Cell[] | undefined>>,
  ) => all(rows);
  it('counts the design’s cells of each table', () => {
    expect(columns(ROW_PLACES.salesItems)).toHaveLength(27);
    expect(columns(ROW_PLACES.purchaseItems)).toHaveLength(26);
    expect(columns(ROW_PLACES.salesTaxes)).toHaveLength(13);
    expect(columns(ROW_PLACES.purchaseTaxes)).toHaveLength(15);
    expect(columns(ROW_PLACES.advances)).toHaveLength(6);
    expect(columns(ROW_PLACES.schedule)).toHaveLength(17);
    expect(columns(ROW_PLACES.itemWise)).toHaveLength(5);
  });

  it('holds each table to the server’s columns', () => {
    const pairs: [
      string,
      readonly string[],
      Readonly<Record<string, unknown>>,
    ][] = [
      ['salesItems', columns(ROW_PLACES.salesItems), SALES_ITEM_FIELDS],
      [
        'purchaseItems',
        columns(ROW_PLACES.purchaseItems),
        PURCHASE_ITEM_FIELDS,
      ],
      ['salesTaxes', columns(ROW_PLACES.salesTaxes), SALES_TAX_FIELDS],
      ['purchaseTaxes', columns(ROW_PLACES.purchaseTaxes), PURCHASE_TAX_FIELDS],
      ['advances', columns(ROW_PLACES.advances), SALES_ADVANCE_FIELDS],
      ['advances', columns(ROW_PLACES.advances), PURCHASE_ADVANCE_FIELDS],
      ['schedule', columns(ROW_PLACES.schedule), PAYMENT_SCHEDULE_FIELDS],
      ['itemWise', columns(ROW_PLACES.itemWise), ITEM_WISE_TAX_FIELDS],
    ];
    for (const [label, placed, fields] of pairs) {
      const set = new Set(placed);
      expect({
        label,
        missing: Object.keys(fields).filter(
          (name) =>
            !set.has(name) && !CARRIED.includes(name) && !isBaseCopy(name),
        ),
      }).toEqual({ label, missing: [] });
      expect({ label, once: unique(placed) }).toEqual({ label, once: true });
    }
  });
});

describe('what a row shows when it differs', () => {
  it('leaves a net rate that equals the rate out, and a stock unit that equals the unit sold', () => {
    expect(itemDiffShown('netRate', { rate: '100', netRate: '100' })).toBe(
      false,
    );
    expect(itemDiffShown('netRate', { rate: '100', netRate: '90' })).toBe(true);
    expect(itemDiffShown('stockUom', { uom: 'Cái', stockUom: 'Cái' })).toBe(
      false,
    );
    expect(itemDiffShown('stockUom', { uom: 'Thùng', stockUom: 'Cái' })).toBe(
      true,
    );
    expect(
      itemDiffShown('distributedDiscountAmount', {
        distributedDiscountAmount: '0',
      }),
    ).toBe(false);
  });

  it('shows a tax total only when it is not the tax itself', () => {
    expect(plainDiffShown('total', { total: '10', taxAmount: '10' })).toBe(
      false,
    );
    expect(plainDiffShown('total', { total: '110', taxAmount: '10' })).toBe(
      true,
    );
  });

  it('counts a margin in percent as a percent and in amount as money', () => {
    expect(
      cellUnit('items', 'marginRateOrAmount', { marginType: 'percentage' }),
    ).toBe('percent');
    expect(
      cellUnit('items', 'marginRateOrAmount', { marginType: 'amount' }),
    ).toBe('money');
  });
});

describe('the totals card follows the figures', () => {
  const sales = INVOICE_KINDS.sales;
  it('says "Phải trả" while it is typed, drops the lines that repeat, and owes only once approved', () => {
    const typed = invoiceTotals(
      sales,
      {
        total: '1000',
        netTotal: '1000',
        grandTotal: '1100',
        roundedTotal: '1100',
        outstandingAmount: '1100',
      },
      [{ key: 't', values: { description: 'VAT 10%', taxAmount: '100' } }],
      { approved: false, view: false },
    );
    expect(typed.head).toBe('payable');
    expect(typed.total).toBe(1100);
    expect(typed.lines.map((line) => line.key)).toEqual(['total', 'tax-t']);
    expect(typed.outstanding).toBeUndefined();
    const read = invoiceTotals(
      sales,
      {
        total: '1000',
        netTotal: '1000',
        grandTotal: '1100',
        roundedTotal: '1100',
        outstandingAmount: '400',
      },
      [{ key: 't', values: { description: 'VAT 10%', taxAmount: '100' } }],
      { approved: true, view: true },
    );
    expect(read.outstanding).toBe(400);
    expect(read.lines.find((line) => line.key === 'settled')?.value).toBe(-700);
    expect(read.progress).toBeCloseTo(700 / 1100);
  });

  it('names a return “Hoàn lại”, and a debit of a purchase adds its tax and takes the deducted', () => {
    expect(
      invoiceTotals(sales, { isReturn: 'true', roundedTotal: '-50' }, [], {
        approved: false,
        view: false,
      }).head,
    ).toBe('returned');
    const purchase = invoiceTotals(
      INVOICE_KINDS.purchase,
      { total: '100', netTotal: '100', grandTotal: '95', roundedTotal: '95' },
      [
        {
          key: 'a',
          values: { description: 'VAT', taxAmount: '10', addDeductTax: 'add' },
        },
        {
          key: 'd',
          values: {
            description: 'TNCN',
            taxAmount: '15',
            addDeductTax: 'deduct',
          },
        },
      ],
      { approved: false, view: false },
    );
    expect(purchase.lines.find((line) => line.key === 'tax-d')?.value).toBe(
      -15,
    );
  });
});

describe('the cells counted as edited', () => {
  const base = {
    values: { customer: 'c1', total: '100' },
    lines: { items: [{ key: 'a', values: { qty: '1', amount: '10' } }] },
  };
  it('ignores the figures the engine works out', () => {
    expect(
      editedCells(base, {
        values: { customer: 'c1', total: '999' },
        lines: { items: [{ key: 'a', values: { qty: '1', amount: '99' } }] },
      }),
    ).toBe(0);
  });
  it('counts a typed cell, a new row and a removed row once each', () => {
    expect(
      editedCells(base, {
        ...base,
        values: { ...base.values, customer: 'c2' },
      }),
    ).toBe(1);
    expect(
      editedCells(base, {
        ...base,
        lines: {
          items: [...base.lines.items, { key: 'b', values: { qty: '2' } }],
        },
      }),
    ).toBe(1);
    expect(editedCells(base, { ...base, lines: { items: [] } })).toBe(1);
  });
});
