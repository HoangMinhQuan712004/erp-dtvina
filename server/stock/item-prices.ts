import type { DatabaseConnection } from '@nocobase/db';

import { flag, text } from '../accounting/records.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';

/**
 * "Giá mua chuẩn" and "Giá bán chuẩn" of an item (owner, 2026-12-22): its line, in the stock unit, on the price list of
 * buying and of selling settings. The price lives on the list, so it is read and written as the list's own line, through
 * the document service: the list's permission and audit apply.
 */
export const PRICE_SIDES = ['buying', 'selling'] as const;
export type PriceSide = (typeof PRICE_SIDES)[number];

/** The list the settings name, else the one the default masters install. */
const FALLBACK: Record<PriceSide, readonly string[]> = {
  buying: ['Bảng giá mua chuẩn', 'Standard Buying'],
  selling: ['Bảng giá bán chuẩn', 'Standard Selling'],
};

export interface ItemPrice {
  /** `null`: no such list, or the caller may not open it. */
  readonly list: string | null;
  readonly price: number | null;
  readonly editable: boolean;
}

async function listOf(
  connection: DatabaseConnection,
  side: PriceSide,
): Promise<string | undefined> {
  const setting = await connection.query
    .selectFrom(side === 'buying' ? 'buyingSettings' : 'sellingSettings')
    .select([`${side}PriceList`])
    .where('id', '=', 'main')
    .executeTakeFirst<Record<string, unknown>>();
  const named = text(setting?.[`${side}PriceList`]);
  const lists = await connection.query
    .selectFrom('priceLists')
    .select(['id', 'name', 'active', side])
    .execute<Record<string, unknown>>();
  const usable = lists.filter((row) => flag(row[side]) && flag(row.active));
  const found =
    usable.find((row) => String(row.id) === named) ??
    usable.find((row) => FALLBACK[side].includes(String(row.name)));
  return found ? String(found.id) : undefined;
}

const forStockUnit = (
  line: Record<string, unknown>,
  item: string,
  uom: string,
): boolean =>
  text(line.item) === item && (!text(line.uom) || text(line.uom) === uom);

async function stockUnit(
  connection: DatabaseConnection,
  item: string,
): Promise<string> {
  const row = await connection.query
    .selectFrom('items')
    .select(['uom'])
    .where('id', '=', item)
    .executeTakeFirst<Record<string, unknown>>();
  return text(row?.uom) ?? '';
}

export async function itemPrices(
  connection: DatabaseConnection,
  documents: DocumentService,
  caller: DocumentCaller,
  item: string,
): Promise<Record<PriceSide, ItemPrice>> {
  const uom = await stockUnit(connection, item);
  const read = async (side: PriceSide): Promise<ItemPrice> => {
    const list = await listOf(connection, side);
    const none = { list: null, price: null, editable: false };
    if (!list || !(await documents.canView(caller, 'priceList', list)))
      return none;
    const lines = await connection.query
      .selectFrom('priceListLines')
      .select(['item', 'uom', 'price'])
      .where('documentId', '=', list)
      .where('item', '=', item)
      .execute<Record<string, unknown>>();
    const line = lines.find((row) => forStockUnit(row, item, uom));
    const type = documents.type('priceList');
    return {
      list,
      price: line ? Number(line.price) : null,
      editable: await documents.canAct(caller, type, list, 'update'),
    };
  };
  return { buying: await read('buying'), selling: await read('selling') };
}

/** Writes one side's price; `null` takes the line off the list. */
export async function setItemPrice(
  connection: DatabaseConnection,
  documents: DocumentService,
  caller: DocumentCaller,
  item: string,
  side: PriceSide,
  price: number | null,
): Promise<boolean> {
  const list = await listOf(connection, side);
  if (!list) return false;
  const uom = await stockUnit(connection, item);
  const record = await documents.get(caller, 'priceList', list);
  const lines = (
    (record.lines as Record<string, Record<string, unknown>[]> | undefined)
      ?.items ?? []
  ).map((line) => ({
    item: line.item,
    uom: line.uom ?? null,
    price: line.price,
  }));
  const at = lines.findIndex((line) => forStockUnit(line, item, uom));
  if (price === null) {
    if (at < 0) return true;
    lines.splice(at, 1);
  } else if (at < 0) lines.push({ item, uom: uom || null, price });
  else if (Number(lines[at].price) === price) return true;
  else lines[at] = { ...lines[at], price };
  await documents.update(caller, 'priceList', list, {}, {
    items: lines.map((values) => ({ values })),
  });
  return true;
}
