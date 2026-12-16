/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- raw knex rows, narrowed by dateText */
import type { Knex } from 'knex';

import { dateText } from '../accounting/records.js';

/**
 * The last day stock vouchers are shut to: the latest of a completed closing voucher (`stockClosingEntries`) and a price period that is
 * queued, running or closed (`stockValuationPeriods`), or `null` when none is. What the tables of rates read before they change a price
 * that rows of those days may already carry.
 */
export async function lockedUpTo(knex: Knex): Promise<string | null> {
  const closing = (await knex('stock_closing_entries')
    .where({ status: 'Completed' })
    .orderBy('to_date', 'desc')
    .first('to_date'));
  const period = (await knex('stock_valuation_periods')
    .whereIn('status', ['Queued', 'Running', 'Closed'])
    .orderBy('end_date', 'desc')
    .first('end_date'));
  // K1c: a closing of the period of a company that counts at the end of it, once posted, shuts the days up to its end.
  const counted = (await knex('stock_period_closings')
    .where({ status: 'approved' })
    .orderBy('end_date', 'desc')
    .first('end_date'));
  const days = [dateText(closing?.to_date), dateText(period?.end_date), dateText(counted?.end_date)].filter(
    (day): day is string => Boolean(day),
  );
  return days.length ? days.sort().at(-1) ?? null : null;
}
