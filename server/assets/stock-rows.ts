 
import type { Knex } from 'knex';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { flag, text } from '../accounting/records.js';
import { parseSerials } from '../stock/serials.js';
import { assetStockError } from './stock-link-errors.js';

type Row = Record<string, unknown>;

/**
 * What every row of stock a repair or a capitalisation takes must be (asset_repair.py `validate_serial_no` :392, asset_capitalization.py
 * `validate_stock_items` and the item checks of `stock_entry`): an item that is goods kept in stock and is not a fixed asset itself, in use;
 * a warehouse that exists; a quantity above zero; as many serial numbers as the quantity when the row names any. `field` is the name of the
 * quantity column of the table (`consumedQuantity` of a repair, `stockQty` of a capitalisation). The row is edited in place: the item name
 * and the quantity rounded. Returns the valuation rate of the item, the estimate of the row before the ledger gives the true one.
 */
export async function checkStockRow(
  knex: Knex,
  row: Row,
  index: number,
  line: 'stockItems',
  field: 'consumedQuantity' | 'stockQty',
): Promise<{ qty: number; rate: number; uom: string | null }> {
  const at = `lines.${line}.${index}`;
  const code = text(row.itemCode);
  const item: Row | undefined = code
    ? ((await knex('items')
        .where('id', code)
        .first(
          'id',
          'name',
          'uom',
          'is_stock_item',
          'is_fixed_asset',
          'active',
          'valuation_rate',
        )))
    : undefined;
  if (!item)
    throw assetStockError(
      'ACCOUNTING_ASSET_STOCK_ITEM',
      `Row #${index + 1}: choose the item.`,
      `${at}.itemCode`,
    );
  const name = text(item.name) ?? code!;
  if (!flag(item.is_stock_item) || flag(item.is_fixed_asset))
    throw assetStockError(
      'ACCOUNTING_ASSET_STOCK_ITEM',
      `Row #${index + 1}: ${name} is not goods kept in stock, or it is a fixed asset itself.`,
      `${at}.itemCode`,
      { item: name },
    );
  if (item.active === false || item.active === 0)
    throw assetStockError(
      'ACCOUNTING_ASSET_STOCK_ITEM',
      `Row #${index + 1}: ${name} has been disabled.`,
      `${at}.itemCode`,
      { item: name },
    );
  const warehouse = text(row.warehouse);
  if (!warehouse)
    throw assetStockError(
      'ACCOUNTING_ASSET_STOCK_WAREHOUSE',
      `Row #${index + 1}: choose the warehouse the material is taken from.`,
      `${at}.warehouse`,
    );
  if (!(await knex('warehouses').where({ id: warehouse }).first('id')))
    throw assetStockError(
      'ACCOUNTING_ASSET_STOCK_WAREHOUSE',
      `Row #${index + 1}: the warehouse does not exist.`,
      `${at}.warehouse`,
    );
  const qty = roundTo(numberOf(row[field]), 9);
  if (!(qty > 0))
    throw assetStockError(
      'ACCOUNTING_ASSET_STOCK_QTY',
      `Row #${index + 1}: the quantity must be above zero.`,
      `${at}.${field}`,
    );
  const serials = parseSerials(row.serialNo);
  if (serials.length && serials.length !== qty)
    throw assetStockError(
      'ACCOUNTING_ASSET_STOCK_QTY',
      `Row #${index + 1}: ${serials.length} serial numbers for a quantity of ${qty}.`,
      `${at}.serialNo`,
    );
  row[field] = qty;
  row.itemName = name;
  return { qty, rate: numberOf(item.valuation_rate), uom: text(item.uom) };
}
