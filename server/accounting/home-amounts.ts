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

/**
 * What documents are worth in the company's currency, whatever their state: an invoice's grand total and a payment's paid
 * amount, each in the base (company) currency the document keeps. For "chờ bạn duyệt", the documents sent back and the work
 * given to a person, which are not about what is still owed.
 */
export async function companyTotal(
  knex: Knex,
  type: HomeAmountType,
  ids: readonly string[],
): Promise<number> {
  const column =
    type === 'paymentEntry' ? 'base_paid_amount' : 'base_grand_total';
  let total = 0;
  for (let at = 0; at < ids.length; at += CHUNK) {
    const [row] = (await knex(TABLES[type])
      .sum({ total: column })
      .whereIn('id', ids.slice(at, at + CHUNK))) as { total?: unknown }[];
    total += Number(row?.total ?? 0);
  }
  return money(total);
}
