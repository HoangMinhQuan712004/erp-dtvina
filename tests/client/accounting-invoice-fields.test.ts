import { describe, expect, it } from 'vitest';

import {
  HEAD_SURFACE,
  ITEM_SURFACE,
} from '../../client/pages/accounting/invoices/kinds.js';
import {
  PURCHASE_HEADER_FIELDS,
  PURCHASE_ITEM_FIELDS,
  SALES_HEADER_FIELDS,
  SALES_ITEM_FIELDS,
} from '../../server/accounting/invoice-fields.js';
import { taxCategoryField } from '../../server/accounting/tax-types.js';

/** Every stage-1 field of the invoices (hoa-don.md, tables 1.1 to 1.10) has a place on the screen: typed, shown or carried. */

const covered = (surface: Record<string, readonly string[]>): Set<string> =>
  new Set(Object.values(surface).flat());

describe('invoice screen covers every stage-1 field', () => {
  it('head: nothing on the server is missing from the screen', () => {
    const screen = covered(HEAD_SURFACE);
    const server = new Set([
      ...Object.keys(SALES_HEADER_FIELDS),
      ...Object.keys(PURCHASE_HEADER_FIELDS),
    ]);
    expect([...server].filter((name) => !screen.has(name))).toEqual([]);
  });

  it('item rows: nothing on the server is missing from the screen', () => {
    const screen = covered(ITEM_SURFACE);
    const server = new Set([
      ...Object.keys(SALES_ITEM_FIELDS),
      ...Object.keys(PURCHASE_ITEM_FIELDS),
    ]);
    expect([...server].filter((name) => !screen.has(name))).toEqual([]);
  });

  it('a field sits in one list only, and the screen names no field the server lacks', () => {
    for (const [surface, fields] of [
      // The tax category is the one head field the invoice types add beside these lists (`invoice-type.ts`, B12).
      [HEAD_SURFACE, [SALES_HEADER_FIELDS, PURCHASE_HEADER_FIELDS, taxCategoryField()]],
      [ITEM_SURFACE, [SALES_ITEM_FIELDS, PURCHASE_ITEM_FIELDS]],
    ] as const) {
      const all = Object.values(surface).flat();
      expect(all.length).toBe(new Set(all).size);
      const server = new Set(fields.flatMap((one) => Object.keys(one)));
      expect(all.filter((name) => !server.has(name))).toEqual([]);
    }
  });
});
