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
import { assertPeriodValuationOpen } from './period-gate.js';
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
  return {
    today: companyToday(new Date()),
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
  await assertPeriodValuationOpen(tx, { method }, 'valuationMethod');
  const knex = await tx.client<Knex>();
  await knex('companies')
    .where('id', 'main')
    .update({ valuation_method: method ?? 'FIFO', updated_at: now });
  await knex('stock_settings')
    .where('id', 'main')
    .update({ valuation_method: method, updated_at: now });
}

/**
 * The method an item is valued by: the company's (else the one of Stock Settings), the same for every item (owner order 20/12/2026: the
 * method is chosen once at setup and no item has an exception). The only item with a method of its own is an older one that already has
 * stock ledger rows: it keeps that method so the prices already written are not recomputed (migration `202612260200_items_follow_company_method`
 * cleared every other item's), hence the item's own value is still read first. The day does not matter (owner decision 18/12/2026).
 */
export function methodOfItem(
  item: { readonly id?: string; readonly valuationMethod: string | null },
  context: StockContext,
  _day: string = context.today,
): string {
  return (
    item.valuationMethod ||
    context.company.valuationMethod ||
    context.settings.valuationMethod ||
    'FIFO'
  );
}
