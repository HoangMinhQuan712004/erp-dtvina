import { describe, expect, it } from 'vitest';

import { holds } from '../../client/pages/catalogs/conditions.js';
import { draftWithCard } from '../../client/pages/accounting/invoices/draft.js';
import {
  INVOICE_KINDS,
  itemRules,
} from '../../client/pages/accounting/invoices/kinds.js';
import {
  ROW_PLACES,
  type Cell,
} from '../../client/pages/accounting/invoices/places.js';
import {
  cellUnit,
  itemDiffShown,
} from '../../client/pages/accounting/invoices/row-rules.js';
import { rowsWithoutCard } from '../../client/pages/accounting/assets/purchase-cards.js';
import type { CatalogDraft } from '../../client/pages/catalogs/form-model.js';

/**
 * U-B20-2: the fixed-asset cells of an invoice row (purchase_invoice_item.json and sales_invoice_item.json `depends_on`),
 * and the sale a card's "Bán" button opens (asset.py `make_sales_invoice`).
 */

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

describe('the purchase row of a fixed-asset item', () => {
  it('asks the location and shows the category only while the row buys an asset', () => {
    for (const name of ['assetLocation', 'assetCategory']) {
      expect(shown(purchase, name, { isFixedAsset: 'true' })).toBe(true);
      expect(shown(purchase, name, { isFixedAsset: '' })).toBe(false);
      expect(shown(purchase, name, { isFixedAsset: 'false' })).toBe(false);
    }
  });

  it('only reads the category (the item gives it), and types the location', () => {
    const rules = itemRules(purchase);
    expect(rules.readOnly).toHaveProperty('assetCategory');
    expect(rules.readOnly).not.toHaveProperty('assetLocation');
  });

  it('puts both in the strip and the flag among the cells the row carries and never draws', () => {
    expect(names(ROW_PLACES.purchaseItems.strip)).toEqual(
      expect.arrayContaining(['assetLocation', 'assetCategory']),
    );
    expect(names(ROW_PLACES.purchaseItems.system)).toContain('isFixedAsset');
  });
});

describe('the sales row of a fixed-asset item', () => {
  it('asks for the card only on a row of a fixed-asset item', () => {
    expect(shown(sales, 'asset', { isFixedAsset: 'true' })).toBe(true);
    expect(shown(sales, 'asset', { isFixedAsset: '' })).toBe(false);
  });

  it('holds the two values the card had when sold as read-only money, drawn only once they are there', () => {
    const rules = itemRules(sales);
    expect(rules.readOnly).toHaveProperty('assetGrossValue');
    expect(rules.readOnly).toHaveProperty('assetValueAfterDepreciation');
    expect(cellUnit('items', 'assetGrossValue', {})).toBe('money');
    expect(cellUnit('items', 'assetValueAfterDepreciation', {})).toBe('money');
    expect(itemDiffShown('assetGrossValue', { assetGrossValue: '' })).toBe(
      false,
    );
    expect(itemDiffShown('assetGrossValue', { assetGrossValue: '0' })).toBe(
      false,
    );
    expect(
      itemDiffShown('assetGrossValue', { assetGrossValue: '60000000' }),
    ).toBe(true);
    expect(names(ROW_PLACES.salesItems.stripDiff)).toEqual(
      expect.arrayContaining([
        'assetGrossValue',
        'assetValueAfterDepreciation',
      ]),
    );
    expect(names(ROW_PLACES.salesItems.strip)).toContain('asset');
  });
});

describe('the sale a card opens', () => {
  const base: CatalogDraft = {
    values: { postingDate: '2026-11-30' },
    lines: {},
  } as unknown as CatalogDraft;
  const card = {
    id: 'asset-1',
    itemCode: 'item-1',
    totalAssetCost: '60000000',
    valueAfterDepreciation: '55000000',
  };

  it('has one row of the card’s item with the card, the quantity to sell and what the card is worth', () => {
    const draft = draftWithCard(base, card, 2);
    expect(draft.values.postingDate).toBe('2026-11-30');
    expect(draft.lines.items).toHaveLength(1);
    expect(draft.lines.items![0]!.values).toEqual({
      itemCode: 'item-1',
      qty: '2',
      isFixedAsset: 'true',
      asset: 'asset-1',
      assetGrossValue: '60000000',
      assetValueAfterDepreciation: '55000000',
    });
  });

  it('sells one unit when the quantity in the address is missing or wrong', () => {
    for (const quantity of [Number.NaN, 0, -3])
      expect(
        draftWithCard(base, card, quantity).lines.items![0]!.values.qty,
      ).toBe('1');
  });
});

describe('the rows of a purchase invoice that have no card', () => {
  const rows = [
    { key: 'row-1', values: { isFixedAsset: 'true' } },
    { key: 'row-2', values: { isFixedAsset: 'true' } },
    { key: 'row-3', values: { isFixedAsset: '' } },
  ];

  it('are the rows that buy an asset and that no card names', () => {
    expect(
      rowsWithoutCard(rows, [{ id: 'a', purchaseInvoiceItem: 'row-1' }]),
    ).toEqual(['row-2']);
  });

  it('are none once every such row has a card, and a row of an ordinary item never counts', () => {
    expect(
      rowsWithoutCard(rows, [
        { id: 'a', purchaseInvoiceItem: 'row-1' },
        { id: 'b', purchaseInvoiceItem: 'row-2' },
      ]),
    ).toEqual([]);
  });
});
