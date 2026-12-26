import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { flag, text } from '../accounting/records.js';
import { DocumentError } from '../documents/values.js';
import type { UomErrorReason } from './uom-errors.js';

/**
 * Units of measure conversion (docs/design/mua-hang-fields/dot-0-nen.md, mục 1; "Quyết định của điều phối" 1 and 3). The factor of a
 * unit for an item is, in this order: 1 for the stock unit, the item's own row (`itemUoms`), the common table (`uomConversions`)
 * one way, then the other way round; none of them is a refusal, never 1 (ERPNext `get_conversion_factor` answers 1).
 */

type Row = Record<string, unknown>;

export function uomError(
  reason: UomErrorReason,
  message: string,
  field?: string,
  metadata?: Readonly<Record<string, unknown>>,
): DocumentError {
  return new DocumentError(reason, message, field, undefined, metadata);
}

export interface UnitFactor {
  readonly stockUom: string;
  /** 1 unit = `factor` × the stock unit. */
  readonly factor: number;
}

const FACTOR_PLACES = 9;

const itemRow = (tx: DatabaseConnection, itemId: string) =>
  tx.query
    .selectFrom('items')
    .select(['name', 'uom'])
    .where('id', '=', itemId)
    .executeTakeFirst<Row>();

async function uomName(tx: DatabaseConnection, id: string): Promise<string> {
  const row = await tx.query
    .selectFrom('uoms')
    .select('name')
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  return text(row?.name) ?? id;
}

/** The common table's factor from `uom` to `stockUom`, or null. */
async function commonFactor(
  tx: DatabaseConnection,
  uom: string,
  stockUom: string,
): Promise<number | null> {
  const direct = await tx.query
    .selectFrom('uomConversions')
    .select('factor')
    .where('fromUom', '=', uom)
    .where('toUom', '=', stockUom)
    .executeTakeFirst<Row>();
  if (numberOf(direct?.factor) > 0) return numberOf(direct?.factor);
  const inverse = await tx.query
    .selectFrom('uomConversions')
    .select('factor')
    .where('fromUom', '=', stockUom)
    .where('toUom', '=', uom)
    .executeTakeFirst<Row>();
  return numberOf(inverse?.factor) > 0
    ? roundTo(1 / numberOf(inverse?.factor), FACTOR_PLACES)
    : null;
}

/** The stock unit of the item and what one `uom` is worth in it; `field` names the cell a refusal points at. */
export async function factorOf(
  tx: DatabaseConnection,
  itemId: string,
  uom: string,
  field?: string,
): Promise<UnitFactor> {
  const item = await itemRow(tx, itemId);
  const stockUom = text(item?.uom);
  if (stockUom) {
    if (uom === stockUom) return { stockUom, factor: 1 };
    const own = await tx.query
      .selectFrom('itemUoms')
      .select('conversionFactor')
      .where('documentId', '=', itemId)
      .where('uom', '=', uom)
      .executeTakeFirst<Row>();
    const factor =
      numberOf(own?.conversionFactor) ||
      (await commonFactor(tx, uom, stockUom));
    if (factor) return { stockUom, factor };
  }
  const names = {
    item: text(item?.name) ?? itemId,
    uom: await uomName(tx, uom),
  };
  throw uomError(
    'ITEM_UOM_NOT_FOUND',
    `The item ${names.item} has no conversion factor for the unit ${names.uom}.`,
    field,
    names,
  );
}

/**
 * `qty` in the stock unit. A unit that counts whole things only takes a whole quantity, on either side (ERPNext
 * `validate_uom_is_integer` for `uom/qty` and `stock_uom/stock_qty`).
 */
export async function toStock(
  tx: DatabaseConnection,
  qty: number,
  factor: number,
  units: { readonly uom: string; readonly stockUom: string },
  field?: string,
): Promise<number> {
  const stockQty = roundTo(qty * factor, FACTOR_PLACES);
  for (const [unit, amount] of [
    [units.uom, qty],
    [units.stockUom, stockQty],
  ] as const) {
    if (Number.isInteger(amount)) continue;
    const row = await tx.query
      .selectFrom('uoms')
      .select(['name', 'wholeNumber'])
      .where('id', '=', unit)
      .executeTakeFirst<Row>();
    if (!flag(row?.wholeNumber)) continue;
    const name = text(row?.name) ?? unit;
    throw uomError(
      'ITEM_UOM_FRACTION',
      `The unit ${name} takes whole numbers only.`,
      field,
      { uom: name },
    );
  }
  return stockQty;
}

/** The price of an item in a price list for a unit: the line of that unit, else the stock unit's line × the factor, else null. */
export async function priceOf(
  tx: DatabaseConnection,
  priceListId: string,
  itemId: string,
  uom: string,
): Promise<number | null> {
  const lines = await tx.query
    .selectFrom('priceListLines')
    .select(['uom', 'price'])
    .where('documentId', '=', priceListId)
    .where('item', '=', itemId)
    .execute<Row>();
  const exact = lines.find((line) => line.uom === uom);
  if (exact) return numberOf(exact.price);
  const item = await itemRow(tx, itemId);
  const stock = lines.find((line) => line.uom === text(item?.uom));
  if (!stock) return null;
  try {
    const { factor } = await factorOf(tx, itemId, uom);
    return roundTo(numberOf(stock.price) * factor, 2);
  } catch (error) {
    if (error instanceof DocumentError) return null;
    throw error;
  }
}

export interface ItemUnit {
  readonly uom: string;
  readonly name: string;
  readonly factor: number;
  /** Where the factor comes from. */
  readonly source: 'stock' | 'item' | 'common';
}

export interface ItemUnits {
  readonly stockUom: string | null;
  readonly units: readonly ItemUnit[];
}

/**
 * Every unit a line of each item may be written in, the stock unit first: what the pickers offer. The same few queries however many
 * items there are (one more per stock unit they are kept in).
 */
export async function itemUnits(
  tx: DatabaseConnection,
  itemIds: readonly string[],
): Promise<Record<string, ItemUnits>> {
  const ids = [...new Set(itemIds)];
  if (!ids.length) return {};
  const items = await tx.query
    .selectFrom('items')
    .select(['id', 'uom'])
    .where('id', 'in', ids)
    .execute<Row>();
  const own = await tx.query
    .selectFrom('itemUoms')
    .select(['documentId', 'uom', 'conversionFactor'])
    .where('documentId', 'in', ids)
    .orderBy('sort')
    .execute<Row>();
  const common = new Map<string, ReadonlyMap<string, number>>();
  const found = new Map<string, Map<string, Omit<ItemUnit, 'name' | 'uom'>>>();
  for (const item of items) {
    const stockUom = text(item.uom);
    if (!stockUom) continue;
    const units = new Map<string, Omit<ItemUnit, 'name' | 'uom'>>([
      [stockUom, { factor: 1, source: 'stock' }],
    ]);
    for (const row of own)
      if (row.documentId === item.id && !units.has(String(row.uom)))
        units.set(String(row.uom), {
          factor: numberOf(row.conversionFactor),
          source: 'item',
        });
    if (!common.has(stockUom))
      common.set(stockUom, await commonUnits(tx, stockUom));
    for (const [uom, factor] of common.get(stockUom)!)
      if (!units.has(uom)) units.set(uom, { factor, source: 'common' });
    found.set(String(item.id), units);
  }
  const named = [
    ...new Set([...found.values()].flatMap((units) => [...units.keys()])),
  ];
  const names = named.length
    ? await tx.query
        .selectFrom('uoms')
        .select(['id', 'name'])
        .where('id', 'in', named)
        .execute<Row>()
    : [];
  const nameOf = new Map(
    names.map((row) => [String(row.id), String(row.name)]),
  );
  return Object.fromEntries(
    items.map((item) => {
      const units = found.get(String(item.id));
      return [
        String(item.id),
        {
          stockUom: text(item.uom),
          units: [...(units ?? [])].map(([uom, rest]) => ({
            uom,
            name: nameOf.get(uom) ?? uom,
            ...rest,
          })),
        },
      ];
    }),
  );
}

/** The units the common table relates to `stockUom`, each with what one of it is worth in `stockUom`. */
export async function commonUnits(
  tx: DatabaseConnection,
  stockUom: string,
): Promise<ReadonlyMap<string, number>> {
  const found = new Map<string, number>();
  const direct = await tx.query
    .selectFrom('uomConversions')
    .select(['fromUom', 'factor'])
    .where('toUom', '=', stockUom)
    .execute<Row>();
  for (const row of direct)
    found.set(String(row.fromUom), numberOf(row.factor));
  const inverse = await tx.query
    .selectFrom('uomConversions')
    .select(['toUom', 'factor'])
    .where('fromUom', '=', stockUom)
    .execute<Row>();
  for (const row of inverse)
    if (!found.has(String(row.toUom)))
      found.set(
        String(row.toUom),
        roundTo(1 / numberOf(row.factor), FACTOR_PLACES),
      );
  return found;
}

/**
 * The conversion table of an item as it is saved (`lines` rule): no stock unit, no unit twice, factors above zero; the purchase
 * unit is the stock unit or one a factor is found for.
 */
export async function checkItemUoms(
  tx: DatabaseConnection,
  item: { readonly uom: unknown; readonly purchaseUom: unknown },
  rows: readonly Row[],
): Promise<void> {
  const stockUom = text(item.uom);
  const seen = new Set<string>();
  for (const [index, row] of rows.entries()) {
    const uom = text(row.uom);
    const at = (field: string) => `lines.uoms.${index}.${field}`;
    if (!uom) continue;
    const name = await uomName(tx, uom);
    if (uom === stockUom)
      throw uomError(
        'ITEM_UOM_STOCK',
        `${name} is the stock unit of the item and needs no conversion.`,
        at('uom'),
        {
          uom: name,
        },
      );
    if (seen.has(uom))
      throw uomError(
        'ITEM_UOM_DUPLICATE',
        `The unit ${name} is already in the conversion table.`,
        at('uom'),
        { uom: name },
      );
    seen.add(uom);
    if (!(numberOf(row.conversionFactor) > 0))
      throw uomError(
        'ITEM_UOM_FACTOR',
        'A conversion factor is more than zero.',
        at('conversionFactor'),
      );
  }
  const purchase = text(item.purchaseUom);
  if (!purchase || purchase === stockUom || seen.has(purchase)) return;
  if (stockUom && (await commonFactor(tx, purchase, stockUom))) return;
  throw uomError(
    'ITEM_PURCHASE_UOM',
    'The purchase unit is the stock unit or a unit of the conversion table.',
    'purchaseUom',
  );
}

/** Which of these units take whole numbers only (Cái, Bộ, Đôi). */
export async function wholeUnitsOf(
  tx: DatabaseConnection,
  ids: readonly (string | null | undefined)[],
): Promise<ReadonlySet<string>> {
  const wanted = [...new Set(ids.filter((id): id is string => !!id))];
  if (!wanted.length) return new Set();
  const rows = await tx.query
    .selectFrom('uoms')
    .select(['id', 'wholeNumber'])
    .where('id', 'in', wanted)
    .execute<Row>();
  return new Set(
    rows.filter((row) => flag(row.wholeNumber)).map((row) => String(row.id)),
  );
}

/**
 * A figure to buy or to issue in a whole-number unit goes up to the next whole one (ERPNext `must_be_whole_number`). Sum the
 * needs first and round once: 26,4 + 26,4 is 53, not 54.
 */
export const upWhole = (qty: number, whole: boolean): number =>
  whole && qty > 0 ? Math.ceil(Math.round(qty * 1000) / 1000) : qty;
