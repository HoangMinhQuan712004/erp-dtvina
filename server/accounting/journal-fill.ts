import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { readCompany } from './company.js';
import { INVOICE_SPECS } from './invoice-types.js';
import { PLE_TABLE } from './ledger-sql.js';
import { precisionOf, roundTo } from './posting-math.js';

/**
 * What "Lấy hoá đơn còn nợ" of a write-off entry reads (`journal_entry.py` `get_outstanding_invoices`): the invoices it settles.
 * It only reads; the person still checks the lines and saves them like any other.
 */

export type WriteOffBasis = 'receivable' | 'payable';

export interface OutstandingForWriteOff {
  readonly id: string;
  readonly number: string | null;
  readonly postingDate: string | null;
  readonly party: string;
  readonly partyName: string | null;
  /** The receivable or payable account of the invoice (`debit_to` / `credit_to`). */
  readonly account: string;
  /** What is owed, in the currency of the debt. */
  readonly outstanding: number;
  readonly currency: string;
  /** What that is worth in the company's currency in the books (all that remains), and the rate it gives. */
  readonly bookValue: number;
  readonly exchangeRate: number;
}

/** The most invoices one fetch returns; the caller is told when there were more. */
export const WRITE_OFF_LIMIT = 500;

/**
 * The approved invoices still owing something, of the kind the basis names (receivable: sales invoices, payable: purchase
 * invoices), each at most `writeOffAmount` when that is above 0 (`get_values`), the oldest first. A debt in another currency
 * is offered too, with its booked value: `writeOffAmount` is an amount of the company's currency and is compared with that.
 */
export async function outstandingForWriteOff(
  tx: DatabaseConnection,
  basis: WriteOffBasis,
  writeOffAmount: number,
): Promise<{ items: OutstandingForWriteOff[]; truncated: boolean }> {
  const spec = INVOICE_SPECS.find((item) => item.accountType === basis);
  if (!spec) return { items: [], truncated: false };
  const company = await readCompany(tx);
  let query = tx.query
    .selectFrom(spec.collection)
    .select([
      'id',
      'number',
      'postingDate',
      spec.party,
      spec.accountField,
      'outstandingAmount',
      'partyAccountCurrency',
    ])
    .where('status', '=', 'approved')
    .where('outstandingAmount', '>', 0);
  if (writeOffAmount > 0)
    query = query.where((eb) =>
      eb.or([
        eb('outstandingAmount', '<=', writeOffAmount),
        // Another currency is compared by its booked value, below.
        eb('partyAccountCurrency', '!=', company.defaultCurrency),
      ]),
    );
  const rows = await query
    .orderBy('postingDate')
    .orderBy('id')
    .limit(WRITE_OFF_LIMIT + 1)
    .execute<Record<string, unknown>>();
  const page = rows.slice(0, WRITE_OFF_LIMIT);
  const booked = await bookedDong(
    tx,
    spec.type,
    page
      .filter(
        (row) =>
          text(row.partyAccountCurrency) &&
          row.partyAccountCurrency !== company.defaultCurrency,
      )
      .map((row) => String(row.id)),
  );
  const ids = [...new Set(page.map((row) => String(row[spec.party])))];
  const names = new Map<string, string>();
  if (ids.length) {
    const parties = await tx.query
      .selectFrom(spec.partyTable)
      .select(['id', 'name'])
      .where('id', 'in', ids)
      .execute<Record<string, unknown>>();
    for (const party of parties)
      names.set(String(party.id), String(party.name));
  }
  return {
    truncated: rows.length > WRITE_OFF_LIMIT,
    items: page.flatMap((row) => {
      const id = String(row.id);
      const outstanding = Number(row.outstandingAmount);
      const currency =
        text(row.partyAccountCurrency) ?? company.defaultCurrency;
      const bookValue =
        currency === company.defaultCurrency
          ? outstanding
          : roundTo(booked.get(id) ?? 0, precisionOf(company.defaultCurrency));
      if (writeOffAmount > 0 && bookValue > writeOffAmount) return [];
      return [
        {
          id,
          number: text(row.number),
          postingDate: text(row.postingDate),
          party: String(row[spec.party]),
          partyName: names.get(String(row[spec.party])) ?? null,
          account: String(row[spec.accountField]),
          outstanding,
          currency,
          bookValue,
          exchangeRate:
            currency === company.defaultCurrency
              ? 1
              : roundTo(bookValue / outstanding, 9),
        },
      ];
    }),
  };
}

const text = (value: unknown): string | null =>
  typeof value === 'string' && value ? value : null;

/** What the books still hold, in the company's currency, against each invoice (the payment ledger). */
async function bookedDong(
  tx: DatabaseConnection,
  type: string,
  ids: readonly string[],
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!ids.length) return out;
  const knex = await tx.client<Knex>();
  const rows: { id: unknown; base: unknown }[] = await knex(PLE_TABLE)
    .select('against_voucher_no as id')
    .sum({ base: 'amount' })
    .where({ against_voucher_type: type, delinked: false })
    .whereIn('against_voucher_no', [...ids])
    .groupBy('against_voucher_no');
  for (const row of rows) out.set(String(row.id), Number(row.base));
  return out;
}
