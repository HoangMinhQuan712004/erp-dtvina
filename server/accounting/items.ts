import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentRules } from '../documents/rules.js';
import { AccountingError } from './errors.js';
import { readCompanyRow, rowOf, text } from './records.js';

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
): Promise<void> {
  if (values.isFixedAsset === true || values.isFixedAsset === 1) {
    if (values.itemType === 'goods')
      throw new AccountingError(
        'ACCOUNTING_ITEM_ASSET_STOCK',
        'Fixed Asset Item must be a non-stock item.',
        'itemType',
      );
    if (!text(values.assetCategory))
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

export function itemRules(): DocumentRules {
  return {
    beforeCreate: (context, values) =>
      checkFixedAsset(context.tx, undefined, values),
    beforeUpdate: (context, change) =>
      checkFixedAsset(context.tx, change.id, {
        ...change.before,
        ...change.values,
      }),
    lines: async (_context, { lines }) => {
      if (lines?.itemDefaults)
        checkDefaultRows(lines.itemDefaults, 'itemDefaults');
      if (lines?.taxes) checkNetRateRange(lines.taxes);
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
  options: { readonly inherited?: boolean } = {},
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
  const company = await readCompanyRow(tx);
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
