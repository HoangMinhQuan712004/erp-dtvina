import { describe, expect, it } from 'vitest';

import {
  CARRIED,
  isBaseCopy,
  PURCHASE_PLACES,
  ROW_PLACES,
  SALES_PLACES,
  type Cell,
} from '../../client/pages/accounting/invoices/places.js';
import {
  editedCells,
  rebase,
} from '../../client/pages/accounting/invoices/edited.js';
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
  it('counts the design’s cells of the two invoices, with the currency and the rate that B17 made head cells', () => {
    const sales = all(SALES_PLACES);
    const purchase = all(PURCHASE_PLACES);
    // 58 and 67 of the stage-1 design, plus `currency` and `conversionRate` on each (ERPNext's "Currency and Price List").
    // Plus the six print cells of ERPNext's "Print Settings" and "Terms and Conditions" sections (`letter_head`, `select_print_heading`,
    // `language`, `group_same_items`, `tc_name`, `terms`).
    // Plus Bán hàng dot 3: `updateStock`, `setWarehouse` and `taxMode`, the nine boxes of the electronic invoice, and the five of "Thu tiền luôn".
    // Plus Bán hàng dot 6: `businessLocation` (84). Less the three print boxes the short edition deleted (81).
    expect(sales).toHaveLength(81);
    // Imported goods (nhap-khau.md): the five cells of the customs declaration.
    // Buying: how it is paid at once, and receiving the goods with the invoice (two cells).
    // Plus the eight cells of the buying list (kind, the seller's name, address, identity number and phone, the place, the two signers).
    expect(purchase).toHaveLength(88);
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
    // 27 and 26 of the stage-1 design, plus `finance_book` that B17 added to both item tables (ERPNext's `depends_on: asset`; erp2 has
    // no assets, so the column is a system one, carried and never drawn), plus the five cells of B19's deferred section on each.
    // U-B20-2 adds the sale row's `asset` and its two values and the flag (4), the purchase row's location, category and the flag (3); P5 adds the purchase row's `wipCompositeAsset` (1).
    // Plus the four cells of an invoice that takes the goods out (warehouse, batch, serials, cost account), and Bán hàng dot 6's `taxIndustryGroup`.
    expect(columns(ROW_PLACES.salesItems)).toHaveLength(42);
    // Imported goods add the nine cells of the import tax table.
    // The warehouse and the batch of goods the invoice receives itself.
    // K57b adds the serial numbers and the two dates of the batch the invoice receives itself (3), as the stock entry's rows have them.
    expect(columns(ROW_PLACES.purchaseItems)).toHaveLength(50);
    expect(columns(ROW_PLACES.salesTaxes)).toHaveLength(13);
    expect(columns(ROW_PLACES.purchaseTaxes)).toHaveLength(16);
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

describe('a number stands once in the totals card', () => {
  const sales = INVOICE_KINDS.sales;
  const draft = (values: Record<string, string>) =>
    invoiceTotals(sales, values, [], { approved: true, view: true });

  it('leaves out the goods line, the owed line and the bar when nothing sets them apart from the total', () => {
    const unpaid = draft({
      total: '1000',
      netTotal: '1000',
      grandTotal: '1000',
      roundedTotal: '1000',
      outstandingAmount: '1000',
    });
    expect(unpaid.lines).toEqual([]);
    // An approved invoice always says what is still owed (wave 2c, the mockup's "Còn nợ").
    expect(unpaid.outstanding).toBe(1000);
    expect(unpaid.progress).toBeUndefined();
  });

  it('draws the goods line once a discount, tax or rounding makes it differ from the total', () => {
    const view = draft({
      total: '1000',
      netTotal: '900',
      grandTotal: '900',
      roundedTotal: '900',
      discountAmount: '100',
      outstandingAmount: '900',
    });
    expect(view.lines.map((line) => line.key)).toEqual([
      'total',
      'netTotal',
      'discount',
    ]);
  });

  it('draws the owed line and the bar only for a part paid, not for nothing paid or all paid', () => {
    const base = {
      total: '1000',
      netTotal: '1000',
      grandTotal: '1000',
      roundedTotal: '1000',
    };
    const part = draft({ ...base, outstandingAmount: '600' });
    expect(part.outstanding).toBe(600);
    expect(part.progress).toBeCloseTo(0.4);
    const paid = draft({ ...base, outstandingAmount: '0' });
    expect(paid.outstanding).toBe(0);
    expect(paid.progress).toBeUndefined();
  });
});

describe('the cells a work step moved are not the person’s edits', () => {
  const base = {
    values: { customer: '', territory: '', total: '0' },
    lines: {
      items: [{ key: 'a', values: { itemCode: '', qty: '1' } }],
      taxes: [],
    },
  };
  it('rebases what the form brought in, so only the typed cell counts', () => {
    // The person picks a customer (typed); the form brings the territory and a tax row (its own work).
    const typed = {
      values: { customer: 'c1', territory: '', total: '0' },
      lines: base.lines,
    };
    const brought = {
      values: { customer: 'c1', territory: 'north', total: '0' },
      lines: {
        items: base.lines.items,
        taxes: [{ key: 't', values: { description: 'VAT' } }],
      },
    };
    const moved = rebase(base, typed, brought);
    // Only the customer the person picked counts: the territory and the tax row are in the baseline now.
    expect(editedCells(moved, brought)).toBe(1);
    expect(editedCells(base, brought)).toBe(3);
  });

  it('keeps a row the person added as theirs even when the form works on it', () => {
    const typed = {
      ...base,
      lines: {
        ...base.lines,
        items: [...base.lines.items, { key: 'b', values: { qty: '' } }],
      },
    };
    const worked = {
      ...typed,
      lines: {
        ...typed.lines,
        items: [
          ...base.lines.items,
          { key: 'b', values: { qty: '1', conversionFactor: '1' } },
        ],
      },
    };
    expect(editedCells(rebase(base, typed, worked), worked)).toBe(1);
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
