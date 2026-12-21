/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-base-to-string --
   The stock core reads the ledger with raw knex (FOR UPDATE, ON CONFLICT, keyset paging, which the typed query builder cannot say); knex rows are
   untyped, so each value is narrowed where it is read (`numberOf`, `dateText`, `String`). */
import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { dateText } from '../accounting/records.js';
import {
  GL_TABLE,
  glRow,
  insertGl,
  liveGlOf,
  markGlCancelled,
  newId,
  type GlRow,
} from '../accounting/ledger-sql.js';
import { numberOf, roundTo } from '../accounting/posting-math.js';
import type { PostingLine } from '../accounting/posting-types.js';
import type { PostingRequest, PostingService } from '../accounting/posting.js';
import { stockKindOf, type StockKind } from './methods.js';
import { readStockContext, type StockContext } from './context.js';
import { stockError } from './errors.js';
import {
  isValueRow,
  sleRowOf,
  LEDGER_TABLE,
  type SleRow,
  type StockLedgerService,
  type StockVoucher,
} from './ledger.js';

/**
 * The accounting of stock (docs/design/kho-fields/k1-loi.md 5 and 6; ERPNext `BaseStockGLComposer.compose`,
 * base_stock_gl_composer.py 27). The number of every entry is `stockValueDifference` of the ledger row, never worked out again:
 * a row that adds value is Nợ the stock account of its warehouse and Có the other side; a row that takes value away is the reverse.
 *
 * Only a company that keeps stock by `perpetual` (kê khai thường xuyên) has entries; a `periodic` company counts at the end of
 * the period (K1c) and its ledger rows carry no entry.
 *
 * What the other side is depends on the voucher: the expense account of an issue, the adjustment account of a count. A voucher type
 * says so with a composer; without one the other side is `stockAdjustmentAccount` of the company.
 */

export interface StockGlComposer {
  /**
   * The voucher writes its entries itself (a purchase invoice that received the goods): a repost never rewrites them, it
   * only adds what the ledger holds differently.
   */
  ownEntries?:
    | boolean
    | ((
        tx: DatabaseConnection,
        voucher: { readonly type: string; readonly id: string },
      ) => Promise<boolean>);
  /** The account that faces the stock account on this row, or `null` for the company's `stockAdjustmentAccount`. */
  counterAccount?(
    tx: DatabaseConnection,
    voucher: { readonly type: string; readonly id: string },
    row: SleRow,
  ): Promise<string | null>;
  /** The cost centre of the counter line (the company's main one when absent). */
  costCenter?(
    tx: DatabaseConnection,
    voucher: { readonly type: string; readonly id: string },
    row: SleRow,
  ): Promise<string | null>;
  /**
   * The counter side split over several accounts (a receipt with additional costs: the basic part faces the row's account, every cost its
   * own). The parts add up to `amount`; `null` leaves the whole to `counterAccount`.
   */
  counterParts?(
    tx: DatabaseConnection,
    voucher: { readonly type: string; readonly id: string },
    row: SleRow,
    amount: number,
  ): Promise<
    | readonly { account: string; amount: number; costCenter: string | null }[]
    | null
  >;
  /**
   * A row whose stock value did not move still has entries (goods returned at no value, which the supplier still takes off
   * the debt): `counterParts` is asked with an amount of 0.
   */
  /**
   * An `ownEntries` voucher that takes goods out: what its entry credited the stock of this line with (below zero), so
   * that a repost moves only what the ledger now holds differently. `null` leaves the line alone.
   */
  entered?(
    tx: DatabaseConnection,
    voucher: { readonly type: string; readonly id: string },
    row: SleRow,
  ): Promise<number | null>;
  keepsZero?(
    tx: DatabaseConnection,
    voucher: { readonly type: string; readonly id: string },
    row: SleRow,
  ): Promise<boolean>;
  /**
   * K57d: more lines the row's value brings, in pairs of its own (a repair that is added to the cost of the card takes the value to 241 first,
   * then moves it from 241 to the card's account). They carry the row's `voucherDetailNo`, so a repost that changes the value rewrites them
   * with the rest. `amount` is the row's value, positive.
   */
  extraLines?(
    tx: DatabaseConnection,
    voucher: { readonly type: string; readonly id: string },
    row: SleRow,
    amount: number,
  ): Promise<readonly StockGlLine[]>;
}

const composers = new Map<string, StockGlComposer>();

/** Registers how a voucher type chooses the other side of its stock entries. Returns the way back. */
export function useStockGlComposer(
  type: string,
  composer: StockGlComposer,
): () => void {
  composers.set(type, composer);
  return () => {
    if (composers.get(type) === composer) composers.delete(type);
  };
}

/**
 * The stock account of an item in a warehouse (k1-loi.md 6): when the company keeps accounts by item, the item's default row then its
 * group's; then the account of the warehouse, of its nearest ancestor that has one, the company's `defaultInventoryAccount`, and last
 * the one account of type Stock the company has, if it has only one. None of them: a refusal.
 */
export class InventoryAccounts {
  private readonly cache = new Map<string, string>();
  private single: string | null | undefined;

  constructor(
    private readonly knex: Knex,
    private readonly context: StockContext,
  ) {}

  async of(itemCode: string, warehouse: string): Promise<string> {
    const key = `${itemCode}\u0000${warehouse}`;
    const known = this.cache.get(key);
    if (known) return known;
    const found = await this.find(itemCode, warehouse);
    if (!found)
      throw stockError(
        'ACCOUNTING_STOCK_ACCOUNT_MISSING',
        `No stock account for ${itemCode} in ${warehouse}: set one on the warehouse or the company.`,
        'warehouse',
        { itemCode, warehouse },
      );
    this.cache.set(key, found);
    return found;
  }

  private async find(
    itemCode: string,
    warehouse: string,
  ): Promise<string | null> {
    if (this.context.company.itemWiseAccounts) {
      const own = await this.knex('item_default_rows')
        .where('document_id', itemCode)
        .whereNotNull('default_inventory_account')
        .orderBy('sort')
        .first('default_inventory_account');
      if (own) return own.default_inventory_account;
      const item = await this.knex('items')
        .where('id', itemCode)
        .first('item_group');
      if (item?.item_group) {
        const group = await this.knex('item_group_default_rows')
          .where('document_id', item.item_group)
          .whereNotNull('default_inventory_account')
          .orderBy('sort')
          .first('default_inventory_account');
        if (group) return group.default_inventory_account;
      }
    }
    const house = await this.knex('warehouses')
      .where('id', warehouse)
      .first('account', 'lft', 'rgt');
    if (house?.account) return house.account;
    if (house) {
      const ancestor = await this.knex('warehouses')
        .where('lft', '<', numberOf(house.lft))
        .andWhere('rgt', '>', numberOf(house.rgt))
        .whereNotNull('account')
        .orderBy('lft', 'desc')
        .first('account');
      if (ancestor) return ancestor.account;
    }
    if (this.context.company.defaultInventoryAccount)
      return this.context.company.defaultInventoryAccount;
    if (this.single === undefined) {
      const rows = await this.knex('accounts')
        .where({ account_type: 'stock', is_group: false, active: true })
        .limit(2)
        .select('id');
      this.single = rows.length === 1 ? String(rows[0].id) : null;
    }
    return this.single ?? null;
  }
}

/** The kind of stock an item is in the books (152, 153, 155, 156), from the number of its stock account: what the gate of methods reads. */
export async function stockKindOfItem(
  tx: DatabaseConnection,
  itemCode: string,
  warehouse: string | null,
  context?: StockContext,
): Promise<StockKind> {
  const knex = await tx.client<Knex>();
  const ctx = context ?? (await readStockContext(tx));
  const resolver = new InventoryAccounts(knex, ctx);
  let account: string;
  try {
    account = await resolver.of(itemCode, warehouse ?? '');
  } catch {
    return 'goods';
  }
  const row = await knex('accounts')
    .where('id', account)
    .first('account_number');
  return stockKindOf(row?.account_number);
}

/** The live rows of a voucher, in the order they were written. */
export async function liveRowsOf(
  knex: Knex,
  voucherType: string,
  voucherId: string,
): Promise<SleRow[]> {
  const rows = (await knex(LEDGER_TABLE)
    .where({
      voucher_type: voucherType,
      voucher_no: voucherId,
      is_cancelled: false,
    })
    .orderBy('posting_datetime')
    .orderBy('seq')) as Record<string, unknown>[];
  return rows.map(sleRowOf);
}

/**
 * The lines of a voucher's stock entries, from its live ledger rows. The voucher type's `accounting.build` returns these (with
 * `toPostingLines`), and the repost compares them with what is in the general ledger. Empty for a `periodic` company.
 */
export async function buildStockGl(
  tx: DatabaseConnection,
  voucher: { readonly type: string; readonly id: string },
  context?: StockContext,
): Promise<StockGlLine[]> {
  const knex = await tx.client<Knex>();
  const ctx = context ?? (await readStockContext(tx));
  const periodic = !ctx.company.perpetual;
  // K1c (k1-phuong-phap.md 4.6, rows 11 and 14): a company that counts at the end of the period writes no entry for an issue, a transfer or a count; only the
  // receipt of a purchase is entered in the period (TT133 Điều 22 khoản 12b: "mọi biến động ... không theo dõi, phản ánh trên các tài khoản kế toán
  // hàng tồn kho"; the purchase goes to account 611, Điều 60 khoản 1.d). The issue is entered once, by the closing of the period.
  if (periodic && !(await isPurchaseReceipt(knex, voucher))) return [];
  const rows = await liveRowsOf(knex, voucher.type, voucher.id);
  const composer = composers.get(voucher.type);
  const accounts = new InventoryAccounts(knex, ctx);
  const purchases =
    periodic && ctx.company.framework === 'tt133'
      ? await purchasesAccounts(knex)
      : null;
  const company = await knex('companies')
    .where('id', 'main')
    .first('cost_center');
  const lines: StockGlLine[] = [];
  for (const row of rows) {
    // A row of value alone is entered by the voucher that changes the value (its own `build`, from `spreadValueChange`).
    if (isValueRow(row)) continue;
    const diff = roundTo(row.stockValueDifference, ctx.precision.money);
    if (!diff && !(await composer?.keepsZero?.(tx, voucher, row))) continue;
    if (periodic && diff < 0) continue;
    const realStock = await accounts.of(row.itemCode, row.warehouse);
    // TT133 Điều 60: the cost of what is bought goes to 611 "Mua hàng" (finished goods, which the circular enters at 632, Điều 62).
    const stock = purchases
      ? purchases.of(await accountNumberOf(knex, realStock), realStock)
      : realStock;
    const counter =
      (await composer?.counterAccount?.(tx, voucher, row)) ??
      ctx.company.stockAdjustmentAccount;
    if (!counter)
      throw stockError(
        'ACCOUNTING_STOCK_ACCOUNT_MISSING',
        'The company has no stock adjustment account, and the voucher names no other side for its stock entries.',
        'stockAdjustmentAccount',
      );
    if (counter === stock) continue;
    const costCenter =
      (await composer?.costCenter?.(tx, voucher, row)) ??
      company?.cost_center ??
      null;
    const amount = Math.abs(diff);
    const increases = diff > 0;
    if (amount)
      lines.push({
        account: stock,
        debit: increases ? amount : 0,
        credit: increases ? 0 : amount,
        against: counter,
        voucherDetailNo: row.voucherDetailNo,
        // 611 and 632 are accounts of profit and loss: they take the cost center a balance sheet account does not.
        costCenter: purchases ? costCenter : null,
      });
    const parts = (await composer?.counterParts?.(
      tx,
      voucher,
      row,
      amount,
    )) ?? [{ account: counter, amount, costCenter }];
    for (const part of parts) {
      // A part below zero goes on the other side.
      const value = increases ? -part.amount : part.amount;
      if (!value) continue;
      lines.push({
        account: part.account,
        debit: Math.max(value, 0),
        credit: Math.max(-value, 0),
        against: stock,
        voucherDetailNo: row.voucherDetailNo,
        costCenter: part.costCenter ?? costCenter,
      });
    }
    if (amount && !increases)
      lines.push(...((await composer?.extraLines?.(tx, voucher, row, amount)) ?? []));
  }
  return lines;
}

const STOCK_ENTRY_TYPE_KEY = 'stockEntry';

/** Whether a voucher is the receipt of a stock entry (the only entry a company that counts at the end of the period writes in the period). */
async function isPurchaseReceipt(
  knex: Knex,
  voucher: { readonly type: string; readonly id: string },
): Promise<boolean> {
  // A goods receipt of Mua hàng is a purchase by its type.
  if (voucher.type === 'purchaseReceipt') return true;
  if (voucher.type !== STOCK_ENTRY_TYPE_KEY) return false;
  const header = await knex('stock_entries')
    .where({ id: voucher.id })
    .first('purpose');
  return header?.purpose === 'materialReceipt';
}

export async function accountNumberOf(knex: Knex, id: string): Promise<string> {
  const row = await knex('accounts').where({ id }).first('account_number');
  return row?.account_number ?? '';
}

/** The accounts TT133 enters a purchase at: 611 for what the circular keeps in 152, 153, 156 (and the rest), 632 for finished goods (155). */
export async function purchasesAccounts(
  knex: Knex,
): Promise<{ of: (number: string, stock: string) => string }> {
  const find = async (number: string): Promise<string | null> => {
    const row = await knex('accounts')
      .where({ account_number: number, is_group: false })
      .first('id');
    return row?.id ?? null;
  };
  const buying = await find('611');
  const cost = await find('632');
  return {
    of: (number, _stock) => {
      const target = stockKindOf(number) === 'finished' ? cost : buying;
      if (!target)
        throw stockError(
          'ACCOUNTING_STOCK_ACCOUNT_MISSING',
          'The chart has no account 611 (Mua hàng) for the purchases of a company that counts at the end of the period.',
          'stockAdjustmentAccount',
        );
      return target;
    },
  };
}

/**
 * The two sides of the entry a ledger row would make: the stock account of its item and warehouse and the account facing it (the voucher
 * type's composer, else the company's adjustment account, `null` when there is none). What the preview of the close of a period groups
 * its entries by.
 */
export async function stockGlAccounts(
  tx: DatabaseConnection,
  voucher: { readonly type: string; readonly id: string },
  row: SleRow,
  context: StockContext,
  accounts: InventoryAccounts,
): Promise<{ readonly stock: string; readonly counter: string | null }> {
  const stock = await accounts.of(row.itemCode, row.warehouse);
  const counter =
    (await composers.get(voucher.type)?.counterAccount?.(tx, voucher, row)) ??
    context.company.stockAdjustmentAccount;
  return { stock, counter };
}

export interface StockGlLine {
  readonly account: string;
  readonly debit: number;
  readonly credit: number;
  readonly against: string;
  readonly voucherDetailNo: string | null;
  readonly costCenter: string | null;
}

/** The lines as the posting path takes them (a type's `accounting.build`). */
export const toPostingLines = (lines: readonly StockGlLine[]): PostingLine[] =>
  lines.map((line) => ({
    account: line.account,
    debit: line.debit,
    credit: line.credit,
    voucherDetailNo: line.voucherDetailNo,
    costCenter: line.costCenter,
  }));

const sum = (
  rows: readonly { debit: unknown; credit: unknown }[],
  places: number,
): [number, number] => [
  roundTo(
    rows.reduce((total, row) => total + numberOf(row.debit), 0),
    places,
  ),
  roundTo(
    rows.reduce((total, row) => total + numberOf(row.credit), 0),
    places,
  ),
];

/** `[account, voucherDetailNo]` → net debit minus credit, to the precision of the money. */
function netOf(
  rows: readonly {
    account: string;
    voucherDetailNo: string | null;
    debit: unknown;
    credit: unknown;
  }[],
  places: number,
): Map<string, number> {
  const net = new Map<string, number>();
  for (const row of rows) {
    const key = `${row.account}\u0000${row.voucherDetailNo ?? ''}`;
    net.set(
      key,
      (net.get(key) ?? 0) + numberOf(row.debit) - numberOf(row.credit),
    );
  }
  for (const [key, value] of net) net.set(key, roundTo(value, places));
  return net;
}

/**
 * `compare_existing_and_expected_gle` and the rewrite that follows (accounts/utils.py 1878): when the entries of the general ledger
 * differ from what the stock rows now say, they are replaced, and only then. Writes a reversal and the new lines, in the way
 * `PostingService.reverse` and `post` write them (an immutable ledger keeps the old lines and adds the reversal on today's date).
 * Returns whether anything was written. A voucher with no live entries (never posted, or a `periodic` company) is left alone.
 */
export async function rewriteStockGl(
  tx: DatabaseConnection,
  voucher: { readonly type: string; readonly id: string },
  options: { readonly immutable?: boolean; readonly today?: string } = {},
): Promise<boolean> {
  const context = await readStockContext(tx);
  const live = await liveGlOf(tx, voucher.type, voucher.id, true);
  if (!live.length) return false;
  const rows = await liveRowsOf(
    await tx.client<Knex>(),
    voucher.type,
    voucher.id,
  );
  // A voucher that changed the value of stock has entries of its own (a payable, a tax): only what the ledger cannot hold is added.
  const owns = composers.get(voucher.type)?.ownEntries;
  const own =
    typeof owns === 'function' ? await owns(tx, voucher) : owns === true;
  if (own || rows.some(isValueRow))
    return settleValueGap(tx, context, rows, live, options, own, voucher);
  const expected = await buildStockGl(tx, voucher, context);
  const places = context.precision.money;
  const have = netOf(
    live.map((row) => ({
      account: String(row.account),
      voucherDetailNo: (row.voucher_detail_no as string | null) ?? null,
      debit: row.debit,
      credit: row.credit,
    })),
    places,
  );
  const want = netOf(expected, places);
  const same =
    have.size === want.size &&
    [...want].every(
      ([key, value]) => Math.abs((have.get(key) ?? NaN) - value) < 1e-9,
    );
  if (same) return false;
  const first = live[0];
  const immutable = options.immutable === true;
  const day =
    immutable && options.today
      ? options.today
      : (dateText(first.posting_date) ?? '');
  const createdAt = new Date();
  if (!immutable) await markGlCancelled(tx, voucher.type, voucher.id);
  const reversal = live.map((row, index) => ({
    ...reversedGl(row),
    id: newId(),
    remarks: `On repost of ${String(first.voucher_number ?? voucher.id)}`,
    is_cancelled: !immutable,
    posting_date: day,
    sort: index,
    created_at: createdAt,
  }));
  // A line keeps what the line it replaces said besides its amounts: the party of a payable line (a goods receipt's
  // 331), what it pays, and the currency of the debt with its rate.
  const before = new Map(
    live.map((row) => [
      `${String(row.account)}\u0000${String(row.voucher_detail_no ?? '')}`,
      row,
    ]),
  );
  const fresh = expected.map((line, index) => {
    const old = before.get(
      `${line.account}\u0000${line.voucherDetailNo ?? ''}`,
    );
    const rate = Number(old?.transaction_exchange_rate) || 1;
    return {
      ...(old ?? first),
      id: newId(),
      account: line.account,
      debit: line.debit,
      credit: line.credit,
      debit_in_account_currency: line.debit,
      credit_in_account_currency: line.credit,
      debit_in_transaction_currency:
        rate === 1 ? line.debit : roundTo(line.debit / rate, places),
      credit_in_transaction_currency:
        rate === 1 ? line.credit : roundTo(line.credit / rate, places),
      against: line.against,
      voucher_detail_no: line.voucherDetailNo,
      cost_center: line.costCenter,
      party_type: old?.party_type ?? null,
      party: old?.party ?? null,
      posting_date: day,
      is_cancelled: false,
      remarks: null,
      sort: reversal.length + index,
      created_at: createdAt,
    };
  });
  await insertGl(tx, [...reversal, ...fresh]);
  return true;
}

const GAP = 'gap:';

/**
 * A value row asked to add an amount; after a voucher dated before it, the stock may no longer hold all of it (`stockValueDifference`
 * is less). The books were entered with the amount asked, so the part the ledger does not hold moves to account 632 (and back when a
 * later run of the ledger holds it again). Entries are only added, each under `gap:<row>`, until their net is what the ledger says;
 * cancelling the voucher reverses them with the rest.
 */
async function settleValueGap(
  tx: DatabaseConnection,
  context: StockContext,
  rows: readonly SleRow[],
  live: readonly GlRow[],
  options: { readonly immutable?: boolean; readonly today?: string },
  /** The entries of the goods received are the voucher's own too: entered at quantity times rate. */
  received = false,
  voucher?: { readonly type: string; readonly id: string },
): Promise<boolean> {
  if (!context.company.perpetual) return false;
  const places = context.precision.money;
  const knex = await tx.client<Knex>();
  const accounts = new InventoryAccounts(knex, context);
  const cost = await knex('accounts')
    .where({ account_number: '632', is_group: false })
    .first('id');
  const expense: string | null =
    cost?.id ?? context.company.stockAdjustmentAccount;
  const company = await knex('companies')
    .where('id', 'main')
    .first('cost_center');
  const want: StockGlLine[] = [];
  for (const row of rows) {
    const value = isValueRow(row);
    if (!value && !received) continue;
    let entered = value
      ? (row.valueAdjustment as number)
      : roundTo(row.actualQty * row.incomingRate, places);
    if (!value && row.actualQty < 0 && voucher) {
      const known = await composers
        .get(voucher.type)
        ?.entered?.(tx, voucher, row);
      if (known === null || known === undefined) continue;
      entered = known;
    }
    const gap = roundTo(entered - row.stockValueDifference, places);
    if (!gap) continue;
    const stock = await accounts.of(row.itemCode, row.warehouse);
    if (!expense)
      throw stockError(
        'ACCOUNTING_STOCK_ACCOUNT_MISSING',
        'The company has no account for the cost of goods sold.',
        'stockAdjustmentAccount',
      );
    const detail = `${GAP}${row.id}`;
    const costCenter: string | null = company?.cost_center ?? null;
    want.push(
      {
        account: expense,
        debit: Math.max(gap, 0),
        credit: Math.max(-gap, 0),
        against: stock,
        voucherDetailNo: detail,
        costCenter,
      },
      {
        account: stock,
        debit: Math.max(-gap, 0),
        credit: Math.max(gap, 0),
        against: expense,
        voucherDetailNo: detail,
        costCenter: null,
      },
    );
  }
  const key = (account: string, detail: string | null): string =>
    `${account}\u0000${detail ?? ''}`;
  const have = netOf(
    live
      .map((row) => ({
        account: String(row.account),
        voucherDetailNo: (row.voucher_detail_no as string | null) ?? null,
        debit: row.debit,
        credit: row.credit,
      }))
      .filter((row) => row.voucherDetailNo?.startsWith(GAP)),
    places,
  );
  const wanted = netOf(want, places);
  const lines = new Map(
    want.map((line) => [key(line.account, line.voucherDetailNo), line]),
  );
  const first = live[0];
  const day =
    options.immutable && options.today
      ? options.today
      : String((rows.find(isValueRow) ?? rows[0])?.postingDate);
  const createdAt = new Date();
  const fresh: GlRow[] = [];
  for (const entry of new Set([...have.keys(), ...wanted.keys()])) {
    const delta = roundTo(
      (wanted.get(entry) ?? 0) - (have.get(entry) ?? 0),
      places,
    );
    if (!delta) continue;
    const [account, detail] = entry.split('\u0000');
    const line = lines.get(entry);
    const debit = Math.max(delta, 0);
    const credit = Math.max(-delta, 0);
    fresh.push({
      ...first,
      id: newId(),
      account,
      debit,
      credit,
      debit_in_account_currency: debit,
      credit_in_account_currency: credit,
      debit_in_transaction_currency: debit,
      credit_in_transaction_currency: credit,
      transaction_currency: context.company.currency,
      transaction_exchange_rate: 1,
      account_currency: context.company.currency,
      against: line?.against ?? null,
      voucher_detail_no: detail,
      cost_center: line?.costCenter ?? null,
      party_type: null,
      party: null,
      against_voucher_type: null,
      against_voucher: null,
      posting_date: day,
      is_cancelled: false,
      remarks: null,
      sort: live.length + fresh.length,
      created_at: createdAt,
    });
  }
  if (!fresh.length) return false;
  await insertGl(tx, fresh);
  return true;
}

/** The entry that cancels another: Nợ and Có swapped, in every currency (`posting.ts` `reversed`). */
function reversedGl(row: GlRow): GlRow {
  return {
    ...row,
    debit: row.credit,
    credit: row.debit,
    debit_in_account_currency: row.credit_in_account_currency,
    credit_in_account_currency: row.debit_in_account_currency,
    debit_in_transaction_currency: row.credit_in_transaction_currency,
    credit_in_transaction_currency: row.debit_in_transaction_currency,
  };
}

export { glRow, GL_TABLE, sum };

/** A company that counts at the end of the period still enters the receipt of a purchase (see `buildStockGl`). */
async function postsInPeriod(
  tx: DatabaseConnection,
  step: { readonly type: string; readonly id: string },
): Promise<boolean> {
  const knex = await tx.client<Knex>();
  return isPurchaseReceipt(knex, { type: step.type, id: step.id });
}

/**
 * D1: a document type of stock posts through `PostingService.useStepHandler`. At the step that approves the voucher the handler
 * writes its ledger rows (`load` says which), then, for a company that keeps stock by `perpetual`, has the posting path write the
 * entries (the type's `accounting.build` returns `buildStockGl`); at the step that cancels it the entries are reversed first, then the
 * ledger rows. All in the transaction of the step: a refusal anywhere rolls the whole step back.
 */
export function registerStockVoucherType(
  posting: PostingService,
  stock: StockLedgerService,
  definition: {
    readonly type: string;
    /** The rows the voucher asks of the ledger, read from the saved document. */
    readonly load: (
      tx: DatabaseConnection,
      id: string,
    ) => Promise<StockVoucher>;
    /** Before the voucher is cancelled (a refusal rolls the step back). */
    readonly beforeCancel?: (
      tx: DatabaseConnection,
      id: string,
    ) => Promise<void>;
    /** After the ledger rows and the entries are written or reversed, in the same transaction. */
    readonly after?: (
      tx: DatabaseConnection,
      step: { readonly id: string; readonly cancelling: boolean },
    ) => Promise<void>;
  },
): () => void {
  return posting.useStepHandler(definition.type, async (tx, step, plan) => {
    const request: PostingRequest = {
      type: step.type,
      id: step.id,
      actorId: step.system ? null : step.actorId,
      plan,
    };
    if (
      step.to === 'approved' &&
      (step.transition === 'submit' || step.transition === 'approve')
    ) {
      const voucher = await definition.load(tx, step.id);
      // K57d: a receipt of fixed assets alone has no stock rows; its entries (the cards' accounts) are posted all the same.
      if (voucher.entries.length)
        await stock.post(tx, { ...voucher, actorId: request.actorId });
      const context = await readStockContext(tx);
      if (context.company.perpetual || (await postsInPeriod(tx, step)))
        await posting.post(tx, request);
      await definition.after?.(tx, { id: step.id, cancelling: false });
    } else if (step.to === 'cancelled' && step.transition === 'cancel') {
      await definition.beforeCancel?.(tx, step.id);
      const context = await readStockContext(tx);
      if (context.company.perpetual || (await postsInPeriod(tx, step)))
        await posting.reverse(tx, request);
      if (
        (await liveRowsOf(await tx.client<Knex>(), step.type, step.id)).length
      )
        await stock.cancel(tx, {
          voucherType: step.type,
          voucherId: step.id,
          actorId: request.actorId,
        });
      await definition.after?.(tx, { id: step.id, cancelling: true });
    }
  });
}
