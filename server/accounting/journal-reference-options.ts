import type { DatabaseConnection } from '@nocobase/db';

import { readCompany } from './company.js';
import { INVOICE_SPECS } from './invoice-types.js';
import {
  JOURNAL_COLLECTION,
  JOURNAL_LINES_COLLECTION,
  type JournalReferenceType,
} from './journal-types.js';
import { PAYMENT_COLLECTION } from './payment-types.js';
import { numberOf } from './posting-math.js';
import { dateText, text } from './records.js';

/**
 * What a journal entry line reads when it names the voucher it refers to (`journal_entry.js`: `reference_name_query` for the
 * choices and `erpnext.journal_entry.get_outstanding` for what choosing one fills in). Both only read.
 *
 * The choices follow the filters of `reference_name_query`:
 * - an invoice: approved, `outstanding_amount != 0`, the cost centre of the line or none, the receivable or payable account of the
 *   line (`debit_to` / `credit_to`) and, when the line names a party, that party;
 * - a journal entry (`get_against_jv`): approved, with a line on the same account that names no reference and the same party
 *   (a line with no party matches only lines with no party);
 * - a payment entry: approved, and the party when the line names one;
 * - an order: none, orders are not made in erp2 yet (the line would be refused by the rules at save).
 */

export interface ReferenceChoice {
  readonly id: string;
  readonly code: string;
  /** The voucher's number, drawn in the number column of the picker's list. */
  readonly number: string;
  readonly name: string;
  readonly active: true;
  /** The day the voucher was posted, `YYYY-MM-DD`. */
  readonly postingDate: string | null;
  /** What the voucher still owes, for an invoice. */
  readonly outstanding: number | null;
}

export interface ReferenceQuery {
  readonly type: JournalReferenceType;
  readonly account?: string;
  readonly party?: string;
  readonly costCenter?: string;
  readonly search?: string;
  readonly ids?: readonly string[];
  readonly limit: number;
}

const PAGE = 20;
const escapeLike = (value: string): string =>
  value.replace(/[\\%_]/gu, (char) => `\\${char}`);

export async function referenceChoices(
  tx: DatabaseConnection,
  input: ReferenceQuery,
): Promise<ReferenceChoice[]> {
  const limit = Math.min(Math.max(input.limit || PAGE, 1), 100);
  const search = input.search?.trim() ?? '';
  const spec = INVOICE_SPECS.find((item) => item.type === input.type);
  if (spec) {
    let query = tx.query
      .selectFrom(spec.collection)
      .select([
        'id',
        'number',
        'postingDate',
        'outstandingAmount',
        'partyAccountCurrency',
        spec.party,
      ])
      .where('status', '=', 'approved');
    if (input.ids?.length) query = query.where('id', 'in', [...input.ids]);
    else {
      query = query.where('outstandingAmount', '!=', 0);
      if (input.costCenter)
        query = query.where((eb) =>
          eb.or([
            eb('costCenter', 'is', null),
            eb('costCenter', '=', input.costCenter!),
          ]),
        );
      if (input.account)
        query = query.where(spec.accountField, '=', input.account);
      if (input.party) query = query.where(spec.party, '=', input.party);
      if (search)
        query = query.where('number', 'like', `%${escapeLike(search)}%`);
    }
    const rows = await query
      .orderBy('postingDate', 'desc')
      .orderBy('id', 'desc')
      .limit(limit)
      .execute<Record<string, unknown>>();
    const names = await partyNames(
      tx,
      spec.partyTable,
      rows.map((row) => text(row[spec.party])),
    );
    const company = await readCompany(tx);
    // A debt in another currency says so in the list: the line that picks it takes that currency.
    const named = (row: Record<string, unknown>): string => {
      const name = names.get(text(row[spec.party]) ?? '') ?? '';
      const currency = text(row.partyAccountCurrency);
      return currency && currency !== company.defaultCurrency
        ? `${name} (${currency})`
        : name;
    };
    return rows.map((row) => ({
      id: String(row.id),
      code: text(row.number) ?? String(row.id),
      number: text(row.number) ?? String(row.id),
      name: named(row),
      active: true,
      postingDate: dateText(row.postingDate),
      outstanding: numberOf(row.outstandingAmount),
    }));
  }
  if (input.type === 'journalEntry') {
    let query = tx.query
      .selectFrom(`${JOURNAL_COLLECTION} as je`)
      .select(['je.id', 'je.number', 'je.postingDate', 'je.remark'])
      .where('je.status', '=', 'approved');
    if (input.ids?.length) query = query.where('je.id', 'in', [...input.ids]);
    else {
      query = query.where((eb) =>
        eb.exists(
          eb
            .selectFrom(`${JOURNAL_LINES_COLLECTION} as line`)
            .select('line.id')
            .whereRef('line.documentId', '=', 'je.id')
            .where('line.account', '=', input.account ?? '')
            .where((inner) =>
              inner.or([
                inner('line.referenceType', 'is', null),
                inner('line.referenceType', '=', ''),
              ]),
            )
            .where((inner) =>
              input.party
                ? inner('line.party', '=', input.party)
                : inner.or([
                    inner('line.party', 'is', null),
                    inner('line.party', '=', ''),
                  ]),
            ),
        ),
      );
      if (search)
        query = query.where('je.number', 'like', `%${escapeLike(search)}%`);
    }
    const rows = await query
      .orderBy('je.postingDate', 'desc')
      .orderBy('je.id', 'desc')
      .limit(limit)
      .execute<Record<string, unknown>>();
    return rows.map((row) => ({
      id: String(row.id),
      code: text(row.number) ?? String(row.id),
      number: text(row.number) ?? String(row.id),
      name: text(row.remark) ?? '',
      active: true,
      postingDate: dateText(row.postingDate),
      outstanding: null,
    }));
  }
  if (input.type === 'paymentEntry') {
    let query = tx.query
      .selectFrom(PAYMENT_COLLECTION)
      .select(['id', 'number', 'postingDate', 'partyName'])
      .where('status', '=', 'approved');
    if (input.ids?.length) query = query.where('id', 'in', [...input.ids]);
    else {
      if (input.party) query = query.where('party', '=', input.party);
      if (search)
        query = query.where('number', 'like', `%${escapeLike(search)}%`);
    }
    const rows = await query
      .orderBy('postingDate', 'desc')
      .orderBy('id', 'desc')
      .limit(limit)
      .execute<Record<string, unknown>>();
    return rows.map((row) => ({
      id: String(row.id),
      code: text(row.number) ?? String(row.id),
      number: text(row.number) ?? String(row.id),
      name: text(row.partyName) ?? '',
      active: true,
      postingDate: dateText(row.postingDate),
      outstanding: null,
    }));
  }
  if (input.type === 'asset') {
    // B20-2: the cards a depreciation entry may name (approved ones; ERPNext lets the line name any `Asset`).
    let query = tx.query
      .selectFrom('assets')
      .select(['id', 'number', 'assetName', 'purchaseDate'])
      .where('status', '=', 'approved');
    if (input.ids?.length) query = query.where('id', 'in', [...input.ids]);
    else if (search)
      query = query.where((eb) =>
        eb.or([
          eb('number', 'like', `%${escapeLike(search)}%`),
          eb('assetName', 'like', `%${escapeLike(search)}%`),
        ]),
      );
    const rows = await query
      .orderBy('number', 'desc')
      .limit(limit)
      .execute<Record<string, unknown>>();
    return rows.map((row) => ({
      id: String(row.id),
      code: text(row.number) ?? String(row.id),
      number: text(row.number) ?? String(row.id),
      name: text(row.assetName) ?? '',
      active: true,
      postingDate: dateText(row.purchaseDate),
      outstanding: null,
    }));
  }
  return [];
}

async function partyNames(
  tx: DatabaseConnection,
  table: 'customers' | 'suppliers',
  ids: readonly (string | null)[],
): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((id): id is string => !!id))];
  const names = new Map<string, string>();
  if (!wanted.length) return names;
  const rows = await tx.query
    .selectFrom(table)
    .select(['id', 'name'])
    .where('id', 'in', wanted)
    .execute<Record<string, unknown>>();
  for (const row of rows) names.set(String(row.id), String(row.name));
  return names;
}

/** What choosing a voucher fills into the line (`get_outstanding`): the side and amount, and for an invoice the party. */
export interface ReferenceOutstanding {
  readonly side: 'debit' | 'credit';
  readonly amount: number;
  readonly partyType?: 'customer' | 'supplier';
  readonly party?: string | null;
  readonly dueDate?: string | null;
}

/**
 * `_get_invoice_outstanding` and `_get_journal_entry_outstanding`. A sales invoice that owes puts the amount on the Có side (the
 * customer pays), a purchase invoice on the Nợ side; an invoice that owes a negative amount (a credit note's rest) swaps the
 * side. A journal entry gives the unreferenced debit minus credit of the line's account (and party) and takes the opposite side.
 * Other types fill nothing.
 */
export async function referenceOutstanding(
  tx: DatabaseConnection,
  input: {
    readonly type: JournalReferenceType;
    readonly id: string;
    readonly account?: string;
    readonly party?: string;
  },
): Promise<ReferenceOutstanding | null> {
  const spec = INVOICE_SPECS.find((item) => item.type === input.type);
  if (spec) {
    const row = await tx.query
      .selectFrom(spec.collection)
      .select(['outstandingAmount', 'dueDate', spec.party])
      .where('id', '=', input.id)
      .executeTakeFirst<Record<string, unknown>>();
    if (!row) return null;
    const outstanding = numberOf(row.outstandingAmount);
    const sales = spec.kind === 'sales';
    const positive = outstanding > 0;
    return {
      side: (sales ? positive : !positive) ? 'credit' : 'debit',
      amount: Math.abs(outstanding),
      partyType: sales ? 'customer' : 'supplier',
      party: text(row[spec.party]),
      dueDate: dateText(row.dueDate),
    };
  }
  if (input.type === 'journalEntry') {
    let query = tx.query
      .selectFrom(JOURNAL_LINES_COLLECTION)
      .select(['debitInAccountCurrency', 'creditInAccountCurrency'])
      .where('documentId', '=', input.id)
      .where('account', '=', input.account ?? '')
      .where((eb) =>
        eb.or([eb('referenceType', 'is', null), eb('referenceType', '=', '')]),
      );
    if (input.party) query = query.where('party', '=', input.party);
    const rows = await query.execute<Record<string, unknown>>();
    const balance = rows.reduce(
      (sum, row) =>
        sum +
        numberOf(row.debitInAccountCurrency) -
        numberOf(row.creditInAccountCurrency),
      0,
    );
    return {
      side: balance > 0 ? 'credit' : 'debit',
      amount: Math.abs(Math.round(balance * 1e6) / 1e6),
    };
  }
  return null;
}
