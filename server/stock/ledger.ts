/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-misused-promises, @typescript-eslint/no-base-to-string --
   The stock core reads the ledger with raw knex (FOR UPDATE, ON CONFLICT, keyset paging, which the typed query builder cannot say); knex rows are
   untyped, so each value is narrowed where it is read (`numberOf`, `dateText`, `String`). */
import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';
import type { Knex } from 'knex';

import { companyToday } from '../accounting/company-today.js';
import { numberOf } from '../accounting/posting-math.js';
import { dateText } from '../accounting/records.js';
import {
  readStockContext,
  methodOfItem,
  type StockContext,
} from './context.js';
import { stockError } from './errors.js';
import { cancelSerialMoves, serialText, writeSerialMoves } from './serials.js';
import { isValuationMethod } from './methods.js';
import { PricingReader } from './pricing.js';
import {
  applyAdjustment,
  EMPTY_STATE,
  flt,
  strategyOf,
  type Applied,
  type EntryInput,
  type LayerPiece,
  type PairState,
  type QueueLayer,
} from './strategy.js';
import { wallClock } from './wall-clock.js';

/**
 * The stock ledger (`stockLedgerEntries`) and the balance of every pair (item, warehouse) in `stockBins`: ERPNext's `make_sl_entries`,
 * `update_entries_after` and `update_bin` (stock_ledger.py 232, 772, 2353), in the order of docs/design/kho-fields/k1-loi.md 3.1.
 *
 * - A voucher writes its rows and cancels them through this service, inside the transaction of its step. Nothing else writes the
 *   ledger or a bin.
 * - The row of a pair is ordered by `(postingDatetime, seq)`. `seq` is a counter kept in the bin and raised under the row lock, so two
 *   processes never write the same number and a clock that is off changes nothing (D5).
 * - Every bin a voucher touches is locked first, in one fixed order (`pairKey`), so two vouchers never wait on each other in a circle
 *   (D8). SQLite has one writer, so there it is not a lock at all (as `server/process/progress.ts`).
 * - A row written before rows that already exist (a back-dated voucher) gets its own figures at once; the rows after it have their
 *   quantity moved by one UPDATE and their value put right by a queued order of `repostItemValuations` (3.6).
 *
 * Rows are written with knex and the physical (snake case) names, as `server/accounting/ledger-sql.ts` does for the general ledger.
 */

export const LEDGER_TABLE = 'stock_ledger_entries';
export const BIN_TABLE = 'stock_bins';
export const REPOST_TABLE = 'repost_item_valuations';

/** A row of the ledger as the service reads it. Numbers are numbers; `postingDatetime` is handed back to SQL as read. */
export interface SleRow {
  readonly id: string;
  readonly itemCode: string;
  readonly warehouse: string;
  readonly postingDate: string;
  readonly postingTime: string;
  readonly postingDatetime: unknown;
  readonly seq: number;
  readonly voucherType: string;
  readonly voucherNo: string;
  readonly voucherNumber: string | null;
  readonly voucherDetailNo: string | null;
  readonly actualQty: number;
  readonly incomingRate: number;
  readonly outgoingRate: number;
  readonly qtyAfterTransaction: number;
  readonly valuationRate: number;
  readonly stockValue: number;
  readonly stockValueDifference: number;
  readonly stockQueue: string | null;
  readonly valuationMethod: string | null;
  readonly isCancelled: boolean;
  readonly recalculateRate: boolean;
  readonly isAdjustmentEntry: boolean;
  readonly dependantSleVoucherDetailNo: string | null;
  /** K1b: the issue is at a price the close of its period will replace. */
  readonly isProvisionalRate: boolean;
  /** K1b: the price the close of the period gave the issue; `null` before. */
  readonly periodRate: number | null;
  readonly retailPrice: number | null;
  readonly bookRate: number | null;
  readonly bookValueDifference: number | null;
  readonly returnAgainstDetailNo: string | null;
  /** K1c: the batch the row is of (`batches.name` of its item); `null` for an item that is not kept by batch. */
  readonly batchNo: string | null;
  /** A row with no quantity: the amount it was asked to add to the value of the stock; `null` on every other row. */
  readonly valueAdjustment: number | null;
  /** The receipt row a value row changes. */
  readonly sourceSleId: string | null;
  /** `FIFO` issues: `[[receiptRowId, qty], …]`; `null` on rows written before it was kept. */
  readonly consumedLayers: string | null;
}

/** A row that only changes value (an invoice at another price, a late cost): no quantity moves. */
export const isValueRow = (row: {
  readonly actualQty: number;
  readonly valueAdjustment: number | null;
}): boolean => row.valueAdjustment !== null && row.actualQty === 0;

export function piecesOf(text: string | null): LayerPiece[] {
  if (!text) return [];
  try {
    const parsed = JSON.parse(text) as unknown;
    return Array.isArray(parsed)
      ? parsed.map((piece) => [
          String((piece as unknown[])[0]),
          Number((piece as unknown[])[1]),
        ])
      : [];
  } catch {
    return [];
  }
}

export function queueOf(text: string | null): QueueLayer[] {
  if (!text) return [];
  try {
    const parsed = JSON.parse(text) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.map((layer) => {
      const [qty, rate, source] = layer as [number, number, string?];
      return source
        ? [Number(qty), Number(rate), String(source)]
        : [Number(qty), Number(rate)];
    });
  } catch {
    return [];
  }
}

const optionalNumber = (value: unknown): number | null =>
  value === null || value === undefined ? null : numberOf(value);

export function sleRowOf(row: Record<string, unknown>): SleRow {
  return {
    id: String(row.id),
    itemCode: String(row.item_code),
    warehouse: String(row.warehouse),
    postingDate: dateText(row.posting_date) ?? '',
    postingTime: String(row.posting_time ?? '00:00:00'),
    postingDatetime: row.posting_datetime,
    seq: Number(row.seq),
    voucherType: String(row.voucher_type),
    voucherNo: String(row.voucher_no),
    voucherNumber: (row.voucher_number as string | null) ?? null,
    voucherDetailNo: (row.voucher_detail_no as string | null) ?? null,
    actualQty: numberOf(row.actual_qty),
    incomingRate: numberOf(row.incoming_rate),
    outgoingRate: numberOf(row.outgoing_rate),
    qtyAfterTransaction: numberOf(row.qty_after_transaction),
    valuationRate: numberOf(row.valuation_rate),
    stockValue: numberOf(row.stock_value),
    stockValueDifference: numberOf(row.stock_value_difference),
    stockQueue: (row.stock_queue as string | null) ?? null,
    valuationMethod: (row.valuation_method as string | null) ?? null,
    isCancelled: row.is_cancelled === true || row.is_cancelled === 1,
    recalculateRate:
      row.recalculate_rate === true || row.recalculate_rate === 1,
    isAdjustmentEntry:
      row.is_adjustment_entry === true || row.is_adjustment_entry === 1,
    dependantSleVoucherDetailNo:
      (row.dependant_sle_voucher_detail_no as string | null) ?? null,
    isProvisionalRate:
      row.is_provisional_rate === true || row.is_provisional_rate === 1,
    periodRate: optionalNumber(row.period_rate),
    retailPrice: optionalNumber(row.retail_price),
    bookRate: optionalNumber(row.book_rate),
    bookValueDifference: optionalNumber(row.book_value_difference),
    returnAgainstDetailNo:
      (row.return_against_detail_no as string | null) ?? null,
    batchNo: (row.batch_no as string | null) ?? null,
    valueAdjustment: optionalNumber(row.value_adjustment),
    sourceSleId: (row.source_sle_id as string | null) ?? null,
    consumedLayers: (row.consumed_layers as string | null) ?? null,
  };
}

/** What a voucher asks the ledger to write for one line. `actualQty` is signed: positive receives, negative issues. */
export interface StockEntryDraft {
  readonly itemCode: string;
  readonly warehouse: string;
  readonly actualQty: number;
  /** The cost of a receipt, per unit of the stock unit. An issue takes its value from the method. */
  readonly incomingRate?: number;
  /** A rate the issue is forced to (a return of purchase, the leg of a transfer); leave it out to value by the method. */
  readonly outgoingRate?: number;
  readonly voucherDetailNo?: string | null;
  readonly project?: string | null;
  /**
   * The index (in `entries`) of the issue leg this receipt takes its rate from: the receiving leg of a transfer. The receipt is
   * marked `recalculateRate`, and its issue leg `dependantSleVoucherDetailNo`, so a revaluation of the issue reaches it (3.2).
   */
  readonly incomingRateFromIndex?: number;
  readonly isAdjustmentEntry?: boolean;
  readonly returnAgainstDetailNo?: string | null;
  /** K1c: the batch of the row. An item kept by batch needs it; a receipt into a batch that does not exist makes it. */
  readonly batchNo?: string | null;
  /** K57b: the dates a receipt gives the batch it makes (batch.py `manufacturing_date`, `expiry_date`); ignored for a batch that exists. */
  readonly manufacturingDate?: string | null;
  readonly expiryDate?: string | null;
  readonly supplier?: string | null;
  /** K57b: the serial numbers the row moves, one per unit (a whole quantity). A receipt that names none takes them from the series of the item. */
  readonly serialNos?: readonly string[];
  /** K57b: the receiving leg of a transfer takes the serials of this leg of the same voucher. */
  readonly serialsFromIndex?: number;
}

export interface StockVoucher {
  readonly voucherType: string;
  readonly voucherId: string;
  readonly voucherNumber?: string | null;
  /** `YYYY-MM-DD` and `HH:mm:ss`. */
  readonly postingDate: string;
  readonly postingTime?: string | null;
  /** The person taking the step; the frozen date and the back-dated role are asked of them. `null` for the system. */
  readonly actorId?: string | null;
  readonly entries: readonly StockEntryDraft[];
  readonly allowNegativeStock?: boolean;
  readonly allowZeroRate?: boolean;
  /**
   * K57b: what the voucher does with a batch past its expiry date. `block` (the default) refuses it, as ERPNext does for a delivery, an
   * issue for own use and a return to a supplier (`validate_batch_is_usable`); `allow` lets it through, for a transfer and a disposal
   * (stock_entry `Material Issue`/`Material Transfer`). A batch that is switched off is refused either way.
   */
  readonly expired?: 'block' | 'allow';
  /** K57b: the table of the voucher's lines; a serial list the system made is written back to `serialNo` of the line named by `voucherDetailNo`. */
  readonly serialLineTable?: string;
}

/** What `postValueAdjustment` writes: per row, the amount added to the value of the stock (negative takes it off). */
export interface ValueVoucher {
  readonly voucherType: string;
  readonly voucherId: string;
  readonly voucherNumber?: string | null;
  readonly postingDate: string;
  readonly postingTime?: string | null;
  readonly actorId?: string | null;
  readonly entries: readonly {
    readonly itemCode: string;
    readonly warehouse: string;
    readonly amount: number;
    /** The receipt row the amount is about (`FIFO` layers). */
    readonly sourceSleId?: string | null;
    readonly batchNo?: string | null;
    readonly voucherDetailNo?: string | null;
  }[];
}

/** A pair of item and warehouse, and the key every process orders them by. */
export const pairKey = (item: string, warehouse: string): string =>
  `${item}\u0000${warehouse}`;

export interface LedgerDeps {
  /** Whether the person holds the role (the roles of Stock Settings are asked of the actor of a voucher). */
  readonly holdsRole: (userId: string, role: string) => Promise<boolean>;
  /** The clock of "today" (the days of `stockFrozenUptoDays`); the tests set it. */
  readonly now?: () => Date;
}

export interface ItemInfo {
  readonly id: string;
  readonly active: boolean;
  readonly isStockItem: boolean;
  readonly valuationMethod: string | null;
  readonly allowNegativeStock: boolean;
  readonly endOfLife: string | null;
  readonly valuationRate: number;
  readonly standardPrice: number;
  readonly uom: string | null;
  readonly itemGroup: string | null;
  /** K1c: kept by batch (`items.hasBatchNo`). */
  readonly hasBatchNo: boolean;
  /** K57a: a template (`items.hasVariants`) holds no stock (stock_ledger_entry.py `ItemTemplateCannotHaveStock`). */
  readonly hasVariants: boolean;
  /** K57b: every unit has a serial number (`items.hasSerialNo`); the days of its warranty, and its batches' expiry (`hasExpiryDate`). */
  readonly hasSerialNo: boolean;
  readonly warrantyPeriod: number | null;
  readonly hasExpiryDate: boolean;
  readonly shelfLifeInDays: number | null;
}

/** Where a row belongs in its pair: after every row with a smaller `(postingDatetime, seq)`. */
export interface RowKey {
  readonly postingDatetime: unknown;
  readonly seq: number;
}

/** The instant a voucher is dated: the date and the time as written, read as UTC (an ordering key, never shown). */
export const instantOf = (
  date: string,
  time: string | null | undefined,
): Date =>
  new Date(
    `${date}T${time && /^\d\d:\d\d(:\d\d)?$/u.test(time) ? (time.length === 5 ? `${time}:00` : time) : '00:00:00'}.000Z`,
  );

const before = (key: RowKey) => (q: Knex.QueryBuilder) =>
  q
    .where('posting_datetime', '<', key.postingDatetime as Date)
    .orWhere((inner) =>
      inner
        .where('posting_datetime', '=', key.postingDatetime as Date)
        .where('seq', '<', key.seq),
    );

const after = (key: RowKey) => (q: Knex.QueryBuilder) =>
  q
    .where('posting_datetime', '>', key.postingDatetime as Date)
    .orWhere((inner) =>
      inner
        .where('posting_datetime', '=', key.postingDatetime as Date)
        .where('seq', '>', key.seq),
    );

/** The live row of the pair just before `key`, or none. */
export async function previousLive(
  knex: Knex,
  item: string,
  warehouse: string,
  key: RowKey,
): Promise<SleRow | undefined> {
  const row = await knex(LEDGER_TABLE)
    .where({ item_code: item, warehouse, is_cancelled: false })
    .andWhere(before(key))
    .orderBy('posting_datetime', 'desc')
    .orderBy('seq', 'desc')
    .first();
  return row ? sleRowOf(row as Record<string, unknown>) : undefined;
}

/** The last live row of the pair. */
export async function lastLive(
  knex: Knex,
  item: string,
  warehouse: string,
): Promise<SleRow | undefined> {
  const row = await knex(LEDGER_TABLE)
    .where({ item_code: item, warehouse, is_cancelled: false })
    .orderBy('posting_datetime', 'desc')
    .orderBy('seq', 'desc')
    .first();
  return row ? sleRowOf(row as Record<string, unknown>) : undefined;
}

export function stateOf(row: SleRow | undefined): PairState {
  if (!row) return EMPTY_STATE();
  return {
    qty: row.qtyAfterTransaction,
    value: row.stockValue,
    rate: row.valuationRate,
    queue: queueOf(row.stockQueue),
  };
}

/** The bin of the pair made if it is missing, then locked: `INSERT … ON CONFLICT DO NOTHING` and `SELECT … FOR UPDATE` (k1-loi.md 4.3). */
export async function lockPairs(
  tx: DatabaseConnection,
  pairs: readonly {
    readonly item: string;
    readonly warehouse: string;
    readonly uom?: string | null;
  }[],
): Promise<Map<string, number>> {
  const knex = await tx.client<Knex>();
  const sorted = [
    ...new Map(
      pairs.map((pair) => [pairKey(pair.item, pair.warehouse), pair]),
    ).values(),
  ].sort((a, b) =>
    pairKey(a.item, a.warehouse) < pairKey(b.item, b.warehouse) ? -1 : 1,
  );
  const now = new Date();
  for (let at = 0; at < sorted.length; at += 200)
    await knex(BIN_TABLE)
      .insert(
        sorted.slice(at, at + 200).map((pair) => ({
          id: randomUUID(),
          item_code: pair.item,
          warehouse: pair.warehouse,
          stock_uom: pair.uom ?? null,
          updated_at: now,
        })),
      )
      .onConflict(['item_code', 'warehouse'])
      .ignore();
  const seqs = new Map<string, number>();
  for (const pair of sorted) {
    const query = knex(BIN_TABLE)
      .select('last_seq')
      .where({ item_code: pair.item, warehouse: pair.warehouse });
    if (tx.dialect !== 'sqlite') void query.forUpdate();
    const row = (await query.first()) as { last_seq: unknown } | undefined;
    seqs.set(pairKey(pair.item, pair.warehouse), numberOf(row?.last_seq));
  }
  return seqs;
}

/** `update_bin`: the bin of a pair is the last live row of it, read back (a pair with none has nothing in stock). */
export async function refreshBin(
  knex: Knex,
  item: string,
  warehouse: string,
  lastSeq?: number,
): Promise<void> {
  const last = await lastLive(knex, item, warehouse);
  const values: Record<string, unknown> = {
    actual_qty: last?.qtyAfterTransaction ?? 0,
    projected_qty: last?.qtyAfterTransaction ?? 0,
    valuation_rate: last?.valuationRate ?? 0,
    stock_value: last?.stockValue ?? 0,
    updated_at: new Date(),
  };
  if (lastSeq !== undefined) values.last_seq = lastSeq;
  await knex(BIN_TABLE).where({ item_code: item, warehouse }).update(values);
}

export interface Shortage {
  readonly itemCode: string;
  readonly warehouse: string;
  readonly postingDate: string;
  readonly postingTime: string;
  readonly shortBy: number;
  readonly voucherType: string;
  readonly voucherNo: string;
  /** What the pair held before the voucher and what the voucher takes of it; set when a posting is refused. */
  readonly have?: number;
  readonly need?: number;
}

/** What a pair's rows come to when valued: the updates to write and where negative stock was found. */
export interface ValuedRows {
  readonly updates: readonly {
    readonly id: string;
    readonly values: Record<string, unknown>;
    readonly row: SleRow;
  }[];
  readonly shortages: readonly Shortage[];
  readonly last: PairState;
}

/** The rate a row that leaves stock that is not there (or enters at no rate) takes (`get_fallback_rate`, k1-loi.md 3.3). */
export async function fallbackRateFor(
  knex: Knex,
  item: ItemInfo,
  warehouse: string,
): Promise<number> {
  const own = await knex(LEDGER_TABLE)
    .where({ item_code: item.id, warehouse, is_cancelled: false })
    .where('valuation_rate', '>', 0)
    .orderBy('posting_datetime', 'desc')
    .orderBy('seq', 'desc')
    .first('valuation_rate');
  if (own) return numberOf(own.valuation_rate);
  const any = await knex(LEDGER_TABLE)
    .where({ item_code: item.id, is_cancelled: false })
    .where('valuation_rate', '>', 0)
    .orderBy('posting_datetime', 'desc')
    .orderBy('seq', 'desc')
    .first('valuation_rate');
  if (any) return numberOf(any.valuation_rate);
  return item.valuationRate || item.standardPrice || 0;
}

export const BATCH_TABLE = 'batches';
export const BATCH_BIN_TABLE = 'stock_batch_bins';

/** The quantity and value a batch held in a pair just before `key`: the live rows of the batch added up (K1c, k1-phuong-phap.md 3.1). */
export async function batchStateBefore(
  knex: Knex,
  item: string,
  warehouse: string,
  batchNo: string,
  key: RowKey,
): Promise<{ qty: number; value: number }> {
  const sums = (await knex(LEDGER_TABLE)
    .where({
      item_code: item,
      warehouse,
      batch_no: batchNo,
      is_cancelled: false,
    })
    .andWhere(before(key))
    .sum({ qty: 'actual_qty', value: 'stock_value_difference' })
    .first()) as { qty: unknown; value: unknown } | undefined;
  return { qty: numberOf(sums?.qty), value: numberOf(sums?.value) };
}

/** `stockBatchBins` of a pair read back from the ledger, like `refreshBin`: one row per batch the pair has had, none left stale. */
export async function refreshBatchBins(
  knex: Knex,
  item: string,
  warehouse: string,
): Promise<void> {
  const rows: Record<string, unknown>[] = await knex(LEDGER_TABLE)
    .where({ item_code: item, warehouse, is_cancelled: false })
    .whereNotNull('batch_no')
    .groupBy('batch_no')
    .select('batch_no')
    .sum({ qty: 'actual_qty', value: 'stock_value_difference' });
  const now = new Date();
  const seen = new Set<string>();
  for (const row of rows) {
    const batchNo = String(row.batch_no);
    seen.add(batchNo);
    const qty = numberOf(row.qty);
    const value = Math.abs(qty) < 1e-9 ? 0 : numberOf(row.value);
    await knex(BATCH_BIN_TABLE)
      .insert({
        id: randomUUID(),
        item_code: item,
        warehouse,
        batch_no: batchNo,
        actual_qty: qty,
        stock_value: value,
        valuation_rate: qty ? value / qty : 0,
        updated_at: now,
      })
      .onConflict(['item_code', 'warehouse', 'batch_no'])
      .merge(['actual_qty', 'stock_value', 'valuation_rate', 'updated_at']);
  }
  const stale = knex(BATCH_BIN_TABLE).where({ item_code: item, warehouse });
  if (seen.size) void stale.whereNotIn('batch_no', [...seen]);
  await stale.update({
    actual_qty: 0,
    stock_value: 0,
    valuation_rate: 0,
    updated_at: now,
  });
}

class NeedFallback extends Error {}

/**
 * Values a run of rows of one pair, in order, from the state the row before them left. `rows` are live and sorted by
 * `(postingDatetime, seq)`; each is valued by the method of the item. A row that issues more than is there is a shortage unless
 * the item, Stock Settings or the order lets stock go negative. The rows that need a fallback rate read it once and go on.
 */
export async function valueRows(
  knex: Knex,
  context: StockContext,
  item: ItemInfo,
  warehouse: string,
  start: PairState,
  rows: readonly SleRow[],
  options: {
    readonly allowNegative: boolean;
    readonly allowZeroRate: boolean;
    /** The rate a receipt row takes when its row names none, by row id (the receiving leg of a transfer). */
    readonly incomingOverride?: ReadonlyMap<string, number>;
    /** The receipt rows the receiving leg of a transfer brings (`FIFO`), by row id. */
    readonly incomingPieces?: ReadonlyMap<string, readonly LayerPiece[]>;
  },
): Promise<ValuedRows> {
  const reader = new PricingReader(knex);
  const updates: {
    id: string;
    values: Record<string, unknown>;
    row: SleRow;
  }[] = [];
  const shortages: Shortage[] = [];
  let state = start;
  let fallback: number | undefined;
  // K1c: the state of each batch the rows name, from the live rows before the first of them; moved by every row valued here.
  const batches = new Map<string, { qty: number; value: number }>();
  const batchOf = async (
    row: SleRow,
  ): Promise<{ qty: number; value: number }> => {
    const name = row.batchNo as string;
    let found = batches.get(name);
    if (!found) {
      found = await batchStateBefore(
        knex,
        row.itemCode,
        warehouse,
        name,
        rows[0],
      );
      batches.set(name, found);
    }
    return found;
  };
  for (const row of rows) {
    // A row keeps the method it was valued by (4.9): an item that changed method from a fiscal year leaves the rows before it alone.
    // The method of the row's own posting day: a change set for a day to come does not reach the rows before it.
    const method = methodOfItem(item, context, row.postingDate);
    const strategy = strategyOf(
      row.valuationMethod && isValuationMethod(row.valuationMethod)
        ? row.valuationMethod
        : method,
    );
    if (isValueRow(row)) {
      const byBatch =
        row.batchNo && strategy.name === 'Specific Identification'
          ? await batchOf(row)
          : undefined;
      const adjusted = applyAdjustment(
        strategy.name,
        state,
        row.valueAdjustment as number,
        row.sourceSleId,
        { precision: context.precision },
        byBatch,
      );
      state = adjusted.state;
      const known = row.batchNo ? batches.get(row.batchNo) : undefined;
      if (known) known.value += adjusted.stockValueDifference;
      updates.push({
        id: row.id,
        row,
        values: {
          incoming_rate: 0,
          qty_after_transaction: adjusted.qtyAfter,
          valuation_rate: adjusted.valuationRate,
          stock_value: adjusted.stockValue,
          stock_value_difference: adjusted.stockValueDifference,
          stock_queue: adjusted.queue ? JSON.stringify(adjusted.queue) : null,
          valuation_method: strategy.name,
          is_provisional_rate: false,
        },
      });
      continue;
    }
    const input: { -readonly [K in keyof EntryInput]: EntryInput[K] } = {
      actualQty: row.actualQty,
      incomingRate: options.incomingOverride?.get(row.id) ?? row.incomingRate,
      outgoingRate: row.outgoingRate,
    };
    if (row.actualQty > 0) {
      if (row.recalculateRate)
        input.pieces = options.incomingPieces?.get(row.id);
      else input.source = row.id;
    }
    const issue = row.actualQty < 0;
    let batchState: { qty: number; value: number } | undefined;
    if (item.hasBatchNo) {
      if (!row.batchNo)
        throw stockError(
          'ACCOUNTING_STOCK_BATCH_REQUIRED',
          `A row of ${row.itemCode} names no batch.`,
          'batchNo',
          { itemCode: row.itemCode, warehouse },
        );
      batchState = await batchOf(row);
      if (issue) {
        // One batch never goes below zero, whatever the switches of negative stock say (3.1: a price exists only for stock that is there).
        if (batchState.qty + row.actualQty < -0.0001)
          throw stockError(
            'ACCOUNTING_STOCK_BATCH_SHORTAGE',
            `Batch ${row.batchNo} of ${item.id} in ${warehouse} holds ${batchState.qty}, ${-row.actualQty} are asked.`,
            'batchNo',
            {
              itemCode: row.itemCode,
              warehouse,
              batchNo: row.batchNo,
              short: -row.actualQty - batchState.qty,
            },
          );
        // K57b (k5-k6 điều phối đã chốt 2): "giá theo sê-ri chỉ bật khi đích danh". Hàng đích danh bắt buộc theo lô và một lô một giá
        // (`ACCOUNTING_STOCK_BATCH_RATE`), nên giá nhập của mỗi sê-ri chính là giá lô của nó: giá lô đã là giá sê-ri, kể cả sau khi lô
        // được điều chỉnh giá trị (chi phí mua hàng). Không cần đọc `serialNoMoves` để định giá.
        if (strategy.name === 'Specific Identification')
          input.batchRate = batchState.qty
            ? batchState.value / batchState.qty
            : 0;
      }
    }
    if (
      issue &&
      !row.isProvisionalRate &&
      row.periodRate !== null &&
      row.outgoingRate <= 0
    )
      input.finalRate = row.periodRate;
    if (strategy.pricing === 'retail' && issue) {
      if (row.retailPrice !== null && row.outgoingRate > 0) {
        input.retailPrice = row.retailPrice;
        input.pricedRate = row.outgoingRate;
      } else if (row.outgoingRate <= 0) {
        const priced = await reader.retail(
          item,
          row.warehouse,
          row.postingDate,
        );
        input.retailPrice = priced.price;
        input.pricedRate = priced.rate;
      }
    } else if (strategy.pricing === 'book' || strategy.pricing === 'standard') {
      input.bookRate =
        row.bookRate ??
        (await reader.requireRate(
          row.itemCode,
          strategy.pricing,
          row.postingDate,
        ));
    }
    let applied: Applied;
    for (;;) {
      try {
        applied = strategy.apply(state, input, {
          precision: context.precision,
          fallbackRate: () => {
            if (fallback === undefined) throw new NeedFallback();
            if (!fallback && !options.allowZeroRate)
              throw stockError(
                'ACCOUNTING_STOCK_RATE_MISSING',
                `The valuation rate of ${row.itemCode} is missing.`,
                'itemCode',
                { itemCode: row.itemCode, warehouse },
              );
            return fallback;
          },
        });
        break;
      } catch (error) {
        if (!(error instanceof NeedFallback)) throw error;
        fallback = await fallbackRateFor(knex, item, warehouse);
      }
    }
    if (
      !options.allowNegative &&
      row.actualQty < 0 &&
      applied.qtyAfter < -0.0001
    )
      shortages.push({
        itemCode: row.itemCode,
        warehouse,
        postingDate: row.postingDate,
        postingTime: row.postingTime,
        shortBy: -applied.qtyAfter,
        voucherType: row.voucherType,
        voucherNo: row.voucherNo,
      });
    state = applied.state;
    if (batchState) {
      batchState.qty += row.actualQty;
      batchState.value =
        Math.abs(batchState.qty) < 1e-9
          ? 0
          : batchState.value + applied.stockValueDifference;
    }
    const values: Record<string, unknown> = {
      incoming_rate: applied.incomingRate,
      qty_after_transaction: applied.qtyAfter,
      valuation_rate: applied.valuationRate,
      stock_value: applied.stockValue,
      stock_value_difference: applied.stockValueDifference,
      stock_queue: applied.queue ? JSON.stringify(applied.queue) : null,
      valuation_method: strategy.name,
      is_provisional_rate: applied.extras?.isProvisionalRate ?? false,
      consumed_layers: applied.consumed
        ? JSON.stringify(applied.consumed)
        : null,
    };
    const extras = applied.extras;
    if (extras) {
      if (extras.retailPrice !== undefined)
        values.retail_price = extras.retailPrice;
      if (extras.outgoingRate !== undefined)
        values.outgoing_rate = extras.outgoingRate;
      if (extras.bookRate !== undefined) values.book_rate = extras.bookRate;
      if (extras.bookValueDifference !== undefined)
        values.book_value_difference = extras.bookValueDifference;
    }
    updates.push({ id: row.id, values, row });
  }
  return { updates, shortages, last: state };
}

const differs = (
  have: number | null,
  want: unknown,
  fallback: number | null,
): boolean => {
  const next =
    want === undefined ? fallback : want === null ? null : Number(want);
  if (have === null || next === null) return have !== next;
  return Math.abs(have - next) >= 1e-9;
};

/** Whether a row of the ledger differs from what it was valued to (the repost writes only what changed). */
export function changed(row: SleRow, values: Record<string, unknown>): boolean {
  const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-9;
  return (
    !near(row.incomingRate, Number(values.incoming_rate)) ||
    !near(row.qtyAfterTransaction, Number(values.qty_after_transaction)) ||
    !near(row.valuationRate, Number(values.valuation_rate)) ||
    !near(row.stockValue, Number(values.stock_value)) ||
    !near(row.stockValueDifference, Number(values.stock_value_difference)) ||
    (row.stockQueue ?? null) !== (values.stock_queue ?? null) ||
    (values.consumed_layers !== undefined &&
      (row.consumedLayers ?? null) !== values.consumed_layers) ||
    row.valuationMethod !== values.valuation_method ||
    row.isProvisionalRate !==
      (values.is_provisional_rate ?? row.isProvisionalRate) ||
    differs(row.retailPrice, values.retail_price, row.retailPrice) ||
    differs(row.bookRate, values.book_rate, row.bookRate) ||
    differs(
      row.bookValueDifference,
      values.book_value_difference,
      row.bookValueDifference,
    ) ||
    (values.outgoing_rate !== undefined &&
      Math.abs(row.outgoingRate - Number(values.outgoing_rate)) >= 1e-9)
  );
}

/** What a voucher's issues ask of each pair beyond what the pair holds now. */
async function shortIssues(
  knex: Knex,
  voucher: StockVoucher,
  items: ReadonlyMap<string, ItemInfo>,
): Promise<Shortage[]> {
  const asked = new Map<
    string,
    { item: string; warehouse: string; need: number }
  >();
  for (const entry of voucher.entries) {
    if (entry.actualQty >= 0 || items.get(entry.itemCode)?.allowNegativeStock)
      continue;
    const key = pairKey(entry.itemCode, entry.warehouse);
    const one = asked.get(key) ?? {
      item: entry.itemCode,
      warehouse: entry.warehouse,
      need: 0,
    };
    one.need -= entry.actualQty;
    asked.set(key, one);
  }
  const short: Shortage[] = [];
  for (const { item, warehouse, need } of asked.values()) {
    const bin = (await knex(BIN_TABLE)
      .where({ item_code: item, warehouse })
      .first('actual_qty')) as { actual_qty?: unknown } | undefined;
    const have = numberOf(bin?.actual_qty);
    if (need - have > 0.0001)
      short.push({
        itemCode: item,
        warehouse,
        postingDate: voucher.postingDate,
        postingTime: voucher.postingTime ?? '',
        shortBy: need - have,
        voucherType: voucher.voucherType,
        voucherNo: voucher.voucherNumber ?? voucher.voucherId,
        have,
        need,
      });
  }
  return short;
}

/** The refusal names each short item and warehouse as a person knows them, with what is there and what is asked. */
async function shortageError(knex: Knex, shortages: readonly Shortage[]) {
  const pairs = new Map<string, Shortage>();
  for (const shortage of shortages) {
    const key = pairKey(shortage.itemCode, shortage.warehouse);
    if (!pairs.has(key)) pairs.set(key, shortage);
  }
  const found = [...pairs.values()];
  const items = await knex('items')
    .leftJoin('uoms', 'uoms.id', 'items.uom')
    .whereIn(
      'items.id',
      found.map((shortage) => shortage.itemCode),
    )
    .select<{ id: string; name: string; uomName: string | null }[]>(
      'items.id',
      'items.name',
      'uoms.name as uomName',
    );
  const warehouses = await knex('warehouses')
    .whereIn(
      'id',
      found.map((shortage) => shortage.warehouse),
    )
    .select<{ id: string; name: string }[]>('id', 'name');
  const round = (value: number): number => Math.round(value * 1e6) / 1e6;
  const named = found.map((shortage) => {
    const item = items.find((row) => row.id === shortage.itemCode);
    return {
      ...shortage,
      shortBy: round(shortage.shortBy),
      itemName: item?.name ?? shortage.itemCode,
      uom: item?.uomName ?? '',
      warehouseName:
        warehouses.find((row) => row.id === shortage.warehouse)?.name ??
        shortage.warehouse,
    };
  });
  const figure = (value: number): string =>
    round(value).toLocaleString('vi-VN', { maximumFractionDigits: 6 });
  // The same in every language, so a screen's own sentence can carry it: "item, warehouse: there / asked unit".
  const detail = named
    .map((row) => {
      const amounts =
        row.have !== undefined && row.need !== undefined && row.have < row.need
          ? `${figure(row.have)} / ${figure(row.need)}`
          : `-${figure(row.shortBy)} (${row.postingDate})`;
      return `${row.itemName}, ${row.warehouseName}: ${amounts} ${row.uom}`.trim();
    })
    .join('; ');
  return stockError(
    'ACCOUNTING_STOCK_NEGATIVE',
    `Not enough stock: ${detail}.`,
    'entries',
    { shortages: named, detail },
  );
}

export interface WrittenRow {
  readonly id: string;
  readonly itemCode: string;
  readonly warehouse: string;
  readonly voucherDetailNo: string | null;
  readonly batchNo?: string | null;
  readonly actualQty: number;
  readonly stockValueDifference: number;
  readonly valuationRate: number;
  readonly qtyAfterTransaction: number;
}

export class StockLedgerService {
  constructor(private readonly deps: LedgerDeps) {}

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  /**
   * `check_stock_frozen_date`: no row before the frozen date, nor older than the days Stock Settings allow, unless the actor holds the
   * authorised role; and the closing entry of stock: nothing on or before the day of the last completed one.
   */
  private async assertOpen(
    knex: Knex,
    context: StockContext,
    voucher: { readonly postingDate: string; readonly actorId?: string | null },
  ): Promise<void> {
    const { settings } = context;
    const day = voucher.postingDate;
    const holds = async (role: string | null): Promise<boolean> =>
      role && voucher.actorId
        ? this.deps.holdsRole(voucher.actorId, role)
        : false;
    if (
      settings.frozenUpto &&
      day <= settings.frozenUpto &&
      !(await holds(settings.authRole))
    )
      throw stockError(
        'ACCOUNTING_STOCK_FROZEN',
        `Stock transactions on or before ${settings.frozenUpto} are frozen.`,
        'postingDate',
        { frozenUpto: settings.frozenUpto },
      );
    if (settings.frozenUptoDays) {
      const limit = new Date(`${day}T00:00:00Z`);
      limit.setUTCDate(limit.getUTCDate() + settings.frozenUptoDays);
      if (
        limit.toISOString().slice(0, 10) <= companyToday(this.now()) &&
        !(await holds(settings.authRole))
      )
        throw stockError(
          'ACCOUNTING_STOCK_FROZEN',
          `Stock transactions older than ${settings.frozenUptoDays} days are frozen.`,
          'postingDate',
          { days: settings.frozenUptoDays },
        );
    }
    const closed = await knex('stock_closing_entries')
      .where({ status: 'Completed' })
      .orderBy('to_date', 'desc')
      .first('to_date', 'number');
    const closedTo = dateText(closed?.to_date);
    if (closedTo && day <= closedTo)
      throw stockError(
        'ACCOUNTING_STOCK_CLOSED',
        `Stock transactions on or before ${closedTo} are closed by a stock closing entry.`,
        'postingDate',
        { closedTo, closingEntry: closed?.number ?? null },
      );
    // The price of a period being closed, or closed (K1b): its days are shut to stock vouchers until it is opened again.
    const period = await knex('stock_valuation_periods')
      .whereIn('status', ['Queued', 'Running', 'Closed'])
      .orderBy('end_date', 'desc')
      .first('end_date', 'period', 'status');
    const periodTo = dateText(period?.end_date);
    if (periodTo && day <= periodTo)
      throw stockError(
        'ACCOUNTING_STOCK_CLOSED',
        `Stock transactions on or before ${periodTo} are closed: the price of ${String(period?.period)} is ${String(period?.status).toLowerCase()}.`,
        'postingDate',
        {
          closedTo: periodTo,
          period: period?.period ?? null,
          periodStatus: period?.status ?? null,
        },
      );
    // K1c: a closing of the period of a company that counts at the end of it, once approved, shuts the days up to its end.
    const counted = await knex('stock_period_closings')
      .where({ status: 'approved' })
      .orderBy('end_date', 'desc')
      .first('end_date', 'number');
    const countedTo = dateText(counted?.end_date);
    if (countedTo && day <= countedTo)
      throw stockError(
        'ACCOUNTING_STOCK_CLOSED',
        `Stock transactions on or before ${countedTo} are closed by the period closing ${String(counted?.number)}.`,
        'postingDate',
        { closedTo: countedTo, closingEntry: counted?.number ?? null },
      );
  }

  private async itemsOf(
    knex: Knex,
    codes: readonly string[],
  ): Promise<Map<string, ItemInfo>> {
    const found = new Map<string, ItemInfo>();
    for (let at = 0; at < codes.length; at += 500) {
      const rows = await knex('items')
        .whereIn('id', codes.slice(at, at + 500))
        .select(
          'id',
          'active',
          'is_stock_item',
          'valuation_method',
          'allow_negative_stock',
          'end_of_life',
          'valuation_rate',
          'standard_price',
          'uom',
          'item_group',
          'has_batch_no',
          'has_variants',
          'has_serial_no',
          'warranty_period',
          'has_expiry_date',
          'shelf_life_in_days',
        );
      for (const row of rows)
        found.set(String(row.id), {
          id: String(row.id),
          active: row.active === true || row.active === 1,
          isStockItem: row.is_stock_item === true || row.is_stock_item === 1,
          valuationMethod: (row.valuation_method as string | null) ?? null,
          allowNegativeStock:
            row.allow_negative_stock === true || row.allow_negative_stock === 1,
          endOfLife: dateText(row.end_of_life),
          valuationRate: numberOf(row.valuation_rate),
          standardPrice: numberOf(row.standard_price),
          uom: (row.uom as string | null) ?? null,
          itemGroup: (row.item_group as string | null) ?? null,
          hasBatchNo: row.has_batch_no === true || row.has_batch_no === 1,
          hasVariants: row.has_variants === true || row.has_variants === 1,
          hasSerialNo: row.has_serial_no === true || row.has_serial_no === 1,
          warrantyPeriod:
            row.warranty_period === null || row.warranty_period === undefined
              ? null
              : numberOf(row.warranty_period),
          hasExpiryDate:
            row.has_expiry_date === true || row.has_expiry_date === 1,
          shelfLifeInDays:
            row.shelf_life_in_days === null ||
            row.shelf_life_in_days === undefined
              ? null
              : numberOf(row.shelf_life_in_days),
        });
    }
    return found;
  }

  /**
   * A batch that is switched off is refused on every voucher; one past its expiry date (the day after it) only where the voucher does not
   * say `expired: 'allow'` (stock_entry_detail.py `validate_batch`; serial_batch_bundle_service.py `validate_batch_is_usable`). The
   * expiry day itself is still usable.
   */
  private assertBatchUsable(
    voucher: StockVoucher,
    item: ItemInfo,
    name: string,
    batch: Record<string, unknown>,
    field: string,
  ): void {
    if (batch.active === false || batch.active === 0)
      throw stockError(
        'ACCOUNTING_STOCK_BATCH_DISABLED',
        `Batch ${name} of ${item.id} is switched off.`,
        field,
        { itemCode: item.id, batchNo: name },
      );
    const expiry = dateText(batch.expiry_date);
    if (expiry && expiry < voucher.postingDate && voucher.expired !== 'allow')
      throw stockError(
        'ACCOUNTING_STOCK_BATCH_EXPIRED',
        `Batch ${name} of ${item.id} expired on ${expiry}.`,
        field,
        {
          itemCode: item.id,
          batchNo: name,
          expiryDate: expiry,
          date: expiry.split('-').reverse().join('/'),
        },
      );
  }

  /**
   * The batches of the rows of a voucher (K1c, k1-phuong-phap.md 3.1): an item kept by batch names one on every row; an issue names a batch
   * that exists; a receipt makes the batch when it is new (its cost is the rate of the receipt) and, for Specific Identification, goes
   * into an existing batch only at the cost the batch has (one batch, one price). The receiving leg of a transfer carries the batch of
   * its issue at the rate of the issue, so it is not held to the cost.
   */
  private async registerBatches(
    knex: Knex,
    context: StockContext,
    voucher: StockVoucher,
    items: ReadonlyMap<string, ItemInfo>,
  ): Promise<void> {
    for (const [index, entry] of voucher.entries.entries()) {
      const item = items.get(entry.itemCode);
      if (!item?.hasBatchNo) continue;
      const field = `entries.${index}.batchNo`;
      const name = entry.batchNo?.trim();
      if (!name) {
        // An issue with no batch is most often an empty warehouse ("take the lot that expires first" found none): say
        // what is short, every short line together, and ask for a batch only when the goods are there (#314).
        if (
          entry.actualQty < 0 &&
          !voucher.allowNegativeStock &&
          !context.settings.allowNegativeStock
        ) {
          const short = await shortIssues(knex, voucher, items);
          if (short.some((one) => one.itemCode === item.id))
            throw await shortageError(knex, short);
        }
        const named = (await knex('items')
          .where({ id: item.id })
          .first('name')) as { name?: string } | undefined;
        const lines = [
          ...new Set(
            voucher.entries.map((row, at) => row.voucherDetailNo ?? at),
          ),
        ];
        throw stockError(
          'ACCOUNTING_STOCK_BATCH_REQUIRED',
          `${item.id} is kept by batch: the row names none.`,
          field,
          {
            itemCode: item.id,
            itemName: named?.name ?? item.id,
            row: lines.indexOf(entry.voucherDetailNo ?? index) + 1,
            context: 'named',
          },
        );
      }
      const found = await knex(BATCH_TABLE)
        .where({ item_code: item.id, name })
        .first('id', 'unit_cost', 'active', 'expiry_date');
      if (found)
        this.assertBatchUsable(
          voucher,
          item,
          name,
          found as Record<string, unknown>,
          field,
        );
      if (entry.actualQty < 0 || entry.incomingRateFromIndex !== undefined) {
        if (!found)
          throw stockError(
            'ACCOUNTING_STOCK_BATCH_UNKNOWN',
            `Batch ${name} of ${item.id} does not exist.`,
            field,
            {
              itemCode: item.id,
              batchNo: name,
            },
          );
        continue;
      }
      if (!found) {
        const now = this.now();
        // K57b (batch.py `set_batchwise_expiry`): the expiry is given, or the date of manufacture plus the shelf life of the item.
        const manufacturing = entry.manufacturingDate ?? voucher.postingDate;
        let expiry = entry.expiryDate ?? null;
        if (!expiry && item.hasExpiryDate && item.shelfLifeInDays) {
          const day = new Date(`${manufacturing}T00:00:00.000Z`);
          day.setUTCDate(day.getUTCDate() + item.shelfLifeInDays);
          expiry = day.toISOString().slice(0, 10);
        }
        if (item.hasExpiryDate && !expiry)
          throw stockError(
            'ACCOUNTING_STOCK_BATCH_EXPIRY_REQUIRED',
            `${item.id} has an expiry date: the row gives no expiry and the item has no shelf life to count it from.`,
            `entries.${index}.expiryDate`,
            { itemCode: item.id },
          );
        if (expiry && expiry < manufacturing)
          throw stockError(
            'ACCOUNTING_STOCK_BATCH_DATES',
            'The expiry date is before the date of manufacture.',
            `entries.${index}.expiryDate`,
            { manufacturingDate: manufacturing, expiryDate: expiry },
          );
        if (
          expiry &&
          expiry < voucher.postingDate &&
          voucher.expired !== 'allow'
        )
          throw stockError(
            'ACCOUNTING_STOCK_BATCH_EXPIRED',
            `Batch ${name} of ${item.id} expired on ${expiry}.`,
            `entries.${index}.expiryDate`,
            {
              itemCode: item.id,
              batchNo: name,
              expiryDate: expiry,
              date: expiry.split('-').reverse().join('/'),
            },
          );
        await knex(BATCH_TABLE).insert({
          id: randomUUID(),
          name,
          item_code: item.id,
          manufacturing_date:
            entry.manufacturingDate ?? (expiry ? manufacturing : null),
          expiry_date: expiry,
          supplier: entry.supplier ?? null,
          unit_cost: entry.incomingRate ?? 0,
          receipt_voucher_type: voucher.voucherType,
          // The number people read (PNK-…), not the row's id: the list and the page of a batch show it as it is.
          receipt_voucher_no: voucher.voucherNumber ?? voucher.voucherId,
          active: true,
          search_text: name,
          created_by_id: voucher.actorId ?? null,
          // Text like the document layer writes it, so the catalog of batches reads and sorts the same column.
          created_at: wallClock(now),
          updated_at: wallClock(now),
        });
      } else if (
        methodOfItem(item, context, voucher.postingDate) ===
          'Specific Identification' &&
        Math.abs(numberOf(found.unit_cost) - (entry.incomingRate ?? 0)) > 1e-6
      )
        throw stockError(
          'ACCOUNTING_STOCK_BATCH_RATE',
          `Batch ${name} of ${item.id} costs ${numberOf(found.unit_cost)}; this receipt is at ${entry.incomingRate ?? 0}.`,
          field,
          {
            itemCode: item.id,
            batchNo: name,
            unitCost: numberOf(found.unit_cost),
            rate: entry.incomingRate ?? 0,
          },
        );
    }
  }

  /**
   * K57b: the serial numbers of the rows (serials.ts). The numbers the system made for a receipt are written back to the line, so the page
   * says what the ledger holds.
   */
  private async registerSerials(
    tx: DatabaseConnection,
    knex: Knex,
    voucher: StockVoucher,
    items: ReadonlyMap<string, ItemInfo>,
  ): Promise<void> {
    if (![...items.values()].some((item) => item.hasSerialNo)) return;
    const resolved = await writeSerialMoves(
      tx,
      knex,
      {
        voucherType: voucher.voucherType,
        voucherId: voucher.voucherId,
        voucherNumber: voucher.voucherNumber ?? null,
        postingDate: voucher.postingDate,
        datetime: instantOf(voucher.postingDate, voucher.postingTime),
        actorId: voucher.actorId ?? null,
      },
      voucher.entries.map((entry, index) => ({
        index,
        itemCode: entry.itemCode,
        warehouse: entry.warehouse,
        actualQty: entry.actualQty,
        incomingRate: entry.incomingRate,
        batchNo: entry.batchNo,
        voucherDetailNo: entry.voucherDetailNo,
        serialNos: entry.serialNos,
        serialsFromIndex: entry.serialsFromIndex ?? entry.incomingRateFromIndex,
      })),
      items,
    );
    if (!voucher.serialLineTable) return;
    for (const [index, names] of resolved) {
      const entry = voucher.entries[index];
      if (entry.serialNos?.length || !entry.voucherDetailNo) continue;
      if (entry.incomingRateFromIndex !== undefined) continue;
      await tx.query
        .updateTable(voucher.serialLineTable)
        .set({ serialNo: serialText(names) })
        .where('id', '=', entry.voucherDetailNo)
        .execute();
    }
  }

  private async warehousesOf(
    knex: Knex,
    ids: readonly string[],
  ): Promise<Map<string, { isGroup: boolean; active: boolean }>> {
    const found = new Map<string, { isGroup: boolean; active: boolean }>();
    for (let at = 0; at < ids.length; at += 500) {
      const rows = await knex('warehouses')
        .whereIn('id', ids.slice(at, at + 500))
        .select('id', 'is_group', 'active');
      for (const row of rows)
        found.set(String(row.id), {
          isGroup: row.is_group === true || row.is_group === 1,
          active: row.active === true || row.active === 1,
        });
    }
    return found;
  }

  /**
   * Writes the rows of a voucher and values them, in the order of k1-loi.md 3.1. Throws `AccountingError` (nothing written) when the
   * period is frozen or closed, an item or a warehouse cannot hold stock, a rate is missing, or the stock would go below zero.
   * The refusal for negative stock lists every place, not the first.
   */
  async post(
    tx: DatabaseConnection,
    given: StockVoucher,
  ): Promise<WrittenRow[]> {
    if (!given.entries.length)
      throw stockError(
        'ACCOUNTING_STOCK_EMPTY',
        'A stock voucher has no entries.',
        'entries',
      );
    const knex = await tx.client<Knex>();
    const context = await readStockContext(tx);
    const codes = [...new Set(given.entries.map((entry) => entry.itemCode))];
    const items = await this.itemsOf(knex, codes);
    const voucher = given;
    await this.assertOpen(knex, context, voucher);
    const warehouses = await this.warehousesOf(knex, [
      ...new Set(voucher.entries.map((entry) => entry.warehouse)),
    ]);
    voucher.entries.forEach((entry, index) => {
      const item = items.get(entry.itemCode);
      const field = `entries.${index}`;
      if (!item)
        throw stockError(
          'ACCOUNTING_STOCK_UNKNOWN_ITEM',
          `Item ${entry.itemCode} does not exist.`,
          `${field}.itemCode`,
        );
      if (!item.isStockItem)
        throw stockError(
          'ACCOUNTING_STOCK_NOT_STOCK_ITEM',
          `Item ${entry.itemCode} is not kept in stock.`,
          `${field}.itemCode`,
        );
      if (item.hasVariants)
        throw stockError(
          'ACCOUNTING_STOCK_ITEM_TEMPLATE',
          `Item ${entry.itemCode} is a template with variants and cannot have stock.`,
          `${field}.itemCode`,
        );
      if (item.endOfLife && item.endOfLife < voucher.postingDate)
        throw stockError(
          'ACCOUNTING_STOCK_ITEM_EXPIRED',
          `Item ${entry.itemCode} passed its end of life on ${item.endOfLife}.`,
          `${field}.itemCode`,
        );
      const warehouse = warehouses.get(entry.warehouse);
      if (!warehouse)
        throw stockError(
          'ACCOUNTING_STOCK_UNKNOWN_WAREHOUSE',
          `Warehouse ${entry.warehouse} does not exist.`,
          `${field}.warehouse`,
        );
      if (warehouse.isGroup)
        throw stockError(
          'ACCOUNTING_STOCK_WAREHOUSE_GROUP',
          `Warehouse ${entry.warehouse} is a group: stock is kept in a warehouse that is not one.`,
          `${field}.warehouse`,
        );
      if (!entry.actualQty)
        throw stockError(
          'ACCOUNTING_STOCK_QTY_ZERO',
          'The quantity of a stock entry is not zero.',
          `${field}.actualQty`,
        );
      if (entry.incomingRateFromIndex !== undefined) {
        const from = voucher.entries[entry.incomingRateFromIndex];
        if (!from || from.actualQty >= 0 || entry.actualQty <= 0)
          throw stockError(
            'ACCOUNTING_STOCK_QTY_ZERO',
            'The receiving leg of a transfer takes its rate from an issue.',
            `${field}.incomingRateFromIndex`,
          );
      }
    });

    await this.registerBatches(knex, context, voucher, items);
    await this.registerSerials(tx, knex, voucher, items);

    const datetime = instantOf(voucher.postingDate, voucher.postingTime);
    const time =
      voucher.postingTime && /^\d\d:\d\d/u.test(voucher.postingTime)
        ? voucher.postingTime.length === 5
          ? `${voucher.postingTime}:00`
          : voucher.postingTime.slice(0, 8)
        : '00:00:00';
    const pairs = [
      ...new Map(
        voucher.entries.map((entry) => [
          pairKey(entry.itemCode, entry.warehouse),
          {
            item: entry.itemCode,
            warehouse: entry.warehouse,
            uom: items.get(entry.itemCode)?.uom ?? null,
          },
        ]),
      ).values(),
    ];
    const seqs = await lockPairs(tx, pairs);

    // The role that may write before the last row of a pair (`validate_with_last_transaction_posting_time`).
    const backdatedRole = context.settings.backdatedRole;
    if (
      backdatedRole &&
      !(
        voucher.actorId &&
        (await this.deps.holdsRole(voucher.actorId, backdatedRole))
      )
    )
      for (const pair of pairs) {
        const last = await lastLive(knex, pair.item, pair.warehouse);
        if (last && instantOfRow(last) > datetime.getTime())
          throw stockError(
            'ACCOUNTING_STOCK_BACKDATED',
            `The last stock transaction of ${pair.item} in ${pair.warehouse} is later than this one.`,
            'postingDate',
            { itemCode: pair.item, warehouse: pair.warehouse },
          );
      }

    const fiscal = (await knex('fiscal_years')
      .select('id')
      .where('year_start_date', '<=', voucher.postingDate)
      .where('year_end_date', '>=', voucher.postingDate)
      .orderBy('year_start_date', 'desc')
      .first()) as { id?: string } | undefined;
    const createdAt = this.now();

    // The rows, numbered under the lock of their pair.
    interface Planned {
      readonly entry: StockEntryDraft;
      readonly index: number;
      readonly id: string;
      seq: number;
    }
    const planned: Planned[] = voucher.entries.map((entry, index) => ({
      entry,
      index,
      id: randomUUID(),
      seq: 0,
    }));
    const counters = new Map(seqs);
    for (const row of planned) {
      const key = pairKey(row.entry.itemCode, row.entry.warehouse);
      const next = (counters.get(key) ?? 0) + 1;
      counters.set(key, next);
      row.seq = next;
    }
    const dependants = new Set(
      planned
        .map((row) => row.entry.incomingRateFromIndex)
        .filter((index): index is number => index !== undefined),
    );
    const rowsToInsert = planned.map((row) => ({
      id: row.id,
      item_code: row.entry.itemCode,
      warehouse: row.entry.warehouse,
      posting_date: voucher.postingDate,
      posting_time: time,
      posting_datetime: datetime,
      voucher_type: voucher.voucherType,
      voucher_no: voucher.voucherId,
      voucher_number: voucher.voucherNumber ?? null,
      voucher_detail_no: row.entry.voucherDetailNo ?? null,
      actual_qty: row.entry.actualQty,
      incoming_rate:
        row.entry.actualQty > 0 ? (row.entry.incomingRate ?? 0) : 0,
      outgoing_rate:
        row.entry.actualQty < 0 ? (row.entry.outgoingRate ?? 0) : 0,
      stock_uom: items.get(row.entry.itemCode)?.uom ?? null,
      qty_after_transaction: 0,
      valuation_rate: 0,
      stock_value: 0,
      stock_value_difference: 0,
      project: row.entry.project ?? null,
      fiscal_year: fiscal?.id ?? null,
      is_cancelled: false,
      recalculate_rate: row.entry.incomingRateFromIndex !== undefined,
      dependant_sle_voucher_detail_no: dependants.has(row.index)
        ? (row.entry.voucherDetailNo ?? null)
        : null,
      is_adjustment_entry: row.entry.isAdjustmentEntry ?? false,
      return_against_detail_no: row.entry.returnAgainstDetailNo ?? null,
      batch_no: items.get(row.entry.itemCode)?.hasBatchNo
        ? (row.entry.batchNo?.trim() ?? null)
        : null,
      has_batch_no: items.get(row.entry.itemCode)?.hasBatchNo ?? false,
      seq: row.seq,
      created_at: createdAt,
    }));
    for (let at = 0; at < rowsToInsert.length; at += 200)
      await knex(LEDGER_TABLE).insert(rowsToInsert.slice(at, at + 200));

    // Value the rows pair by pair: the pairs that feed a transfer's receipt first.
    const byPair = new Map<string, Planned[]>();
    for (const row of planned) {
      const key = pairKey(row.entry.itemCode, row.entry.warehouse);
      byPair.set(key, [...(byPair.get(key) ?? []), row]);
    }
    const isReceivingLeg = (list: readonly Planned[]): boolean =>
      list.some((row) => row.entry.incomingRateFromIndex !== undefined);
    const order = [...byPair.entries()].sort(
      (a, b) => Number(isReceivingLeg(a[1])) - Number(isReceivingLeg(b[1])),
    );
    const issueRates = new Map<number, number>();
    const incomingOverride = new Map<string, number>();
    const issuePieces = new Map<number, LayerPiece[]>();
    const incomingPieces = new Map<string, LayerPiece[]>();
    const written: WrittenRow[] = [];
    const shortages: Shortage[] = [];
    const repost: { item: string; warehouse: string }[] = [];
    for (const [, list] of order) {
      const first = list[0].entry;
      const item = items.get(first.itemCode) as ItemInfo;
      for (const row of list) {
        if (row.entry.incomingRateFromIndex !== undefined) {
          const rate = issueRates.get(row.entry.incomingRateFromIndex);
          if (rate !== undefined) incomingOverride.set(row.id, rate);
          const pieces = issuePieces.get(row.entry.incomingRateFromIndex);
          if (pieces) incomingPieces.set(row.id, pieces);
        }
      }
      const key: RowKey = { postingDatetime: datetime, seq: list[0].seq };
      const previous = await previousLive(
        knex,
        first.itemCode,
        first.warehouse,
        key,
      );
      const rows = (
        await knex(LEDGER_TABLE).whereIn(
          'id',
          list.map((row) => row.id),
        )
      ).map((row) => sleRowOf(row as Record<string, unknown>));
      rows.sort((a, b) => a.seq - b.seq);
      const valued = await valueRows(
        knex,
        context,
        item,
        first.warehouse,
        stateOf(previous),
        rows,
        {
          allowNegative:
            voucher.allowNegativeStock === true ||
            context.settings.allowNegativeStock ||
            item.allowNegativeStock,
          allowZeroRate: voucher.allowZeroRate === true,
          incomingOverride,
          incomingPieces,
        },
      );
      if (valued.shortages.length) {
        const have = previous?.qtyAfterTransaction ?? 0;
        const need = -rows.reduce(
          (sum, row) => sum + Math.min(row.actualQty, 0),
          0,
        );
        shortages.push(
          ...valued.shortages.map((shortage) => ({ ...shortage, have, need })),
        );
      }
      let delta = 0;
      for (const update of valued.updates) {
        const values: Record<string, unknown> = { ...update.values };
        if (update.row.recalculateRate && incomingOverride.has(update.row.id))
          values.incoming_rate = incomingOverride.get(update.row.id);
        await knex(LEDGER_TABLE).where('id', update.id).update(values);
        const planRow = list.find(
          (candidate) => candidate.id === update.id,
        ) as Planned;
        const rate =
          update.row.actualQty < 0
            ? Math.abs(
                Number(values.stock_value_difference) / update.row.actualQty,
              )
            : 0;
        if (update.row.actualQty < 0) {
          issueRates.set(planRow.index, rate);
          issuePieces.set(
            planRow.index,
            piecesOf(values.consumed_layers as string | null),
          );
        }
        delta += update.row.actualQty;
        written.push({
          id: update.id,
          itemCode: update.row.itemCode,
          warehouse: update.row.warehouse,
          voucherDetailNo: update.row.voucherDetailNo,
          batchNo: update.row.batchNo ?? null,
          actualQty: update.row.actualQty,
          stockValueDifference: Number(values.stock_value_difference),
          valuationRate: Number(values.valuation_rate),
          qtyAfterTransaction: Number(values.qty_after_transaction),
        });
      }
      // Rows already written after this voucher (a back-dated voucher): their quantity moves by what this one added, and their
      // value is put right by a queued order. Going below zero there is refused like going below zero here.
      const lastKey: RowKey = {
        postingDatetime: datetime,
        seq: list[list.length - 1].seq,
      };
      const later = knex(LEDGER_TABLE)
        .where({
          item_code: first.itemCode,
          warehouse: first.warehouse,
          is_cancelled: false,
        })
        .andWhere((q) => after(lastKey)(q));
      const laterCount = (await later.clone().count({ n: 'id' }).first()) as
        { n: unknown } | undefined;
      if (numberOf(laterCount?.n) > 0) {
        await knex(LEDGER_TABLE)
          .where({
            item_code: first.itemCode,
            warehouse: first.warehouse,
            is_cancelled: false,
          })
          .andWhere((q) => after(lastKey)(q))
          .update({
            qty_after_transaction: knex.raw('qty_after_transaction + ?', [
              delta,
            ]),
          });
        const low = (await knex(LEDGER_TABLE)
          .where({
            item_code: first.itemCode,
            warehouse: first.warehouse,
            is_cancelled: false,
          })
          .andWhere((q) => after(lastKey)(q))
          .andWhere('qty_after_transaction', '<', -0.0001)
          .orderBy('posting_datetime')
          .orderBy('seq')
          .first()) as Record<string, unknown> | undefined;
        if (
          low &&
          !(
            voucher.allowNegativeStock === true ||
            context.settings.allowNegativeStock ||
            item.allowNegativeStock
          )
        ) {
          const row = sleRowOf(low);
          shortages.push({
            itemCode: row.itemCode,
            warehouse: row.warehouse,
            postingDate: row.postingDate,
            postingTime: row.postingTime,
            shortBy: -row.qtyAfterTransaction,
            voucherType: row.voucherType,
            voucherNo: row.voucherNo,
          });
        }
        repost.push({ item: first.itemCode, warehouse: first.warehouse });
      }
      await refreshBin(
        knex,
        first.itemCode,
        first.warehouse,
        counters.get(pairKey(first.itemCode, first.warehouse)),
      );
      if (item.hasBatchNo)
        await refreshBatchBins(knex, first.itemCode, first.warehouse);
    }
    if (shortages.length) throw await shortageError(knex, shortages);
    for (const pair of repost)
      await enqueueRepost(tx, {
        itemCode: pair.item,
        warehouse: pair.warehouse,
        from: { postingDatetime: datetime, seq: 0 },
        reason: 'Back-dated',
        actorId: voucher.actorId ?? null,
      });
    // The issue legs of a transfer tell the receiving legs after them if a later repost changes the issue's value (3.2): the flag
    // `dependantSleVoucherDetailNo` is already on the issue rows.
    return written;
  }

  /**
   * Cancels the live rows of a voucher: they stay in the book, marked cancelled, with a row of opposite quantity beside each (ERPNext
   * `make_sl_entries` with `is_cancelled`), the quantity of the rows after them is put right and their value is queued for a repost.
   * Refused when the voucher itself is waiting to be valued again (`validate_cancellation`), or the period is frozen or closed.
   */
  async cancel(
    tx: DatabaseConnection,
    ref: {
      readonly voucherType: string;
      readonly voucherId: string;
      readonly actorId?: string | null;
      readonly allowNegativeStock?: boolean;
    },
  ): Promise<number> {
    const knex = await tx.client<Knex>();
    const context = await readStockContext(tx);
    const rows = (
      (await knex(LEDGER_TABLE)
        .where({
          voucher_type: ref.voucherType,
          voucher_no: ref.voucherId,
          is_cancelled: false,
        })
        .orderBy('posting_datetime')
        .orderBy('seq')) as Record<string, unknown>[]
    ).map(sleRowOf);
    if (!rows.length) return 0;
    await this.assertOpen(knex, context, {
      postingDate: rows[0].postingDate,
      actorId: ref.actorId ?? null,
    });
    const pending = await knex(REPOST_TABLE)
      .where({ voucher_type: ref.voucherType, voucher_no: ref.voucherId })
      .whereIn('status', ['Queued', 'In Progress'])
      .first('id');
    if (pending)
      throw stockError(
        'ACCOUNTING_STOCK_REPOST_PENDING',
        'This voucher is waiting to be valued again; cancel it after that.',
        'voucherId',
      );
    const pairs = [
      ...new Map(
        rows.map((row) => [
          pairKey(row.itemCode, row.warehouse),
          { item: row.itemCode, warehouse: row.warehouse },
        ]),
      ).values(),
    ];
    const seqs = await lockPairs(tx, pairs);
    const counters = new Map(seqs);
    const createdAt = this.now();
    const items = await this.itemsOf(knex, [
      ...new Set(rows.map((row) => row.itemCode)),
    ]);
    const shortages: Shortage[] = [];
    for (const pair of pairs) {
      const mine = rows.filter(
        (row) => row.itemCode === pair.item && row.warehouse === pair.warehouse,
      );
      const item = items.get(pair.item);
      let counter = counters.get(pairKey(pair.item, pair.warehouse)) ?? 0;
      await knex(LEDGER_TABLE)
        .whereIn(
          'id',
          mine.map((row) => row.id),
        )
        .update({ is_cancelled: true });
      const mirrors = mine.map((row) => {
        counter += 1;
        return {
          id: randomUUID(),
          item_code: row.itemCode,
          warehouse: row.warehouse,
          posting_date: row.postingDate,
          posting_time: row.postingTime,
          posting_datetime: row.postingDatetime,
          voucher_type: row.voucherType,
          voucher_no: row.voucherNo,
          voucher_number: row.voucherNumber,
          voucher_detail_no: row.voucherDetailNo,
          actual_qty: -row.actualQty,
          incoming_rate: 0,
          outgoing_rate: 0,
          qty_after_transaction: 0,
          valuation_rate: row.valuationRate,
          stock_value: 0,
          stock_value_difference: -row.stockValueDifference,
          is_cancelled: true,
          valuation_method: row.valuationMethod,
          batch_no: row.batchNo,
          has_batch_no: row.batchNo !== null,
          value_adjustment:
            row.valueAdjustment === null ? null : -row.valueAdjustment,
          source_sle_id: row.sourceSleId,
          seq: counter,
          created_at: createdAt,
        };
      });
      await knex(LEDGER_TABLE).insert(mirrors);
      let anyLater = false;
      for (const row of mine) {
        const key: RowKey = {
          postingDatetime: row.postingDatetime,
          seq: row.seq,
        };
        const query = () =>
          knex(LEDGER_TABLE)
            .where({
              item_code: pair.item,
              warehouse: pair.warehouse,
              is_cancelled: false,
            })
            .andWhere((q) => after(key)(q));
        const count = (await query().count({ n: 'id' }).first()) as
          { n: unknown } | undefined;
        if (numberOf(count?.n) > 0) {
          anyLater = true;
          await query().update({
            qty_after_transaction: knex.raw('qty_after_transaction - ?', [
              row.actualQty,
            ]),
          });
        }
      }
      if (anyLater) {
        const first = mine[0];
        // A cancellation of value alone moves no quantity: it cannot take the stock below zero.
        const moves = mine.some((row) => row.actualQty !== 0);
        const low = (await knex(LEDGER_TABLE)
          .where({
            item_code: pair.item,
            warehouse: pair.warehouse,
            is_cancelled: false,
          })
          .andWhere('qty_after_transaction', '<', -0.0001)
          .orderBy('posting_datetime')
          .orderBy('seq')
          .first()) as Record<string, unknown> | undefined;
        if (
          moves &&
          low &&
          !(
            ref.allowNegativeStock === true ||
            context.settings.allowNegativeStock ||
            item?.allowNegativeStock
          )
        ) {
          const found = sleRowOf(low);
          shortages.push({
            itemCode: found.itemCode,
            warehouse: found.warehouse,
            postingDate: found.postingDate,
            postingTime: found.postingTime,
            shortBy: -found.qtyAfterTransaction,
            voucherType: found.voucherType,
            voucherNo: found.voucherNo,
          });
        }
        await enqueueRepost(tx, {
          itemCode: pair.item,
          warehouse: pair.warehouse,
          from: { postingDatetime: first.postingDatetime, seq: 0 },
          reason: 'Cancelled',
          actorId: ref.actorId ?? null,
        });
      }
      await refreshBin(knex, pair.item, pair.warehouse, counter);
      if (item?.hasBatchNo)
        await refreshBatchBins(knex, pair.item, pair.warehouse);
    }
    if (shortages.length) throw await shortageError(knex, shortages);
    await this.moveBatchCosts(knex, context, rows, -1);
    await cancelSerialMoves(knex, ref);
    return rows.length;
  }

  /**
   * Specific Identification prices a receipt into a batch at `batches.unitCost`: a change of value moves it by the amount over the
   * quantity the batch held then (`sign` -1 takes it back on a cancellation).
   */
  private async moveBatchCosts(
    knex: Knex,
    context: StockContext,
    rows: readonly Pick<
      SleRow,
      | 'itemCode'
      | 'batchNo'
      | 'valueAdjustment'
      | 'actualQty'
      | 'postingDate'
      | 'postingDatetime'
    >[],
    sign: 1 | -1,
  ): Promise<void> {
    const moved = new Map<
      string,
      { row: (typeof rows)[number]; sum: number }
    >();
    for (const row of rows) {
      if (!row.batchNo || !isValueRow(row)) continue;
      const key = pairKey(row.itemCode, row.batchNo);
      const found = moved.get(key) ?? { row, sum: 0 };
      found.sum += row.valueAdjustment as number;
      moved.set(key, found);
    }
    if (!moved.size) return;
    const items = await this.itemsOf(knex, [
      ...new Set([...moved.values()].map(({ row }) => row.itemCode)),
    ]);
    for (const { row, sum } of moved.values()) {
      const item = items.get(row.itemCode);
      if (
        !item ||
        methodOfItem(item, context, row.postingDate) !==
          'Specific Identification'
      )
        continue;
      const held = (await knex(LEDGER_TABLE)
        .where({
          item_code: row.itemCode,
          batch_no: row.batchNo,
          is_cancelled: false,
        })
        .where('posting_datetime', '<=', row.postingDatetime as Date)
        .sum({ qty: 'actual_qty' })
        .first()) as { qty: unknown } | undefined;
      const qty = numberOf(held?.qty);
      if (!(qty > 0)) continue;
      await knex(BATCH_TABLE)
        .where({ item_code: row.itemCode, name: row.batchNo as string })
        .update({
          unit_cost: knex.raw('unit_cost + ?', [(sign * sum) / qty]),
        });
    }
  }

  /**
   * Writes rows that change the value of stock and move no quantity (docs/design/mua-hang-fields/dot-2-hoa-don-va-tra-tien.md 4.2),
   * at the instant of the voucher that changes it. Same gates as `post`: frozen and closed periods, the back-dated role, the lock of
   * the pair; later rows are queued to be valued again. `cancel` takes them back. Use `spreadValueChange` (`spread.ts`) to work out
   * where the amount goes: it also says what belongs to goods already gone, which no ledger row holds.
   */
  async postValueAdjustment(
    tx: DatabaseConnection,
    voucher: ValueVoucher,
  ): Promise<WrittenRow[]> {
    const entries = voucher.entries.filter((entry) => entry.amount !== 0);
    if (!entries.length) return [];
    const knex = await tx.client<Knex>();
    const context = await readStockContext(tx);
    await this.assertOpen(knex, context, voucher);
    const items = await this.itemsOf(knex, [
      ...new Set(entries.map((entry) => entry.itemCode)),
    ]);
    const warehouses = await this.warehousesOf(knex, [
      ...new Set(entries.map((entry) => entry.warehouse)),
    ]);
    entries.forEach((entry, index) => {
      const field = `entries.${index}`;
      if (!items.get(entry.itemCode)?.isStockItem)
        throw stockError(
          'ACCOUNTING_STOCK_NOT_STOCK_ITEM',
          `Item ${entry.itemCode} is not kept in stock.`,
          `${field}.itemCode`,
        );
      const warehouse = warehouses.get(entry.warehouse);
      if (!warehouse || warehouse.isGroup)
        throw stockError(
          warehouse
            ? 'ACCOUNTING_STOCK_WAREHOUSE_GROUP'
            : 'ACCOUNTING_STOCK_UNKNOWN_WAREHOUSE',
          `Warehouse ${entry.warehouse} cannot hold stock.`,
          `${field}.warehouse`,
        );
    });
    const time = clockOf(voucher.postingTime);
    const datetime = instantOf(voucher.postingDate, time);
    const pairs = [
      ...new Map(
        entries.map((entry) => [
          pairKey(entry.itemCode, entry.warehouse),
          {
            item: entry.itemCode,
            warehouse: entry.warehouse,
            uom: items.get(entry.itemCode)?.uom ?? null,
          },
        ]),
      ).values(),
    ];
    const counters = await lockPairs(tx, pairs);
    const last = await lastLiveOf(knex, pairs);
    const backdatedRole = context.settings.backdatedRole;
    if (
      backdatedRole &&
      !(
        voucher.actorId &&
        (await this.deps.holdsRole(voucher.actorId, backdatedRole))
      )
    )
      for (const pair of pairs) {
        const row = last.get(pairKey(pair.item, pair.warehouse));
        if (row && instantOfRow(row) > datetime.getTime())
          throw stockError(
            'ACCOUNTING_STOCK_BACKDATED',
            `The last stock transaction of ${pair.item} in ${pair.warehouse} is later than this one.`,
            'postingDate',
            { itemCode: pair.item, warehouse: pair.warehouse },
          );
      }
    const fiscal = (await knex('fiscal_years')
      .select('id')
      .where('year_start_date', '<=', voucher.postingDate)
      .where('year_end_date', '>=', voucher.postingDate)
      .orderBy('year_start_date', 'desc')
      .first()) as { id?: string } | undefined;
    const createdAt = this.now();
    // What the pair held at the instant: its last row, or, when rows exist after it, the last one up to it.
    const later = pairs.filter((pair) => {
      const row = last.get(pairKey(pair.item, pair.warehouse));
      return row !== undefined && instantOfRow(row) > datetime.getTime();
    });
    const before = new Map(last);
    for (const pair of later) {
      const key = pairKey(pair.item, pair.warehouse);
      const row = await previousLive(knex, pair.item, pair.warehouse, {
        postingDatetime: datetime,
        seq: Number.MAX_SAFE_INTEGER,
      });
      if (row) before.set(key, row);
      else before.delete(key);
    }
    const written: WrittenRow[] = [];
    const inserts: Record<string, unknown>[] = [];
    const added: SleRow[] = [];
    for (const pair of pairs) {
      const key = pairKey(pair.item, pair.warehouse);
      const item = items.get(pair.item) as ItemInfo;
      let seq = counters.get(key) ?? 0;
      const rows = entries
        .filter((entry) => pairKey(entry.itemCode, entry.warehouse) === key)
        .map((entry) => {
          seq += 1;
          const batchNo = item.hasBatchNo ? (entry.batchNo ?? null) : null;
          return sleRowOf({
            id: randomUUID(),
            item_code: entry.itemCode,
            warehouse: entry.warehouse,
            posting_date: voucher.postingDate,
            posting_time: time,
            posting_datetime: datetime,
            voucher_type: voucher.voucherType,
            voucher_no: voucher.voucherId,
            voucher_number: voucher.voucherNumber ?? null,
            voucher_detail_no: entry.voucherDetailNo ?? null,
            actual_qty: 0,
            value_adjustment: entry.amount,
            source_sle_id: entry.sourceSleId ?? null,
            batch_no: batchNo,
            seq,
          });
        });
      const valued = await valueRows(
        knex,
        context,
        item,
        pair.warehouse,
        stateOf(before.get(key)),
        rows,
        { allowNegative: true, allowZeroRate: true },
      );
      for (const { row, values } of valued.updates) {
        inserts.push({
          id: row.id,
          item_code: row.itemCode,
          warehouse: row.warehouse,
          posting_date: voucher.postingDate,
          posting_time: time,
          posting_datetime: datetime,
          voucher_type: voucher.voucherType,
          voucher_no: voucher.voucherId,
          voucher_number: voucher.voucherNumber ?? null,
          voucher_detail_no: row.voucherDetailNo,
          actual_qty: 0,
          outgoing_rate: 0,
          stock_uom: item.uom,
          project: null,
          fiscal_year: fiscal?.id ?? null,
          is_cancelled: false,
          recalculate_rate: false,
          is_adjustment_entry: true,
          batch_no: row.batchNo,
          has_batch_no: row.batchNo !== null,
          value_adjustment: row.valueAdjustment,
          source_sle_id: row.sourceSleId,
          seq: row.seq,
          created_at: createdAt,
          ...values,
        });
        added.push(row);
        written.push({
          id: row.id,
          itemCode: row.itemCode,
          warehouse: row.warehouse,
          voucherDetailNo: row.voucherDetailNo,
          batchNo: row.batchNo,
          actualQty: 0,
          stockValueDifference: Number(values.stock_value_difference),
          valuationRate: Number(values.valuation_rate),
          qtyAfterTransaction: Number(values.qty_after_transaction),
        });
      }
      counters.set(key, seq);
    }
    for (let at = 0; at < inserts.length; at += 200)
      await knex(LEDGER_TABLE).insert(inserts.slice(at, at + 200));
    await this.moveBatchCosts(knex, context, added, 1);
    for (const pair of pairs) {
      const key = pairKey(pair.item, pair.warehouse);
      await refreshBin(knex, pair.item, pair.warehouse, counters.get(key));
      if (items.get(pair.item)?.hasBatchNo)
        await refreshBatchBins(knex, pair.item, pair.warehouse);
    }
    for (const pair of later)
      await enqueueRepost(tx, {
        itemCode: pair.item,
        warehouse: pair.warehouse,
        from: { postingDatetime: datetime, seq: 0 },
        reason: 'Value adjustment',
        actorId: voucher.actorId ?? null,
      });
    return written;
  }
}

/** `HH:mm:ss` of a posting time as written; midnight when it is none. */
export const clockOf = (time: string | null | undefined): string =>
  time && /^\d\d:\d\d/u.test(time)
    ? time.length === 5
      ? `${time}:00`
      : time.slice(0, 8)
    : '00:00:00';

/** The last live row of each pair, in one statement (each branch uses the index of the pair). */
export async function lastLiveOf(
  knex: Knex,
  pairs: readonly { readonly item: string; readonly warehouse: string }[],
  upTo?: Date,
): Promise<Map<string, SleRow>> {
  const found = new Map<string, SleRow>();
  for (let at = 0; at < pairs.length; at += 100) {
    const branches = pairs.slice(at, at + 100).map((pair, index) => {
      const query = knex(LEDGER_TABLE)
        .where({
          item_code: pair.item,
          warehouse: pair.warehouse,
          is_cancelled: false,
        })
        .orderBy('posting_datetime', 'desc')
        .orderBy('seq', 'desc')
        .limit(1);
      if (upTo) void query.where('posting_datetime', '<=', upTo);
      return knex.select('*').from(query.as(`p${index}`));
    });
    const [first, ...rest] = branches;
    const rows = (await (rest.length ? first.unionAll(rest) : first)) as Record<
      string,
      unknown
    >[];
    for (const raw of rows) {
      const row = sleRowOf(raw);
      found.set(pairKey(row.itemCode, row.warehouse), row);
    }
  }
  return found;
}

/** The instant of a row as a number, however the dialect hands the datetime back (a `Date`, a number of milliseconds, or text). */
export function instantOfRow(row: {
  readonly postingDatetime: unknown;
}): number {
  const value = row.postingDatetime;
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value;
  // SQLite can hand a stored instant back as the digits of its milliseconds.
  const text = String(value);
  const parsed = /^\d+(\.\d+)?$/u.test(text)
    ? Number(text)
    : new Date(text).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
}

export interface RepostRequest {
  readonly itemCode: string;
  readonly warehouse: string;
  readonly from: RowKey;
  readonly reason: string;
  readonly actorId?: string | null;
}

/**
 * Queues a repost order for a pair from a point in time. One waiting order per pair (`dedupeKey` is unique while an order is
 * `Queued`): a second request moves the start of the waiting order earlier when it is, and makes none (ERPNext `deduplicate_similar_repost`).
 * The order is run by `RepostService` after the transaction commits, by any process.
 */
export async function enqueueRepost(
  tx: DatabaseConnection,
  request: RepostRequest,
): Promise<void> {
  const knex = await tx.client<Knex>();
  const instant =
    request.from.postingDatetime instanceof Date
      ? request.from.postingDatetime
      : new Date(
          instantOfRow({ postingDatetime: request.from.postingDatetime }),
        );
  const date = instant.toISOString().slice(0, 10);
  const time = instant.toISOString().slice(11, 19);
  const key = `${request.itemCode}|${request.warehouse}`;
  const existing = (await knex(REPOST_TABLE)
    .where({ dedupe_key: key })
    .first()) as Record<string, unknown> | undefined;
  const now = new Date();
  if (existing) {
    const current = `${dateText(existing.posting_date)} ${String(existing.posting_time ?? '00:00:00')}`;
    if (`${date} ${time}` < current)
      await knex(REPOST_TABLE)
        .where({ id: existing.id as string })
        .update({ posting_date: date, posting_time: time, updated_at: now });
    return;
  }
  await knex(REPOST_TABLE).insert({
    id: randomUUID(),
    based_on: 'Item and Warehouse',
    item_code: request.itemCode,
    warehouse: request.warehouse,
    posting_date: date,
    posting_time: time,
    status: 'Queued',
    allow_negative_stock: true,
    dedupe_key: key,
    reason: request.reason,
    created_by_id: request.actorId ?? null,
    created_at: now,
    updated_at: now,
  });
  repostHook?.(tx);
}

/** Called in the transaction that queued an order, so the service can wake a worker once it commits. */
let repostHook: ((tx: DatabaseConnection) => void) | undefined;
export function onRepostQueued(
  hook: ((tx: DatabaseConnection) => void) | undefined,
): void {
  repostHook = hook;
}

export const stockLedgerServiceToken: ServiceToken<StockLedgerService> =
  createServiceToken<StockLedgerService>('erp2.stockLedger');

export { flt };
