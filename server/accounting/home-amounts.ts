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
