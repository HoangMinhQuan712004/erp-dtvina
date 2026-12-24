import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';

import { checkItemUoms } from '../catalogs/uom.js';
import { checkReorderLevels } from '../purchasing/reorder-levels.js';
import type { DocumentRules } from '../documents/rules.js';
import { AccountingError } from './errors.js';
import { checkStockItem } from '../stock/item-rules.js';
import { checkItemBarcodes, unitsOf } from '../stock/barcodes.js';
import { checkVariantItem, updateVariants } from '../stock/variants.js';
import { flag, readCompanyRow, rowOf, text } from './records.js';

/**
 * The accounting rules of the items and the item groups (docs/design/accounting-fields/khai-bao.md: Item, Item Default, Item Tax,
 * Item Group), ported from stock/doctype/item/item.py and setup/doctype/item_group/item_group.py; each comment names the lines it
 * follows. erp2 has one company, so the defaults table and the tax table hold what one company needs and `company` is no column.
 * Not made here: the valuation rules of the item and the stock account check of a
 * default row (item.py 1923 to 1940: stock).
 */

/**
 * item.py 1891 to 1895, `validate_item_defaults`: one row of defaults for a company. The rows' warehouse, cost centre and account
 * belonging to the row's company (1898 to 1922) is vacuous with one company.
 */
function checkDefaultRows(
  rows: readonly Record<string, unknown>[],
  line: string,
): void {
  if (rows.length > 1)
    throw new AccountingError(
      'ACCOUNTING_ITEM_DEFAULT_DUPLICATE',
      'Cannot set multiple item defaults for a company.',
      `lines.${line}.1`,
    );
}

/** item.py 495 to 504, `validate_item_tax_net_rate_range`: the largest net rate is not below the smallest. */
function checkNetRateRange(rows: readonly Record<string, unknown>[]): void {
  for (const [index, row] of rows.entries())
    if (Number(row.maximumNetRate ?? 0) < Number(row.minimumNetRate ?? 0))
      throw new AccountingError(
        'ACCOUNTING_ITEM_TAX_RATE_RANGE',
        `Taxes row ${index + 1}: the maximum net rate cannot be smaller than the minimum net rate.`,
        `lines.taxes.${index}.maximumNetRate`,
      );
}

/**
 * item_group.py 41 to 56, `check_item_tax`: a template is not entered twice (with its tax category, which is stage 2, so the
 * template alone here).
 */
function checkTemplatesOnce(rows: readonly Record<string, unknown>[]): void {
  const seen = new Set<string>();
  for (const [index, row] of rows.entries()) {
    const template = text(row.itemTaxTemplate);
    if (!template) continue;
    if (seen.has(template))
      throw new AccountingError(
        'ACCOUNTING_ITEM_GROUP_TAX_TWICE',
        `Item tax template entered twice in row ${index + 1}.`,
        `lines.taxes.${index}.itemTaxTemplate`,
      );
    seen.add(template);
  }
}

/**
 * item.py 433 to 448, `validate_fixed_asset`: a fixed-asset item is not kept in stock and names its category (the stock-ledger check,
 * :441, needs the stock part); the flag stays on while an approved card of the item exists.
 */
async function checkFixedAsset(
  tx: DatabaseConnection,
  id: string | undefined,
  values: Record<string, unknown>,
  booksOff: boolean,
): Promise<void> {
  if (values.isFixedAsset === true || values.isFixedAsset === 1) {
    if (values.itemType === 'goods')
      throw new AccountingError(
        'ACCOUNTING_ITEM_ASSET_STOCK',
        'Fixed Asset Item must be a non-stock item.',
        'itemType',
      );
    if (!booksOff && !text(values.assetCategory))
      throw new AccountingError(
        'ACCOUNTING_ITEM_ASSET_CATEGORY_REQUIRED',
        'Asset Category is mandatory for Fixed Asset item.',
        'assetCategory',
      );
    return;
  }
  if (!id) return;
  const card = await tx.query
    .selectFrom('assets')
    .select(['id'])
    .where('itemCode', '=', id)
    .where('status', '=', 'approved')
    .limit(1)
    .executeTakeFirst<Record<string, unknown>>();
  if (card)
    throw new AccountingError(
      'ACCOUNTING_ITEM_ASSET_EXISTS',
      '"Is Fixed Asset" cannot be unchecked, as Asset record exists against the item.',
      'isFixedAsset',
    );
}

/**
 * item.py 188 to 212 and 331 to 359, `after_insert` and `add_price`: "Standard Selling Rate" is typed when an item is added and makes the
 * Item Price (a line of the price list: the item and its price). The list is the item's own default price list, else its group's
 * (`get_item_defaults`, `get_item_group_defaults`), when it is a selling list (`get_selling_price_list`), else "Standard Selling", the
 * list ERPNext ships; before it the list Selling Settings names (`selling_price_list`); with none of them there is no price made (`add_price` returns false). The
 * rate is not kept on the item: it is the price of the line, which is where the invoice reads it.
 */
const STANDARD_SELLING = 'Standard Selling';

async function sellingListOf(
  tx: DatabaseConnection,
  table: string,
  documentId: string,
): Promise<string | undefined> {
  const row = await tx.query
    .selectFrom(table)
    .select(['defaultPriceList'])
    .where('documentId', '=', documentId)
    .executeTakeFirst<Record<string, unknown>>();
  const id = text(row?.defaultPriceList);
  if (!id) return undefined;
  const list = await rowOf(tx, 'priceLists', id, ['selling']);
  return list && flag(list.selling) ? id : undefined;
}

async function addItemPrice(tx: DatabaseConnection, id: string): Promise<void> {
  const item = await rowOf(tx, 'items', id, [
    'standardPrice',
    'itemGroup',
    'uom',
  ]);
  const rate = Number(item?.standardPrice ?? 0);
  if (!item || !(rate > 0)) {
    if (item?.standardPrice !== null && item?.standardPrice !== undefined)
      await tx.query
        .updateTable('items')
        .set({ standardPrice: null })
        .where('id', '=', id)
        .execute();
    return;
  }
  let list =
    (await sellingListOf(tx, 'itemDefaultRows', id)) ??
    (text(item.itemGroup)
      ? await sellingListOf(tx, 'itemGroupDefaultRows', text(item.itemGroup)!)
      : undefined);
  if (!list) {
    // `get_selling_price_list` (item.py:322-329): `Selling Settings.selling_price_list`, then "Standard Selling".
    const named = await tx.query
      .selectFrom('sellingSettings')
      .select(['sellingPriceList'])
      .where('id', '=', 'main')
      .executeTakeFirst<Record<string, unknown>>();
    const setting = text(named?.sellingPriceList) ?? '';
    const found = setting
      ? await rowOf(tx, 'priceLists', setting, ['selling'])
      : undefined;
    if (found && flag(found.selling)) list = setting;
  }
  if (!list) {
    const standard = await tx.query
      .selectFrom('priceLists')
      .select(['id', 'selling'])
      .where('name', '=', STANDARD_SELLING)
      .executeTakeFirst<Record<string, unknown>>();
    if (standard && flag(standard.selling)) list = String(standard.id);
  }
  if (list) {
    const last = await tx.query
      .selectFrom('priceListLines')
      .select(['sort'])
      .where('documentId', '=', list)
      .orderBy('sort', 'desc')
      .executeTakeFirst<Record<string, unknown>>();
    await tx.query
      .insertInto('priceListLines')
      .values({
        id: randomUUID(),
        documentId: list,
        sort: Number(last?.sort ?? -1) + 1,
        item: id,
        uom: text(item.uom),
        price: rate,
      })
      .execute();
  }
  await tx.query
    .updateTable('items')
    .set({ standardPrice: null })
    .where('id', '=', id)
    .execute();
}

const storedUoms = (tx: DatabaseConnection, id: string) =>
  tx.query
    .selectFrom('itemUoms')
    .select(['uom', 'conversionFactor'])
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Record<string, unknown>>();

/**
 * A machine (de-bai-noi-phan-he.md B1): the short form sends the flag only. It is kept out of stock, and with Kế toán off the
 * receipt makes its cards by itself, the switch for that being hidden with the books. The full form keeps item.py's rule: it
 * locks the flag on goods, and a request that asks for both is refused.
 */
function asMachine(
  values: Record<string, unknown>,
  on: boolean,
  booksOff: boolean,
): void {
  if (on) {
    values.itemType = 'service';
    values.isStockItem = false;
    if (booksOff) values.autoCreateAssets = true;
  } else if (booksOff) values.autoCreateAssets = false;
}

export function itemRules(
  booksOff: (tx: DatabaseConnection) => Promise<boolean> = async () => false,
  shortForms: (
    tx: DatabaseConnection,
  ) => Promise<boolean> = async () => false,
): DocumentRules {
  return {
    afterCreate: ({ tx }, { id }) => addItemPrice(tx, id),
    beforeCreate: async (context, values) => {
      // item.json `is_stock_item`: a service is never kept in stock (D3); goods start kept unless the form says otherwise.
      if (values.itemType === 'service') values.isStockItem = false;
      const off = await booksOff(context.tx);
      if (flag(values.isFixedAsset) && (off || (await shortForms(context.tx))))
        asMachine(values, true, off);
      await checkFixedAsset(context.tx, undefined, values, off);
      await checkStockItem(context.tx, undefined, values);
      // K57a: a template or a variant is "by attribute" (the only kind made).
      if (values.hasVariants || values.variantOf)
        values.variantBasedOn = 'itemAttribute';
    },
    beforeUpdate: async (context, change) => {
      const merged = { ...change.before, ...change.values };
      const off = await booksOff(context.tx);
      // Only when the switch is turned: an item saved unchanged keeps what it has.
      if (
        'isFixedAsset' in change.values &&
        flag(change.values.isFixedAsset) !== flag(change.before?.isFixedAsset)
      ) {
        const on = flag(change.values.isFixedAsset);
        if (!on || off || (await shortForms(context.tx)))
          asMachine(change.values, on, off);
        if (!on && change.values.itemType === 'goods')
          change.values.isStockItem = true;
        Object.assign(merged, change.values);
      }
      await checkFixedAsset(context.tx, change.id, merged, off);
      await checkStockItem(context.tx, change.id, merged, change.before);
      if (merged.hasVariants || merged.variantOf)
        change.values.variantBasedOn = 'itemAttribute';
    },
    // K57a "Sửa mẫu → cập nhật biến thể": what the template's own fields changed to goes to its variants.
    afterUpdate: ({ tx }, { id, before, values }) =>
      updateVariants(tx, id, before, values),
    lines: async (context, { id, before, values, lines }) => {
      const merged = { ...(before ?? {}), ...values };
      // The units are checked when the table, the stock unit or the purchase unit are written.
      if (lines?.uoms || 'purchaseUom' in values || 'uom' in values)
        await checkItemUoms(
          context.tx,
          { uom: merged.uom, purchaseUom: merged.purchaseUom },
          lines?.uoms ?? (id ? await storedUoms(context.tx, id) : []),
        );
      if (lines?.itemDefaults)
        checkDefaultRows(lines.itemDefaults, 'itemDefaults');
      if (lines?.taxes) checkNetRateRange(lines.taxes);
      if (lines?.itemReorders)
        await checkReorderLevels(context.tx, lines.itemReorders);
      // K57a: the barcodes (their units are the stock unit and the conversion table) and the variant rules.
      if (lines?.barcodes?.length || 'uom' in values) {
        const conversions =
          lines?.uoms ?? (id ? await storedUoms(context.tx, id) : []);
        const barcodes =
          lines?.barcodes ??
          (id
            ? await context.tx.query
                .selectFrom('itemBarcodes')
                .select(['barcode', 'barcodeType', 'uom'])
                .where('documentId', '=', id)
                .orderBy('sort')
                .execute<Record<string, unknown>>()
            : []);
        if (barcodes.length)
          await checkItemBarcodes(
            context.tx,
            id,
            barcodes,
            unitsOf(merged.uom, conversions),
          );
      }
      await checkVariantItem(
        context.tx,
        id,
        merged,
        before,
        lines?.variantAttributes,
      );
    },
  };
}

export function itemGroupRules(): DocumentRules {
  return {
    lines: async (_context, { lines }) => {
      if (lines?.itemGroupDefaults)
        checkDefaultRows(lines.itemGroupDefaults, 'itemGroupDefaults');
      if (lines?.taxes) checkTemplatesOnce(lines.taxes);
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------- defaults lookup

/** The defaults a row of an item or an item group holds (item_default.json), by field. */
export const ITEM_DEFAULT_FIELDS = [
  'defaultPriceList',
  'defaultDiscountAccount',
  'buyingCostCenter',
  'defaultSupplier',
  'expenseAccount',
  'sellingCostCenter',
  'incomeAccount',
  // B19 (item_default.json): the holding account a deferred row of an invoice books to.
  'deferredRevenueAccount',
  'deferredExpenseAccount',
  // K1a (item_default.json): the stock account of the item.
  'defaultInventoryAccount',
] as const;
export type ItemDefaultField = (typeof ITEM_DEFAULT_FIELDS)[number];

/** Where a resolved default came from: the item's own row, its group's row, or the company's column. */
export type ItemDefaultSource = 'item' | 'itemGroup' | 'company';

export interface ResolvedItemDefault {
  readonly value: string;
  readonly source: ItemDefaultSource;
}

export type ResolvedItemDefaults = Partial<
  Record<ItemDefaultField, ResolvedItemDefault>
>;

/**
 * The company's column that stands in for a default when neither the item nor its group names one (accounting.md 2.6: item, item
 * group, company). Only the accounts and cost centres the company holds have one; the price list and the supplier have none.
 */
const COMPANY_FALLBACK: Readonly<Partial<Record<ItemDefaultField, string>>> = {
  defaultDiscountAccount: 'defaultDiscountAccount',
  buyingCostCenter: 'costCenter',
  sellingCostCenter: 'costCenter',
  expenseAccount: 'defaultExpenseAccount',
  incomeAccount: 'defaultIncomeAccount',
  deferredRevenueAccount: 'defaultDeferredRevenueAccount',
  deferredExpenseAccount: 'defaultDeferredExpenseAccount',
  defaultInventoryAccount: 'defaultInventoryAccount',
};

async function defaultsRow(
  tx: DatabaseConnection,
  table: string,
  id: string,
): Promise<Record<string, unknown> | undefined> {
  return tx.query
    .selectFrom(table)
    .select([...ITEM_DEFAULT_FIELDS])
    .where('documentId', '=', id)
    .orderBy('sort')
    .executeTakeFirst<Record<string, unknown>>();
}

/**
 * What a row of defaults shows for each field it leaves empty, and what an invoice line takes (item.js 8 to 26, the `vf_`
 * fields; item.py `get_item_defaults`, item_group.py 89 to 99 `get_item_group_defaults`): the item's own row first, then its
 * group's, then the company's. Give `item` for an item (the group is the one it names), or `itemGroup` for an item group's own
 * row, which falls back to the company alone. `inherited` (the `vf_` fields) is the same lookup that skips the row being
 * edited: what a field would take if its own were left empty.
 */
export async function resolveItemDefaults(
  tx: DatabaseConnection,
  target: { readonly item?: string; readonly itemGroup?: string },
  options: {
    readonly inherited?: boolean;
    /** The company as the caller already read it in this check; left out, its row is read here. */
    readonly company?: Readonly<Record<string, unknown>>;
  } = {},
): Promise<ResolvedItemDefaults> {
  let groupId = target.itemGroup ?? null;
  let itemRow: Record<string, unknown> | undefined;
  if (target.item) {
    const item = await rowOf(tx, 'items', target.item, ['itemGroup']);
    groupId = text(item?.itemGroup);
    if (!options.inherited)
      itemRow = await defaultsRow(tx, 'itemDefaultRows', target.item);
  }
  const groupRow =
    groupId && !(options.inherited && !target.item)
      ? await defaultsRow(tx, 'itemGroupDefaultRows', groupId)
      : undefined;
  const company = options.company ?? (await readCompanyRow(tx));
  const found: Partial<Record<ItemDefaultField, ResolvedItemDefault>> = {};
  for (const field of ITEM_DEFAULT_FIELDS) {
    const own = text(itemRow?.[field]);
    const inGroup = text(groupRow?.[field]);
    const column = COMPANY_FALLBACK[field];
    const inCompany = column ? text(company[column]) : null;
    if (own) found[field] = { value: own, source: 'item' };
    else if (inGroup) found[field] = { value: inGroup, source: 'itemGroup' };
    else if (inCompany) found[field] = { value: inCompany, source: 'company' };
  }
  return found;
}
