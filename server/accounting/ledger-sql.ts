import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { numberOf } from './posting-math.js';
import { text } from './records.js';
import { clearResultCache } from './reports/result-cache.js';
import type { DimensionValues } from './posting-types.js';

/**
 * The statements of the ledger. They go through the transaction's knex with the physical names, as numbering and the process
 * do (`.agents/rules/numbering.md`): a query-builder statement on a collection first reads its metadata inside the
 * transaction. A migration that renames `gl_entries` or `payment_ledger_entries` or one of their columns must change the names
 * here. Every function is a fixed number of statements, whatever the number of lines it is given.
 */
export const GL_TABLE = 'gl_entries';
export const PLE_TABLE = 'payment_ledger_entries';
export const ADVANCE_TABLE = 'advance_payment_ledger_entries';

const snake = (name: string): string =>
  name.replace(/[A-Z]/gu, (letter) => `_${letter.toLowerCase()}`);

/** A row of `gl_entries` as the database holds it (snake case). */
export type GlRow = Record<string, unknown>;
/** A row of `payment_ledger_entries`. */
export type PleRow = Record<string, unknown>;

/** IN lists and inserts stay below every dialect's bind limit (SQLite 32 766, PostgreSQL 65 535). */
const BINDS = 30_000;
const IN_BATCH = 500;

const insertAll = async (
  knex: Knex,
  table: string,
  rows: readonly Record<string, unknown>[],
): Promise<void> => {
  if (!rows.length) return;
  const columns = Object.keys(rows[0]).length;
  const chunk = Math.max(1, Math.floor(BINDS / columns));
  for (let at = 0; at < rows.length; at += chunk)
    await knex(table).insert(rows.slice(at, at + chunk));
};

export const insertGl = async (
  tx: DatabaseConnection,
  rows: readonly GlRow[],
): Promise<void> => {
  // The ageing and ledger results held in memory are older than this write (reports/result-cache.ts).
  clearResultCache();
  await insertAll(await tx.client<Knex>(), GL_TABLE, rows);
};

export const insertPle = async (
  tx: DatabaseConnection,
  rows: readonly PleRow[],
): Promise<void> => {
  clearResultCache();
  await insertAll(await tx.client<Knex>(), PLE_TABLE, rows);
  await moveOpenItems(tx, rows, 1);
};

/**
 * `payable_open_items` (migration 202612180520): what is left on each voucher a supplier is owed on or paid ahead with, so the
 * payables screens read the open ones and not the whole ledger. Every write of the payment ledger moves it: `insertPle` adds,
 * and whoever delinks or deletes live rows calls {@link releaseOpenItems} with them. It only says which vouchers to add up; the
 * figures shown are still summed from the ledger.
 */
export const OPEN_ITEMS_TABLE = 'payable_open_items';
/** The customers' twin of {@link OPEN_ITEMS_TABLE} (migration 202612280300): what is left on each voucher a customer owes on. */
export const RECEIVABLE_OPEN_ITEMS_TABLE = 'receivable_open_items';

/** Call before or after live rows of the payment ledger are delinked or deleted, with those rows. */
export const releaseOpenItems = async (
  tx: DatabaseConnection,
  rows: readonly PleRow[],
): Promise<void> => moveOpenItems(tx, rows, -1);

async function moveOpenItems(
  tx: DatabaseConnection,
  rows: readonly PleRow[],
  sign: 1 | -1,
): Promise<void> {
  // One map for each table: the suppliers' and the customers' vouchers (a party id is never both).
  const tables = new Map<string, Map<string, Record<string, unknown>>>([
    [OPEN_ITEMS_TABLE, new Map()],
    [RECEIVABLE_OPEN_ITEMS_TABLE, new Map()],
  ]);
  for (const row of rows) {
    const sums =
      row.party_type === 'supplier' && row.account_type === 'payable'
        ? tables.get(OPEN_ITEMS_TABLE)
        : row.party_type === 'customer' && row.account_type === 'receivable'
          ? tables.get(RECEIVABLE_OPEN_ITEMS_TABLE)
          : undefined;
    if (!sums) continue;
    // Rows written already delinked (the reversal of a cancel) never counted; rows read to be released are live.
    if (sign === 1 && row.delinked && row.delinked !== '0') continue;
    const key = {
      party: String(row.party),
      account_currency: text(row.account_currency) ?? '',
      against_voucher_type: String(row.against_voucher_type),
      against_voucher_no: String(row.against_voucher_no),
    };
    const id = Object.values(key).join('|');
    const sum = sums.get(id) ?? { ...key, doc: 0, base: 0, is_open: true };
    sum.doc =
      numberOf(sum.doc) + sign * numberOf(row.amount_in_account_currency);
    sum.base = numberOf(sum.base) + sign * numberOf(row.amount);
    sums.set(id, sum);
  }
  const knex = await tx.client<Knex>();
  for (const [table, sums] of tables) {
    if (!sums.size) continue;
    // In key order, so two postings that share vouchers take their rows in the same order.
    const moved = [...sums]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, sum]) => ({
        ...sum,
        is_open: stillOpen(numberOf(sum.doc), numberOf(sum.base)),
      }));
    const total = (column: 'doc' | 'base') =>
      knex.raw('?? + excluded.??', [`${table}.${column}`, column]);
    for (let at = 0; at < moved.length; at += IN_BATCH)
      await knex(table)
        .insert(moved.slice(at, at + IN_BATCH))
        .onConflict([
          'party',
          'account_currency',
          'against_voucher_type',
          'against_voucher_no',
        ])
        .merge({
          doc: total('doc'),
          base: total('base'),
          is_open: knex.raw('(ABS(??) > 0.004 OR ABS(??) > 0.004)', [
            total('doc'),
            total('base'),
          ]),
        });
  }
}

const stillOpen = (doc: number, base: number): boolean =>
  Math.abs(doc) > 0.004 || Math.abs(base) > 0.004;

/** A row of `advance_payment_ledger_entries` (accounting.md 2.3). */
export type AdvanceRow = Record<string, unknown>;

export const insertAdvance = async (
  tx: DatabaseConnection,
  rows: readonly AdvanceRow[],
): Promise<void> => insertAll(await tx.client<Knex>(), ADVANCE_TABLE, rows);

export const newId = (): string => randomUUID();

/** The columns of a `gl_entries` row, in the order the table lists them. */
export function glRow(values: {
  readonly line: {
    readonly account: string;
    readonly debit: number;
    readonly credit: number;
    readonly accountCurrency: string;
    readonly debitInAccountCurrency: number;
    readonly creditInAccountCurrency: number;
    readonly transactionCurrency: string;
    readonly transactionExchangeRate: number;
    readonly debitInTransactionCurrency: number;
    readonly creditInTransactionCurrency: number;
    readonly partyType: string | null;
    readonly party: string | null;
    readonly costCenter: string | null;
    readonly project: string | null;
    readonly dimensions: DimensionValues;
    readonly against: string | null;
    readonly againstVoucherType: string | null;
    readonly againstVoucher: string | null;
    readonly voucherDetailNo: string | null;
    readonly remarks: string | null;
    readonly isOpening: boolean;
    readonly isAdvance: boolean;
    readonly dueDate: string | null;
    readonly financeBook: string | null;
    readonly postingDate?: string | null;
    readonly bankAccount?: string | null;
    readonly only?: 'gl' | 'subledger' | null;
  };
  readonly postingDate: string;
  readonly fiscalYear: string | null;
  readonly voucherType: string;
  readonly voucherNo: string;
  readonly voucherNumber: string | null;
  readonly voucherSubtype: string | null;
  readonly isCancelled: boolean;
  readonly sort: number;
  readonly createdAt: Date;
}): GlRow {
  const { line } = values;
  const row: GlRow = {
    id: newId(),
    posting_date: line.postingDate ?? values.postingDate,
    transaction_date: null,
    account: line.account,
    party_type: line.partyType,
    party: line.party,
    cost_center: line.costCenter,
    debit: line.debit,
    credit: line.credit,
    account_currency: line.accountCurrency,
    bank_account: line.bankAccount ?? null,
    debit_in_account_currency: line.debitInAccountCurrency,
    credit_in_account_currency: line.creditInAccountCurrency,
    against: line.against,
    against_voucher_type: line.againstVoucherType,
    against_voucher: line.againstVoucher,
    voucher_type: values.voucherType,
    voucher_no: values.voucherNo,
    voucher_number: values.voucherNumber,
    voucher_detail_no: line.voucherDetailNo,
    project: line.project,
    remarks: line.remarks,
    is_opening: line.isOpening,
    is_advance: line.isAdvance,
    fiscal_year: values.fiscalYear,
    finance_book: line.financeBook,
    due_date: line.dueDate,
    is_cancelled: values.isCancelled,
    outside_subledger: line.only === 'gl' && Boolean(line.party),
    transaction_currency: line.transactionCurrency,
    transaction_exchange_rate: line.transactionExchangeRate,
    debit_in_transaction_currency: line.debitInTransactionCurrency,
    credit_in_transaction_currency: line.creditInTransactionCurrency,
    voucher_subtype: values.voucherSubtype,
    debit_in_reporting_currency: null,
    credit_in_reporting_currency: null,
    reporting_currency_exchange_rate: null,
    sort: values.sort,
    created_at: values.createdAt,
  };
  // The column of a dimension is its `fieldname`; the key is lower case ASCII, so the physical column is the same.
  for (const [column, value] of Object.entries(line.dimensions))
    row[column] = value ?? null;
  return row;
}

/** The live (not cancelled) entries of a voucher, in the order they were written, locked on PostgreSQL. */
export async function liveGlOf(
  tx: DatabaseConnection,
  voucherType: string,
  voucherNo: string,
  lock = false,
): Promise<GlRow[]> {
  const knex = await tx.client<Knex>();
  const query = knex(GL_TABLE)
    .select('*')
    .where({ voucher_type: voucherType, voucher_no: voucherNo })
    .where('is_cancelled', false)
    .orderBy('sort')
    .orderBy('id');
  if (lock && tx.dialect !== 'sqlite') void query.forUpdate();
  return (await query) as GlRow[];
}

/** The payment ledger rows of a voucher that are still linked. */
export async function livePleOf(
  tx: DatabaseConnection,
  voucherType: string,
  voucherNo: string,
): Promise<PleRow[]> {
  const knex = await tx.client<Knex>();
  return (await knex(PLE_TABLE)
    .select('*')
    .where({ voucher_type: voucherType, voucher_no: voucherNo })
    .where('delinked', false)
    .orderBy('id')) as PleRow[];
}

/** `set_as_cancel` (general_ledger.py:768): every live entry of the voucher is marked cancelled, in one statement. */
export async function markGlCancelled(
  tx: DatabaseConnection,
  voucherType: string,
  voucherNo: string,
): Promise<void> {
  clearResultCache();
  const knex = await tx.client<Knex>();
  await knex(GL_TABLE)
    .where({ voucher_type: voucherType, voucher_no: voucherNo })
    .where('is_cancelled', false)
    .update({ is_cancelled: true });
}

/** `delink_original_entry` (utils.py:2315): the voucher's rows leave the outstanding sums. */
export async function delinkPleOf(
  tx: DatabaseConnection,
  voucherType: string,
  voucherNo: string,
): Promise<void> {
  clearResultCache();
  await releaseOpenItems(tx, await livePleOf(tx, voucherType, voucherNo));
  const knex = await tx.client<Knex>();
  await knex(PLE_TABLE)
    .where({ voucher_type: voucherType, voucher_no: voucherNo })
    .where('delinked', false)
    .update({ delinked: true });
}

/**
 * `update_accounting_ledgers_after_reference_removal` (utils.py:967), the general ledger half: the lines of one voucher that named
 * another voucher (`against_voucher`) name nothing. The payment ledger half is the voucher's rows made again.
 */
export async function clearAgainst(
  tx: DatabaseConnection,
  voucherNo: string,
  againstType: string,
  againstNo: string,
): Promise<void> {
  const knex = await tx.client<Knex>();
  await knex(GL_TABLE)
    .where({
      voucher_no: voucherNo,
      against_voucher_type: againstType,
      against_voucher: againstNo,
    })
    .update({ against_voucher_type: null, against_voucher: null });
}

/** Debit minus credit of the live entries of each account, one grouped statement. */
export async function balancesOf(
  tx: DatabaseConnection,
  accounts: readonly string[],
): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  const unique = [...new Set(accounts)];
  if (!unique.length) return result;
  const knex = await tx.client<Knex>();
  for (let at = 0; at < unique.length; at += IN_BATCH) {
    const rows: Record<string, unknown>[] = await knex(GL_TABLE)
      .select('account')
      .sum({ debit: 'debit', credit: 'credit' })
      .whereIn('account', unique.slice(at, at + IN_BATCH))
      .where('is_cancelled', false)
      .groupBy('account');
    for (const row of rows)
      result.set(
        String(row.account),
        numberOf(row.debit) - numberOf(row.credit),
      );
  }
  return result;
}

/** One voucher whose outstanding amount is read back. */
export interface OutstandingKey {
  readonly type: string;
  readonly id: string;
}

/**
 * `QueryPaymentLedger.get_voucher_outstandings` (utils.py:2362): the sum of `amount_in_account_currency` of the rows that
 * point at each voucher and are still linked, grouped by voucher and account. One grouped statement per voucher type.
 */
export async function outstandingSums(
  tx: DatabaseConnection,
  vouchers: readonly OutstandingKey[],
): Promise<Map<string, Map<string, number>>> {
  const result = new Map<string, Map<string, number>>();
  const byType = new Map<string, string[]>();
  for (const voucher of vouchers)
    byType.set(voucher.type, [...(byType.get(voucher.type) ?? []), voucher.id]);
  const knex = await tx.client<Knex>();
  for (const [type, ids] of [...byType].sort(([a], [b]) => a.localeCompare(b)))
    for (let at = 0; at < ids.length; at += IN_BATCH) {
      const rows: Record<string, unknown>[] = await knex(PLE_TABLE)
        .select('against_voucher_no', 'account')
        .sum({ amount: 'amount_in_account_currency' })
        .where('against_voucher_type', type)
        .whereIn('against_voucher_no', ids.slice(at, at + IN_BATCH))
        .where('delinked', false)
        .groupBy('against_voucher_no', 'account');
      for (const row of rows) {
        const key = `${type}:${String(row.against_voucher_no)}`;
        const accounts = result.get(key) ?? new Map<string, number>();
        accounts.set(String(row.account), numberOf(row.amount));
        result.set(key, accounts);
      }
    }
  return result;
}

/**
 * Writes the outstanding amounts: one `UPDATE … CASE` per voucher type, whatever the number of vouchers. `table` and `column`
 * are the physical names of the type's collection and of its outstanding column.
 */
export async function writeOutstanding(
  tx: DatabaseConnection,
  table: string,
  column: string,
  amounts: ReadonlyMap<string, number>,
): Promise<void> {
  if (!amounts.size) return;
  const knex = await tx.client<Knex>();
  const entries = [...amounts].sort(([a], [b]) => a.localeCompare(b));
  for (let at = 0; at < entries.length; at += IN_BATCH) {
    const part = entries.slice(at, at + IN_BATCH);
    // PostgreSQL types a bound parameter in a CASE result as text, which it will not assign to a numeric column.
    const value = tx.dialect === 'postgres' ? 'CAST(? AS NUMERIC)' : '?';
    const cases = part.map(() => `WHEN ? THEN ${value}`).join(' ');
    const bindings = part.flatMap(([id, amount]) => [id, amount]);
    await knex(table)
      .whereIn(
        'id',
        part.map(([id]) => id),
      )
      .update({
        [snake(column)]: knex.raw(`CASE id ${cases} END`, bindings),
      });
  }
}

/** Whether the ledger has an entry that matches the filter. */
export async function anyGl(
  tx: DatabaseConnection,
  filter: (query: Knex.QueryBuilder) => Knex.QueryBuilder,
): Promise<boolean> {
  const knex = await tx.client<Knex>();
  const row: unknown = await filter(knex(GL_TABLE).select('id')).first();
  return Boolean(row);
}

export const physicalColumn = snake;

/** The advance ledger rows of a voucher that are still linked. */
export async function liveAdvanceOf(
  tx: DatabaseConnection,
  voucherType: string,
  voucherNo: string,
): Promise<AdvanceRow[]> {
  const knex = await tx.client<Knex>();
  return (await knex(ADVANCE_TABLE)
    .select('*')
    .where({ voucher_type: voucherType, voucher_no: voucherNo })
    .where('delinked', false)
    .orderBy('id')) as AdvanceRow[];
}

/** The advance ledger rows of a voucher leave the sums (`_delete_adv_pl_entries` and the delink of a cancellation). */
export async function delinkAdvanceOf(
  tx: DatabaseConnection,
  voucherType: string,
  voucherNo: string,
): Promise<void> {
  const knex = await tx.client<Knex>();
  await knex(ADVANCE_TABLE)
    .where({ voucher_type: voucherType, voucher_no: voucherNo })
    .where('delinked', false)
    .update({ delinked: true });
}

/**
 * `calculate_total_advance_from_ledger` (services/advances.py): what was paid in advance against an order, the absolute sum of
 * the rows that are still linked. Read by the orders when they exist.
 */
export async function advancePaidOf(
  tx: DatabaseConnection,
  orderType: string,
  orderNo: string,
): Promise<number> {
  const knex = await tx.client<Knex>();
  const row: Record<string, unknown> | undefined = await knex(ADVANCE_TABLE)
    .sum({ amount: 'amount' })
    .where({ against_voucher_type: orderType, against_voucher_no: orderNo })
    .where('delinked', false)
    .first();
  return Math.abs(numberOf(row?.amount));
}
