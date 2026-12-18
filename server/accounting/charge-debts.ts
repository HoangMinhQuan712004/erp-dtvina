import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { docKey } from '../documents/registry.js';
import {
  CHARGE_DEBT_TYPES,
  isChargeDebtType,
  type ChargeDebtType,
} from './payment-types.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
import { dateText, text } from './records.js';

/**
 * Buying costs typed by hand and still owed (dot-4 mục 2 and 8): a debt to the supplier that no invoice carries. The
 * payment ledger keeps it against the receipt (`buyingCharge`) or the buying cost voucher (`landedCostVoucher`), one
 * figure for each supplier, so a voucher that owes two suppliers is two debts. Read by the payment entry, the
 * reconciliation and the payables.
 */

type Row = Record<string, unknown>;

/** The voucher a debt stands on: its table, its collection, and the document type whose registry row locks it. */
export const CHARGE_DEBT_VOUCHERS = {
  buyingCharge: {
    table: 'purchase_receipts',
    collection: 'purchaseReceipts',
    lockType: 'purchaseReceipt',
  },
  landedCostVoucher: {
    table: 'landed_cost_vouchers',
    collection: 'landedCostVouchers',
    lockType: 'landedCostVoucher',
  },
} as const;

/**
 * The key to lock for a voucher a payment names. A charge debt has no registry row of its own: two payments of it, and
 * the cancel of its voucher, wait on the voucher's.
 */
export const debtKey = (type: string, id: string): string =>
  docKey(
    isChargeDebtType(type) ? CHARGE_DEBT_VOUCHERS[type].lockType : type,
    id,
  );

export interface ChargeDebt {
  readonly type: ChargeDebtType;
  readonly id: string;
  readonly number: string | null;
  readonly supplier: string;
  readonly account: string;
  readonly currency: string | null;
  readonly postingDate: string | null;
  /** No terms stand on a charge: due the day it was booked. */
  readonly dueDate: string | null;
  /** What was booked as owed, and what is left of it. */
  readonly total: number;
  readonly outstanding: number;
}

export interface ChargeDebtQuery {
  readonly supplier: string;
  /** Only these vouchers. */
  readonly vouchers?: readonly {
    readonly type: ChargeDebtType;
    readonly id: string;
  }[];
  readonly account?: string;
  /** Settled ones too; without it only what is still owed. */
  readonly all?: boolean;
}

export async function chargeDebts(
  tx: DatabaseConnection,
  query: ChargeDebtQuery,
): Promise<ChargeDebt[]> {
  if (!query.supplier || (query.vouchers && !query.vouchers.length)) return [];
  const knex = await tx.client<Knex>();
  const self = 'voucher_no = against_voucher_no';
  const sums = knex('payment_ledger_entries')
    .where({ party_type: 'supplier', party: query.supplier, delinked: false })
    .whereIn('against_voucher_type', [...CHARGE_DEBT_TYPES])
    .groupBy(
      'against_voucher_type',
      'against_voucher_no',
      'account',
      'account_currency',
    )
    .select(
      'against_voucher_type as type',
      'against_voucher_no as id',
      'account',
      'account_currency as currency',
      knex.raw('SUM(amount_in_account_currency) as outstanding'),
      knex.raw(
        `SUM(CASE WHEN ${self} THEN amount_in_account_currency ELSE 0 END) as total`,
      ),
      knex.raw(`MIN(CASE WHEN ${self} THEN posting_date END) as posted`),
      knex.raw(`MAX(CASE WHEN ${self} THEN due_date END) as due`),
    );
  if (query.account) void sums.where('account', query.account);
  if (query.vouchers)
    void sums.whereIn(
      'against_voucher_no',
      query.vouchers.map((one) => one.id),
    );
  const rows = ((await sums) as Row[]).filter(
    (row) =>
      (query.all || Math.abs(numberOf(row.outstanding)) > 0.004) &&
      (!query.vouchers ||
        query.vouchers.some(
          (one) => one.type === row.type && one.id === row.id,
        )),
  );
  const numbers = await chargeDebtNumbers(
    tx,
    rows.map((row) => ({ type: String(row.type), id: String(row.id) })),
  );
  return rows
    .map((row): ChargeDebt => {
      const type = String(row.type) as ChargeDebtType;
      const id = String(row.id);
      const currency = text(row.currency);
      const places = precisionOf(currency ?? 'VND');
      const posted = dateText(row.posted);
      return {
        type,
        id,
        number: numbers.get(`${type}:${id}`) ?? null,
        supplier: query.supplier,
        account: String(row.account),
        currency,
        postingDate: posted,
        dueDate: dateText(row.due) ?? posted,
        total: roundTo(numberOf(row.total), places),
        outstanding: roundTo(numberOf(row.outstanding), places),
      };
    })
    .sort(
      (a, b) =>
        String(a.postingDate).localeCompare(String(b.postingDate)) ||
        String(a.number).localeCompare(String(b.number)),
    );
}

/** The number of each voucher a charge debt names, by `type:id`; other types are left out. */
export async function chargeDebtNumbers(
  tx: DatabaseConnection,
  vouchers: readonly { readonly type: string; readonly id: string }[],
): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  const knex = await tx.client<Knex>();
  for (const type of CHARGE_DEBT_TYPES) {
    const ids = [
      ...new Set(
        vouchers.filter((one) => one.type === type).map((one) => one.id),
      ),
    ];
    for (let at = 0; at < ids.length; at += 500)
      for (const row of (await knex(CHARGE_DEBT_VOUCHERS[type].table)
        .select('id', 'number')
        .whereIn('id', ids.slice(at, at + 500))) as Row[])
        out.set(`${type}:${String(row.id)}`, text(row.number));
  }
  return out;
}

/** Whether a voucher of this type may hold a charge debt, and a paid slip with a number of its own. */
export const holdsCharges = (type: string): boolean =>
  type === 'purchaseReceipt' || isChargeDebtType(type);

/**
 * The number of each receipt and cost voucher among these ids. The reports name these two from their own table: a paid
 * slip posts under the same voucher with a number of its own, so the ledger alone cannot say which number is the
 * voucher's.
 */
export async function chargeVoucherNumbers(
  knex: Knex,
  ids: readonly string[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const type of CHARGE_DEBT_TYPES)
    for (let at = 0; at < ids.length; at += 500)
      for (const row of (await knex(CHARGE_DEBT_VOUCHERS[type].table)
        .select('id', 'number')
        .whereIn('id', ids.slice(at, at + 500))
        .whereNotNull('number')) as Row[])
        out.set(String(row.id), String(row.number));
  return out;
}
