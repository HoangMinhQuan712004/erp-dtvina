import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import {
  accountingFramework,
  type AccountingFramework,
} from '../accounting/framework.js';
import {
  floatPrecision,
  numberOf,
  precisionOf,
} from '../accounting/posting-math.js';
import { companyToday } from '../accounting/company-today.js';
import { dateText } from '../accounting/records.js';
import { INVENTORY_METHODS, type InventoryMethod } from './methods.js';
import type { Precision } from './strategy.js';

/**
 * What the stock ledger reads before it writes: the company's stock columns, the Stock Settings and the precision of quantities and
 * money (k1-loi.md 8.4). One company, one Stock Settings row, so each is a read by key.
 */

export interface StockCompany {
  readonly currency: string;
  readonly framework: AccountingFramework;
  readonly inventoryMethod: InventoryMethod;
  /** `enable_perpetual_inventory` derived from the method (k1-phuong-phap.md 4.2): no second source. */
  readonly perpetual: boolean;
  readonly valuationMethod: string;
  readonly itemWiseAccounts: boolean;
  readonly defaultInventoryAccount: string | null;
  readonly stockAdjustmentAccount: string | null;
  readonly defaultInTransitWarehouse: string | null;
  readonly defaultWarehouse: string | null;
}

export interface StockSettings {
  readonly valuationMethod: string | null;
  readonly allowNegativeStock: boolean;
  readonly frozenUpto: string | null;
  readonly frozenUptoDays: number | null;
  readonly authRole: string | null;
  readonly backdatedRole: string | null;
}

export interface StockContext {
  readonly company: StockCompany;
  readonly settings: StockSettings;
  readonly precision: Precision;
  /** Today by the company's clock: the day a method read without a day is read for. */
  readonly today: string;
  /** The changes of valuation method of the items and of the company's default, the ones set for a day to come included. */
  readonly methodChanges: readonly MethodChangeRow[];
}

/** One line of `inventoryMethodChanges` as the method gate reads it (`methodOfItem` by the posting day). */
export interface MethodChangeRow {
  readonly scope: 'item' | 'companyValuation';
  readonly itemCode: string | null;
  readonly effectiveDate: string;
  readonly fromMethod: string | null;
  readonly toMethod: string;
  /** The column the change writes already has the new value. */
  readonly applied: boolean;
}

const flag = (value: unknown): boolean =>
  value === true ||
  value === 1 ||
  value === '1' ||
  value === 't' ||
  value === 'true';

const textOf = (value: unknown): string | null => {
  const clean = typeof value === 'string' ? value.trim() : '';
  return clean || null;
};

export async function readStockContext(
  tx: DatabaseConnection,
): Promise<StockContext> {
  const knex = await tx.client<Knex>();
  const company = (await knex('companies').where('id', 'main').first()) as
    Record<string, unknown> | undefined;
  const settings = (await knex('stock_settings')
    .where('id', 'main')
    .first()) as Record<string, unknown> | undefined;
  const method = INVENTORY_METHODS.find(
    (name) => name === company?.inventory_accounting_method,
  );
  const inventoryMethod: InventoryMethod = method ?? 'perpetual';
  const currency = textOf(company?.default_currency) ?? 'VND';
  const changeRows: Record<string, unknown>[] = await knex(
    'inventory_method_changes',
  )
    .whereIn('scope', ['item', 'companyValuation'])
    .orderBy('effective_date')
    .orderBy('created_at')
    .select(
      'scope',
      'item_code',
      'effective_date',
      'from_method',
      'to_method',
      'applied_at',
    );
  return {
    today: companyToday(new Date()),
    methodChanges: changeRows.map((row) => ({
      scope: row.scope === 'companyValuation' ? 'companyValuation' : 'item',
      itemCode: textOf(row.item_code),
      effectiveDate: dateText(row.effective_date) ?? '',
      fromMethod: textOf(row.from_method),
      toMethod: String(row.to_method),
      applied: row.applied_at !== null && row.applied_at !== undefined,
    })),
    company: {
      currency,
      framework: accountingFramework(textOf(company?.chart_of_accounts)),
      inventoryMethod,
      perpetual: inventoryMethod === 'perpetual',
      valuationMethod: textOf(company?.valuation_method) ?? 'FIFO',
      itemWiseAccounts: flag(company?.enable_item_wise_inventory_account),
      defaultInventoryAccount: textOf(company?.default_inventory_account),
      stockAdjustmentAccount: textOf(company?.stock_adjustment_account),
      defaultInTransitWarehouse: textOf(company?.default_in_transit_warehouse),
      defaultWarehouse: textOf(company?.default_warehouse),
    },
    settings: {
      valuationMethod: textOf(settings?.valuation_method),
      allowNegativeStock: flag(settings?.allow_negative_stock),
      frozenUpto: dateText(settings?.stock_frozen_upto),
      frozenUptoDays:
        settings?.stock_frozen_upto_days === null ||
        settings?.stock_frozen_upto_days === undefined
          ? null
          : numberOf(settings.stock_frozen_upto_days),
      authRole: textOf(settings?.stock_auth_role),
      backdatedRole: textOf(
        settings?.role_allowed_to_create_edit_back_dated_transactions,
      ),
    },
    precision: { qty: floatPrecision(), money: precisionOf(currency) },
  };
}

/**
 * The default method is one choice kept in two columns: Thiết lập kho edits `stock_settings`, the ledger reads `companies` first
 * (`get_valuation_method`). Whoever writes it writes both, or the screen would show a method nothing is valued by.
 */
export async function writeDefaultMethod(
  tx: DatabaseConnection,
  method: string | null,
  now: Date = new Date(),
): Promise<void> {
  const knex = await tx.client<Knex>();
  await knex('companies')
    .where('id', 'main')
    .update({ valuation_method: method ?? 'FIFO', updated_at: now });
  await knex('stock_settings')
    .where('id', 'main')
    .update({ valuation_method: method, updated_at: now });
}

/** The method an item is valued by: its own, else the company's, else the one of Stock Settings (`get_valuation_method`, utils.py 524). */
export function methodOfItem(
  item: { readonly id?: string; readonly valuationMethod: string | null },
  context: StockContext,
  day: string = context.today,
): string {
  const own = readByDay(
    context.methodChanges.filter(
      (change) =>
        change.scope === 'item' &&
        item.id !== undefined &&
        change.itemCode === item.id,
    ),
    item.valuationMethod,
    day,
  );
  if (own) return own;
  return (
    readByDay(
      context.methodChanges.filter(
        (change) => change.scope === 'companyValuation',
      ),
      context.company.valuationMethod,
      day,
    ) ||
    context.settings.valuationMethod ||
    'FIFO'
  );
}

/**
 * The method a column held on a day, from the changes of that column (oldest first): a change not written yet whose day has come
 * counts as made; one already written whose day has not come yet is undone, down to the method it changed from (4.9, Q12: the gate
 * reads the method by the posting day, so a back-dated row is valued by the method of its own day).
 */
function readByDay(
  changes: readonly MethodChangeRow[],
  column: string | null,
  day: string,
): string | null {
  const due = changes
    .filter((change) => !change.applied && change.effectiveDate <= day)
    .at(-1);
  if (due) return due.toMethod;
  const later = changes.find(
    (change) => change.applied && change.effectiveDate > day,
  );
  if (later) return later.fromMethod ?? column;
  return column;
}
