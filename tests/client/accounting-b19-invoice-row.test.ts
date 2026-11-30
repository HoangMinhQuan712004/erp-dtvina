import { describe, expect, it } from 'vitest';

import { addMonths } from '../../server/accounting/date-math.js';
import { holds } from '../../client/pages/catalogs/conditions.js';
import {
  addMonthsText,
  deferredFromItem,
  deferredSideOf,
  endFromStart,
} from '../../client/pages/accounting/invoices/deferred.js';
import {
  INVOICE_KINDS,
  itemRules,
} from '../../client/pages/accounting/invoices/kinds.js';
import {
  ROW_PLACES,
  type Cell,
} from '../../client/pages/accounting/invoices/places.js';

/** U-B19: the deferred cells of an invoice row (sales_invoice_item.json / purchase_invoice_item.json `depends_on`). */

const sales = INVOICE_KINDS.sales;
const purchase = INVOICE_KINDS.purchase;
const shown = (
  kind: typeof sales | typeof purchase,
  name: string,
  values: Record<string, string>,
): boolean => {
  const rule = itemRules(kind).depends?.[name];
  return !rule || holds(rule, { values });
};
const names = (cells: readonly Cell[] | undefined) =>
  (cells ?? []).map(([name]) => name);

describe('which deferred cells a sales row shows', () => {
  it('shows only the switch while it is off', () => {
    const row = { enableDeferredRevenue: '' };
    expect(shown(sales, 'enableDeferredRevenue', row)).toBe(true);
    for (const name of [
      'deferredRevenueAccount',
      'serviceStartDate',
      'serviceEndDate',
      'serviceStopDate',
    ])
      expect(shown(sales, name, row)).toBe(false);
  });

  it('shows the account and the three dates once the switch is on', () => {
    const row = { enableDeferredRevenue: 'true' };
    for (const name of [
      'deferredRevenueAccount',
      'serviceStartDate',
      'serviceEndDate',
      'serviceStopDate',
    ])
      expect(shown(sales, name, row)).toBe(true);
  });

  it('asks for the two dates only while the switch is on, and never marks the account required', () => {
    const rules = itemRules(sales);
    expect(
      holds(rules.expected?.serviceStartDate, {
        values: { enableDeferredRevenue: 'true' },
      }),
    ).toBe(true);
    expect(
      holds(rules.expected?.serviceStartDate, {
        values: { enableDeferredRevenue: '' },
      }),
    ).toBe(false);
    expect(rules.mandatory?.deferredRevenueAccount).toBeUndefined();
  });

  it('keeps the purchase row on the expense switch and account', () => {
    const row = { enableDeferredExpense: 'true' };
    expect(shown(purchase, 'deferredExpenseAccount', row)).toBe(true);
    expect(shown(purchase, 'serviceEndDate', { enableDeferredExpense: '' })).toBe(
      false,
    );
    // The revenue cells are not on a purchase row at all.
    expect(names(ROW_PLACES.purchaseItems.strip)).not.toContain(
      'deferredRevenueAccount',
    );
    expect(names(ROW_PLACES.salesItems.strip)).not.toContain(
      'deferredExpenseAccount',
    );
  });
});

describe('what an item brings to its row', () => {
  const side = deferredSideOf('sales');
  const base = {
    side,
    row: {},
    itemAccount: '',
    groupAccount: '',
    companyAccount: 'ACC-COMPANY',
    postingDate: '2026-01-15',
  };

  it('brings nothing from an item that does not defer', () => {
    expect(
      deferredFromItem({ ...base, item: { enableDeferredRevenue: false } }),
    ).toEqual({});
  });

  it('switches the row on, starts it at the posting date and ends it after the item’s months', () => {
    expect(
      deferredFromItem({
        ...base,
        item: { enableDeferredRevenue: true, noOfMonths: 12 },
        itemAccount: 'ACC-ITEM',
      }),
    ).toEqual({
      enableDeferredRevenue: 'true',
      deferredRevenueAccount: 'ACC-ITEM',
      serviceStartDate: '2026-01-15',
      serviceEndDate: '2027-01-15',
    });
  });

  it('takes the account from the row, the item, the group, then the company', () => {
    const item = { enableDeferredRevenue: true, noOfMonths: 3 };
    const account = (input: Partial<Parameters<typeof deferredFromItem>[0]>) =>
      deferredFromItem({ ...base, item, ...input }).deferredRevenueAccount;
    expect(
      account({
        row: { deferredRevenueAccount: 'ACC-ROW' },
        itemAccount: 'ACC-ITEM',
        groupAccount: 'ACC-GROUP',
      }),
    ).toBe('ACC-ROW');
    expect(account({ itemAccount: 'ACC-ITEM', groupAccount: 'ACC-GROUP' })).toBe(
      'ACC-ITEM',
    );
    expect(account({ groupAccount: 'ACC-GROUP' })).toBe('ACC-GROUP');
    expect(account({})).toBe('ACC-COMPANY');
  });

  it('keeps an end the row already has, and a start the person typed', () => {
    const patch = deferredFromItem({
      ...base,
      item: { enableDeferredRevenue: true, noOfMonths: 12 },
      row: { serviceStartDate: '2026-03-01', serviceEndDate: '2026-12-31' },
    });
    expect(patch.serviceStartDate).toBe('2026-03-01');
    expect(patch.serviceEndDate).toBe('2026-12-31');
  });

  it('fills a row switched on by hand even when the item does not defer, leaving the end empty without months', () => {
    const patch = deferredFromItem({
      ...base,
      item: { enableDeferredRevenue: false },
      force: true,
    });
    expect(patch).toMatchObject({
      enableDeferredRevenue: 'true',
      deferredRevenueAccount: 'ACC-COMPANY',
      serviceStartDate: '2026-01-15',
      serviceEndDate: '',
    });
  });

  it('works the end out again from a typed start, only for an item with months', () => {
    expect(
      endFromStart(side, { noOfMonths: 6 }, '2026-02-10'),
    ).toBe('2026-08-10');
    expect(endFromStart(side, { noOfMonths: 0 }, '2026-02-10')).toBeUndefined();
    expect(endFromStart(side, { noOfMonths: 6 }, '')).toBeUndefined();
    // The purchase row counts `noOfMonthsExp`, not `noOfMonths`.
    expect(
      endFromStart(deferredSideOf('purchase'), { noOfMonths: 6, noOfMonthsExp: 2 }, '2026-02-10'),
    ).toBe('2026-04-10');
  });
});

describe('the month arithmetic is the server’s', () => {
  it('agrees with `add_months` on month ends, leap years and year ends', () => {
    for (const [date, months] of [
      ['2026-01-31', 1],
      ['2024-01-31', 1],
      ['2026-12-31', 2],
      ['2026-01-01', 12],
      ['2026-11-30', 3],
      ['2026-03-31', -1],
    ] as const)
      expect(addMonthsText(date, months)).toBe(addMonths(date, months));
  });
});
