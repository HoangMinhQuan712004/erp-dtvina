import type { DatabaseConnection } from '@nocobase/db';

import { readCompany } from '../accounting/company.js';
import { roundTo } from '../accounting/posting-math.js';
import { text } from '../accounting/records.js';
import { factorOf, priceOf } from '../catalogs/uom.js';
import { readSettingsGroup } from '../settings/erp-settings.js';
import { lastBaseRate, readItems, readSupplier } from './shared.js';

/**
 * The price rule of a purchase line, in one place: the saves of an order and a receipt read it and so does the form
 * (`buyingLinePrices`).
 */

/**
 * The price of an item in a unit on a buying price list, in the document's currency. A price list carries no currency of
 * its own: its prices are in the company's and cannot be read into another.
 */
export async function listedBuyingPrice(
  tx: DatabaseConnection,
  priceList: string,
  itemId: string,
  uom: string,
  currencies: { readonly company: string; readonly currency: string },
): Promise<number | null> {
  return currencies.company === currencies.currency
    ? priceOf(tx, priceList, itemId, uom)
    : null;
}

/** The newest receipt's price for one unit of `factor` stock units, in a currency at `conversionRate`. */
export function lastRateIn(
  last: number | null,
  factor: number,
  conversionRate: number,
): number | null {
  return last === null ? null : roundTo((last * factor) / conversionRate, 9);
}

/**
 * The rates the save of a purchase line without one would put there, by `item:unit` (the unit left out means the unit
 * the item is bought in). A pair without a price is left out. The price list is the document's own, else the
 * supplier's, else the default; without a listed price, the last buying price when Buying Settings say so.
 */
export async function buyingLinePrices(
  tx: DatabaseConnection,
  input: {
    readonly supplier: string;
    readonly priceList?: string;
    readonly currency?: string;
    readonly conversionRate?: number;
    readonly lines: readonly { readonly item: string; readonly uom: string }[];
  },
): Promise<Record<string, { rate: number; listed: boolean }>> {
  const supplier = await readSupplier(tx, input.supplier);
  const settings = await readSettingsGroup(tx, 'buying');
  const priceList =
    input.priceList ?? supplier.priceList ?? text(settings.buyingPriceList);
  const company = (await readCompany(tx)).defaultCurrency;
  const currency = input.currency ?? supplier.currency ?? company;
  // Without a typed rate of exchange a foreign amount cannot be worked out: the save will, at the day's rate.
  const conversionRate =
    currency === company ? 1 : (input.conversionRate ?? 0);
  const items = await readItems(
    tx,
    input.lines.map((line) => line.item),
  );
  const prices: Record<string, { rate: number; listed: boolean }> = {};
  for (const line of input.lines) {
    const item = items.get(line.item);
    if (!item) continue;
    const uom = line.uom || item.purchaseUom || item.stockUom;
    const listed = priceList
      ? await listedBuyingPrice(tx, priceList, item.id, uom, {
          company,
          currency,
        })
      : null;
    let rate = listed !== null && listed > 0 ? listed : null;
    if (
      rate === null &&
      settings.autoFillLastRate === true &&
      conversionRate > 0
    ) {
      const { factor } = await factorOf(tx, item.id, uom, 'uom').catch(() => ({
        factor: 0,
      }));
      if (factor > 0)
        rate = lastRateIn(
          await lastBaseRate(tx, item.id),
          factor,
          conversionRate,
        );
    }
    if (rate !== null)
      prices[`${line.item}:${line.uom}`] = { rate, listed: listed !== null };
  }
  return prices;
}
