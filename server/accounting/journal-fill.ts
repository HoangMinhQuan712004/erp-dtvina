import type { DatabaseConnection } from '@nocobase/db';

import { INVOICE_SPECS } from './invoice-types.js';

/**
 * What the journal entry's two "fill the table" buttons read (docs/design/accounting-ui.md 7.1; `journal_entry.js` and
 * `journal_entry.py`): the balance sheet accounts of an opening entry, and the invoices a write-off entry settles
 * (`get_outstanding_invoices`). Both only read; the person still checks the lines and saves them like any other.
 */

/** Balance sheet = assets, liabilities, equity (`report_type` "Balance Sheet"). */
const BALANCE_SHEET_ROOTS = ['asset', 'liability', 'equity'];

export interface BalanceSheetAccount {
  readonly id: string;
  readonly name: string;
  readonly accountNumber: string | null;
  readonly accountType: string | null;
  readonly rootType: string | null;
}

/** Every leaf account of the balance sheet that is in use, by account number: the lines of an opening entry. */
export async function balanceSheetAccounts(
  tx: DatabaseConnection,
): Promise<BalanceSheetAccount[]> {
  const rows = await tx.query
    .selectFrom('accounts')
    .select(['id', 'name', 'accountNumber', 'accountType', 'rootType'])
    .where('isGroup', '=', false)
    .where('active', '=', true)
    .where('rootType', 'in', BALANCE_SHEET_ROOTS)
    .orderBy('accountNumber')
    .orderBy('name')
    .execute<Record<string, unknown>>();
  const text = (value: unknown) =>
    typeof value === 'string' && value ? value : null;
  return rows.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    accountNumber: text(row.accountNumber),
    accountType: text(row.accountType),
    rootType: text(row.rootType),
  }));
}

export type WriteOffBasis = 'receivable' | 'payable';

export interface OutstandingForWriteOff {
  readonly id: string;
  readonly number: string | null;
  readonly postingDate: string | null;
  readonly party: string;
  readonly partyName: string | null;
  /** The receivable or payable account of the invoice (`debit_to` / `credit_to`). */
  readonly account: string;
  readonly outstanding: number;
}

/** The most invoices one fetch returns; the caller is told when there were more. */
export const WRITE_OFF_LIMIT = 500;

/**
 * The approved invoices still owing something, of the kind the basis names (receivable: sales invoices, payable: purchase
 * invoices), each at most `writeOffAmount` when that is above 0 (`get_values`), the oldest first.
 */
export async function outstandingForWriteOff(
  tx: DatabaseConnection,
  basis: WriteOffBasis,
  writeOffAmount: number,
): Promise<{ items: OutstandingForWriteOff[]; truncated: boolean }> {
  const spec = INVOICE_SPECS.find((item) => item.accountType === basis);
  if (!spec) return { items: [], truncated: false };
  let query = tx.query
    .selectFrom(spec.collection)
    .select([
      'id',
      'number',
      'postingDate',
      spec.party,
      spec.accountField,
      'outstandingAmount',
    ])
    .where('status', '=', 'approved')
    .where('outstandingAmount', '>', 0);
  if (writeOffAmount > 0)
    query = query.where('outstandingAmount', '<=', writeOffAmount);
  const rows = await query
    .orderBy('postingDate')
    .orderBy('id')
    .limit(WRITE_OFF_LIMIT + 1)
    .execute<Record<string, unknown>>();
  const page = rows.slice(0, WRITE_OFF_LIMIT);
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
  const text = (value: unknown) =>
    typeof value === 'string' && value ? value : null;
  return {
    truncated: rows.length > WRITE_OFF_LIMIT,
    items: page.map((row) => ({
      id: String(row.id),
      number: text(row.number),
      postingDate: text(row.postingDate),
      party: String(row[spec.party]),
      partyName: names.get(String(row[spec.party])) ?? null,
      account: String(row[spec.accountField]),
      outstanding: Number(row.outstandingAmount),
    })),
  };
}
