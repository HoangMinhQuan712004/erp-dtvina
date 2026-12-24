// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import { orderTaskFacts } from '../../server/approval/facts.js';

vi.mock('../../server/sales/availability.js', () => ({
  sellableQuantities: async () => ({ item1: 8 }),
}));

vi.mock('../../server/accounting/credit-limit.js', () => ({
  // Books, orders and deliveries not yet invoiced: what the credit limit is checked against.
  customerOutstanding: async () => 90,
  creditLimitOf: async () => 100,
}));
vi.mock('../../server/accounting/company.js', () => ({
  readCompany: async () => ({ defaultCurrency: 'VND' }),
}));
vi.mock('../../server/documents/party-reach.js', () => ({
  partyReach: async () => ({}),
  reachesParty: () => true,
}));
// "Công nợ phải thu": confirmed invoices only.
vi.mock('../../server/sales/receivables.js', () => ({
  receivableEntries: async () => [{ outstandingBase: 30 }],
}));

/** Without the price group no unit price, price change or debt leaves the server (neither as a zero). */
const nothing = undefined as never;
const line = { id: 'l1', rate: 500, lastPurchaseRate: 400, itemName: 'PP' };

describe('figures of an approval task without the price group', () => {
  it('answers no money for a purchase order', async () => {
    const facts = await orderTaskFacts(
      nothing,
      nothing,
      nothing,
      'purchaseOrder',
      { id: 'o1', supplier: 's1', lines: { items: [line] } },
      { priced: false },
    );
    expect(facts).toEqual({ lines: {} });
  });

  it('answers no unit price and no debt for a sales order', async () => {
    const facts = await orderTaskFacts(
      nothing,
      nothing,
      nothing,
      'salesOrder',
      { id: 'o1', customer: 'c1', lines: { items: [line] } },
      { priced: false },
    );
    expect(facts).toEqual({ lines: { l1: {} } });
  });

  it('reads the item of a sales order line from itemCode and says how much is short', async () => {
    const facts = await orderTaskFacts(
      nothing,
      nothing,
      nothing,
      'salesOrder',
      { id: 'o1', lines: { items: [{ id: 'l1', itemCode: 'item1', qty: 10 }] } },
      { priced: false },
    );
    expect(facts).toEqual({ lines: { l1: { stock: 8, short: 2 } } });
  });

  it('says the customer owes what Công nợ phải thu says, and checks the limit as before', async () => {
    const facts = await orderTaskFacts(
      nothing,
      nothing,
      nothing,
      'salesOrder',
      { id: 'o1', customer: 'c1', baseGrandTotal: 20, lines: { items: [] } },
      { priced: true },
    );
    expect(facts).toEqual({ lines: {}, owed: 30, limit: 100, over: 10 });
  });
});
