import type { DatabaseConnection } from '@nocobase/db';

import { readCompany } from '../accounting/company.js';
import { text } from '../accounting/records.js';
import { priceOf } from '../catalogs/uom.js';
import { readSettingsGroup } from '../settings/erp-settings.js';
import { readCustomer, readItems, type Row } from './shared.js';

/** The price rule of a sale line, in one place: the save reads it (`buildSalesDocument`) and so does the form (`linePrices`). */

/** The price of an item in a unit on the price list, else (when Selling Settings say so) on the default one. */
export async function listedPrice(
  tx: DatabaseConnection,
  settings: Row,
  priceList: string,
  itemId: string,
  uom: string,
): Promise<number | null> {
  const listed = await priceOf(tx, priceList, itemId, uom);
  const fallback = text(settings.sellingPriceList);
  return listed === null &&
    settings.fallbackToDefaultPriceList === true &&
    fallback &&
    fallback !== priceList
    ? priceOf(tx, fallback, itemId, uom)
    : listed;
}

/**
 * The prices the save would put on lines that carry none, by `item:unit` (the unit left out means the stock unit). A pair
 * without a price is left out. The price list is the document's own, else the customer's, else the default.
 */
export async function linePrices(
  tx: DatabaseConnection,
  input: {
    readonly customer: string;
    readonly priceList?: string;
    readonly currency?: string;
    readonly lines: readonly { readonly item: string; readonly uom: string }[];
  },
): Promise<Record<string, number>> {
  const customer = await readCustomer(tx, input.customer);
  const settings = await readSettingsGroup(tx, 'selling');
  const priceList =
    input.priceList ?? customer.priceList ?? text(settings.sellingPriceList);
  if (!priceList) return {};
  // A price list carries no currency of its own: its prices are in the company's, and cannot be read into another.
  const company = (await readCompany(tx)).defaultCurrency;
  if ((input.currency ?? customer.currency ?? company) !== company) return {};
  const items = await readItems(
    tx,
    input.lines.map((line) => line.item),
  );
  const prices: Record<string, number> = {};
  for (const line of input.lines) {
    const item = items.get(line.item);
    if (!item) continue;
    const price = await listedPrice(
      tx,
      settings,
      priceList,
      item.id,
      line.uom || item.stockUom,
    );
    if (price !== null) prices[`${line.item}:${line.uom}`] = price;
  }
  return prices;
}
