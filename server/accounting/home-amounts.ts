import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { money } from './reports/shared.js';

/**
 * The totals under the rows of the home page's "Cần xử lý", in the company's currency. The records are the ones the caller's
 * list holds (their ids come from the document service, with its record scope); the adding is the database's.
 */
export type HomeAmountType =
  'salesInvoice' | 'purchaseInvoice' | 'paymentEntry';

const TABLES: Readonly<Record<HomeAmountType, string>> = {
  salesInvoice: 'sales_invoices',
  purchaseInvoice: 'purchase_invoices',
  paymentEntry: 'payment_entries',
};

/** How many ids one statement names. */
const CHUNK = 500;

export async function companyAmount(
  connection: DatabaseConnection,
  type: HomeAmountType,
  ids: readonly string[],
  currency: string,
): Promise<number> {
  const knex = await connection.client<Knex>();
  // An invoice's outstanding is in its party account's currency; a payment's unallocated amount in the currency of the
  // party's side of it (what it was paid from when received, paid to when paid out).
  const amount =
    type === 'paymentEntry'
      ? knex.raw(
          `SUM(unallocated_amount * CASE WHEN payment_type = 'receive' THEN COALESCE(source_exchange_rate, 1) ELSE COALESCE(target_exchange_rate, 1) END) as total`,
        )
      : knex.raw(
          `SUM(CASE WHEN party_account_currency IS NULL OR party_account_currency = ? THEN outstanding_amount ELSE outstanding_amount * COALESCE(conversion_rate, 1) END) as total`,
          [currency],
        );
  let total = 0;
  for (let at = 0; at < ids.length; at += CHUNK) {
    const [row] = (await knex(TABLES[type])
      .select(amount)
      .whereIn('id', ids.slice(at, at + CHUNK))) as { total?: unknown }[];
    total += Number(row?.total ?? 0);
  }
  return money(total);
}

/**
 * The earliest due day (`YYYY-MM-DD`) of invoices, for "quá hạn N ngày" and "gần nhất dd/mm" under the rows of "Cần xử lý";
 * null when none of them has one. One grouped statement per chunk of ids.
 */
export async function earliestDue(
  connection: DatabaseConnection,
  type: Exclude<HomeAmountType, 'paymentEntry'>,
  ids: readonly string[],
): Promise<string | null> {
  const knex = await connection.client<Knex>();
  let earliest: string | null = null;
  for (let at = 0; at < ids.length; at += CHUNK) {
    const [row] = (await knex(TABLES[type])
      .min({ due: 'due_date' })
      .whereIn('id', ids.slice(at, at + CHUNK))) as { due?: unknown }[];
    const value = row?.due;
    const text =
      value instanceof Date
        ? `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`
        : typeof value === 'string'
          ? value.slice(0, 10)
          : null;
    if (text && (!earliest || text < earliest)) earliest = text;
  }
  return earliest;
}

/** Where a document type keeps what it is worth in the company's currency: its table and the sum over it. */
const WORTH: Readonly<Record<string, readonly [table: string, sum: string]>> = {
  quotation: ['quotations', 'base_grand_total'],
  salesOrder: ['sales_orders', 'base_grand_total'],
  deliveryNote: ['delivery_notes', 'base_grand_total'],
  salesInvoice: ['sales_invoices', 'base_grand_total'],
  supplierQuotation: ['supplier_quotations', 'base_grand_total'],
  purchaseOrder: ['purchase_orders', 'base_grand_total'],
  purchaseReceipt: ['purchase_receipts', 'base_grand_total'],
  purchaseInvoice: ['purchase_invoices', 'base_grand_total'],
  paymentEntry: ['payment_entries', 'base_paid_amount'],
  paymentRequest: ['payment_requests', 'grand_total'],
  journalEntry: ['journal_entries', 'total_debit'],
  dunning: ['dunnings', 'grand_total * COALESCE(conversion_rate, 1)'],
  bankGuarantee: ['bank_guarantees', 'amount'],
  landedCostVoucher: ['landed_cost_vouchers', 'total_charges'],
  stockEntry: ['stock_entries', 'total_amount'],
  manufactureTransfer: ['manufacture_transfers', 'total_amount'],
  manufactureConsumption: ['manufacture_consumptions', 'total_amount'],
  manufactureEntry: ['manufacture_entries', 'total_amount'],
  asset: ['assets', 'purchase_amount'],
  assetRepair: ['asset_repairs', 'total_repair_cost'],
  assetValueAdjustment: ['asset_value_adjustments', 'ABS(difference_amount)'],
  assetCapitalization: ['asset_capitalizations', 'total_value'],
};

/** Whether documents of a type are worth money (a material request or a work order is not). */
export const hasWorth = (type: string): boolean => Object.hasOwn(WORTH, type);

/**
 * What documents are worth in the company's currency, whatever their state. For "chờ bạn duyệt", the documents sent back
 * and the work given to a person, which are not about what is still owed. Undefined when it cannot be said: a payment
 * request keeps no exchange rate, so one in a foreign currency cannot be added.
 */
export async function companyTotal(
  knex: Knex,
  type: string,
  ids: readonly string[],
  currency: string,
): Promise<number | undefined> {
  const [table, worth] = WORTH[type];
  let total = 0;
  for (let at = 0; at < ids.length; at += CHUNK) {
    const chunk = ids.slice(at, at + CHUNK);
    if (type === 'paymentRequest') {
      const [foreign] = (await knex(table)
        .select('id')
        .whereIn('id', chunk)
        .whereNot('currency', currency)
        .limit(1)) as unknown[];
      if (foreign) return undefined;
    }
    const [row] = (await knex(table)
      .select(knex.raw(`SUM(${worth}) as total`))
      .whereIn('id', chunk)) as { total?: unknown }[];
    total += Number(row?.total ?? 0);
  }
  return money(total);
}
