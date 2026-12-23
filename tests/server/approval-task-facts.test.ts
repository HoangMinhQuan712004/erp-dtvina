// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { orderTaskFacts } from '../../server/approval/facts.js';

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
});
