/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access --
   Raw knex over the physical tables, as the rest of the stock core; each value is narrowed where it is read. */
import type { Knex } from 'knex';

import { numberOf } from '../accounting/posting-math.js';
import { dateText } from '../accounting/records.js';
import { stockError } from './errors.js';
import { flt } from './strategy.js';

/**
 * The prices a method reads from a table before it values a row (docs/design/kho-fields/k1-phuong-phap.md 3.5, 3.6, 3.7):
 * - `Retail`: the margin of the warehouse (and of the item group inside it, else of every group), looked for in the warehouse, then in its
 *   ancestors from the nearest, taking the row with the latest `effectiveFrom` not after the day; and the selling price, from the price
 *   list of that row, else the item's standard price. The law says nothing on where either comes from (Q3), so a missing one refuses the
 *   voucher with a reason of its own;
 * - `Standard Cost`, `Book Rate`: the row of `itemStandardCosts` of the kind with the latest `effectiveDate` not after the day.
 * One reader serves one valuation run and remembers what it read.
 */

export const MARGIN_TABLE = 'retail_margin_rates';
export const COST_TABLE = 'item_standard_costs';

export interface RetailPrice {
  /** Selling price without tax, as read. */
  readonly price: number;
  readonly marginPercent: number;
  /** `price × (1 − margin / 100)`, to nine places (the precision of a rate). */
  readonly rate: number;
  readonly marginRateId: string;
  readonly priceSource: 'priceList' | 'standardPrice';
}

export interface PricedItem {
  readonly id: string;
  readonly standardPrice: number;
  readonly itemGroup: string | null;
}

export class PricingReader {
  private readonly chains = new Map<string, string[]>();
  private readonly retails = new Map<string, RetailPrice>();
  private readonly costs = new Map<string, number | null>();

  constructor(private readonly knex: Knex) {}

  /** The warehouse and its ancestors, the nearest first. */
  async chainOf(warehouse: string): Promise<string[]> {
    const known = this.chains.get(warehouse);
    if (known) return known;
    const house = await this.knex('warehouses').where('id', warehouse).first('lft', 'rgt');
    const ancestors = house
      ? ((await this.knex('warehouses')
          .where('lft', '<', numberOf(house.lft))
          .andWhere('rgt', '>', numberOf(house.rgt))
          .orderBy('lft', 'desc')
          .select('id')))
      : [];
    const chain = [warehouse, ...ancestors.map((row) => String(row.id))];
    this.chains.set(warehouse, chain);
    return chain;
  }

  /** The margin row in force for a warehouse and an item group on a day, or none. */
  async marginFor(
    warehouse: string,
    itemGroup: string | null,
    day: string,
  ): Promise<{ id: string; marginPercent: number; priceList: string | null } | undefined> {
    const chain = await this.chainOf(warehouse);
    const groups = itemGroup ? [itemGroup, ''] : [''];
    const rows = (await this.knex(MARGIN_TABLE)
      .whereIn('warehouse', chain)
      .whereIn('item_group', groups)
      .where('effective_from', '<=', day)
      .select('id', 'warehouse', 'item_group', 'margin_percent', 'price_list', 'effective_from'));
    for (const house of chain)
      for (const group of groups) {
        const mine = rows
          .filter((row) => row.warehouse === house && row.item_group === group)
          .sort((a, b) => (dateText(b.effective_from) ?? '').localeCompare(dateText(a.effective_from) ?? ''));
        if (mine[0])
          return {
            id: String(mine[0].id),
            marginPercent: numberOf(mine[0].margin_percent),
            priceList: (mine[0].price_list as string | null) ?? null,
          };
      }
    return undefined;
  }

  /** What an item leaves a warehouse at on a day by the retail method. Refuses when the margin or the price is missing. */
  async retail(item: PricedItem, warehouse: string, day: string): Promise<RetailPrice> {
    const key = `${item.id}\u0000${warehouse}\u0000${day}`;
    const known = this.retails.get(key);
    if (known) return known;
    const margin = await this.marginFor(warehouse, item.itemGroup, day);
    if (!margin)
      throw stockError(
        'ACCOUNTING_STOCK_RETAIL_MARGIN_MISSING',
        `No retail margin for ${item.id} in ${warehouse} on ${day}: set one for the warehouse, an item group of it or a warehouse above it.`,
        'warehouse',
        { itemCode: item.id, warehouse, day },
      );
    let price = 0;
    let source: RetailPrice['priceSource'] = 'standardPrice';
    if (margin.priceList) {
      // The retail price is the price of the stock unit.
      const line = await this.knex('price_list_lines as l')
        .join('items as i', function join() {
          this.on('i.id', 'l.item').andOn('i.uom', 'l.uom');
        })
        .where({ 'l.document_id': margin.priceList, 'l.item': item.id })
        .first('l.price as price');
      if (line && numberOf(line.price) > 0) {
        price = numberOf(line.price);
        source = 'priceList';
      }
    }
    if (!price && item.standardPrice > 0) price = item.standardPrice;
    if (!(price > 0))
      throw stockError(
        'ACCOUNTING_STOCK_RETAIL_PRICE_MISSING',
        `No retail price for ${item.id}: put it in the price list of the margin or give the item a standard price.`,
        'itemCode',
        { itemCode: item.id, warehouse, day },
      );
    const found: RetailPrice = {
      price,
      marginPercent: margin.marginPercent,
      rate: flt(price * (1 - margin.marginPercent / 100), 9),
      marginRateId: margin.id,
      priceSource: source,
    };
    this.retails.set(key, found);
    return found;
  }

  /** The standard cost or the book price of an item in force on a day, or `null` when none is. */
  async rateOf(itemCode: string, kind: 'standard' | 'book', day: string): Promise<number | null> {
    const key = `${itemCode}\u0000${kind}\u0000${day}`;
    if (this.costs.has(key)) return this.costs.get(key) ?? null;
    const row = await this.knex(COST_TABLE)
      .where({ item_code: itemCode, kind })
      .where('effective_date', '<=', day)
      .orderBy('effective_date', 'desc')
      .first('rate');
    const rate = row ? numberOf(row.rate) : null;
    this.costs.set(key, rate && rate > 0 ? rate : null);
    return this.costs.get(key) ?? null;
  }

  /** The same, refusing when none is in force. */
  async requireRate(itemCode: string, kind: 'standard' | 'book', day: string): Promise<number> {
    const rate = await this.rateOf(itemCode, kind, day);
    if (rate === null)
      throw stockError(
        'ACCOUNTING_STOCK_BOOK_RATE_MISSING',
        `No ${kind === 'book' ? 'book price' : 'standard cost'} in force for ${itemCode} on ${day}.`,
        'itemCode',
        { itemCode, kind, day },
      );
    return rate;
  }
}
