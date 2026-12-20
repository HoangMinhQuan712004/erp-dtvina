/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-misused-promises, @typescript-eslint/no-base-to-string --
   The stock core reads the ledger with raw knex (FOR UPDATE, ON CONFLICT, keyset paging, which the typed query builder cannot say); knex rows are
   untyped, so each value is narrowed where it is read (`numberOf`, `dateText`, `String`). */
import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { companyToday } from '../accounting/company-today.js';
import { numberOf } from '../accounting/posting-math.js';
import { readSettings } from '../accounting/settings.js';
import { dateText } from '../accounting/records.js';
import { readStockContext } from './context.js';
import { rewriteStockGl } from './gl.js';
import {
  LEDGER_TABLE,
  REPOST_TABLE,
  changed,
  enqueueRepost,
  instantOf,
  instantOfRow,
  lockPairs,
  piecesOf,
  previousLive,
  refreshBatchBins,
  refreshBin,
  sleRowOf,
  stateOf,
  valueRows,
  type ItemInfo,
  type RowKey,
  type SleRow,
} from './ledger.js';
import type { LayerPiece } from './strategy.js';

/**
 * Valuing the ledger again (`Repost Item Valuation`; docs/design/kho-fields/k1-loi.md 4). A voucher dated before rows that exist, a
 * cancellation, a changed receipt: each leaves the value of the rows after it wrong and queues an order for the pair. An order is run
 * in the background, by whichever process claims it first, in two steps:
 *
 * 1. the ledger: the live rows of the pair after the start, in chunks of `CHUNK` rows keyed by `(postingDatetime, seq)`, each chunk in a
 *    transaction of its own that locks the bin of the pair, reads the row before it and values the chunk. The cursor of the order
 *    (`cursor*`) moves with each chunk, so a run that stops (a process that dies, a deploy) is taken again from there. A voucher that
 *    writes between two chunks queues its own order, which meets its rows in the next pass;
 * 2. the general ledger: the vouchers of the pair from the start, in batches of `GL_BATCH`, each compared with its entries and rewritten
 *    when they differ (`gl_reposting_index` is how far it got).
 *
 * The claim is one UPDATE (`Queued` to `In Progress` where it is still `Queued`), so with two processes an order is run once; an order
 * `In Progress` that has not moved for `STUCK_MS` goes back to `Queued` and continues from its cursor.
 */

export const CHUNK = 1000;
export const GL_BATCH = 100;
export const STUCK_MS = 15 * 60 * 1000;

const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export interface RepostDeps {
  readonly database: () => DatabaseConnection;
  readonly now?: () => Date;
  /** Tells the people of the role that an order failed (`notify_reposting_error_to_role`); it is the outbox in the application. */
  readonly onFailed?: (order: {
    id: string;
    itemCode: string | null;
    warehouse: string | null;
    error: string;
  }) => Promise<void>;
}

export interface RepostOrder {
  readonly id: string;
  readonly basedOn: string;
  readonly itemCode: string | null;
  readonly warehouse: string | null;
  readonly postingDate: string;
  readonly postingTime: string;
  readonly voucherType: string | null;
  readonly voucherNo: string | null;
  readonly allowNegativeStock: boolean;
  readonly allowZeroRate: boolean;
  readonly cursorPostingDatetime: unknown;
  readonly cursorSeq: number | null;
  readonly glRepostingIndex: number;
}

const orderOf = (row: Record<string, unknown>): RepostOrder => ({
  id: String(row.id),
  basedOn: String(row.based_on),
  itemCode: (row.item_code as string | null) ?? null,
  warehouse: (row.warehouse as string | null) ?? null,
  postingDate: dateText(row.posting_date) ?? '',
  postingTime: String(row.posting_time ?? '00:00:00'),
  voucherType: (row.voucher_type as string | null) ?? null,
  voucherNo: (row.voucher_no as string | null) ?? null,
  allowNegativeStock:
    row.allow_negative_stock === true || row.allow_negative_stock === 1,
  allowZeroRate: row.allow_zero_rate === true || row.allow_zero_rate === 1,
  cursorPostingDatetime: row.cursor_posting_datetime ?? null,
  cursorSeq:
    row.cursor_seq === null || row.cursor_seq === undefined
      ? null
      : Number(row.cursor_seq),
  glRepostingIndex: numberOf(row.gl_reposting_index),
});

/** Whether the orders may run now (`in_configured_timeslot`, repost_item_valuation.py 1024): outside the window they wait. */
export function inTimeslot(
  settings: {
    readonly limitRepostingTimeslot: boolean;
    readonly startTime: string | null;
    readonly endTime: string | null;
    readonly limitsDontApplyOn: string | null;
  },
  now: Date,
): boolean {
  if (
    !settings.limitRepostingTimeslot ||
    !settings.startTime ||
    !settings.endTime
  )
    return true;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: string): string =>
    parts.find((part) => part.type === type)?.value ?? '';
  if (
    settings.limitsDontApplyOn &&
    get('weekday') === settings.limitsDontApplyOn
  )
    return true;
  const time = `${get('hour')}:${get('minute')}:${get('second')}`;
  const start =
    settings.startTime.length === 5
      ? `${settings.startTime}:00`
      : settings.startTime;
  const end =
    settings.endTime.length === 5 ? `${settings.endTime}:00` : settings.endTime;
  return start <= end
    ? time >= start && time <= end
    : time >= start || time <= end;
}

export class RepostService {
  constructor(private readonly deps: RepostDeps) {}

  private get connection(): DatabaseConnection {
    return this.deps.database();
  }

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  /** Orders that have been `In Progress` too long go back to the queue and continue from their cursor. */
  async recoverStuck(): Promise<number> {
    const knex = await this.connection.client<Knex>();
    const limit = new Date(this.now().getTime() - STUCK_MS);
    return knex(REPOST_TABLE)
      .where('status', 'In Progress')
      .where('updated_at', '<', limit)
      .update({ status: 'Queued', updated_at: this.now() });
  }

  /** Puts a failed order back in the queue; its cursor stays, so it goes on from where it stopped. */
  async restart(id: string): Promise<boolean> {
    const knex = await this.connection.client<Knex>();
    const done = await knex(REPOST_TABLE)
      .where({ id })
      .whereIn('status', ['Failed', 'Cancelled', 'Skipped'])
      .update({ status: 'Queued', error_log: null, updated_at: this.now() });
    return done > 0;
  }

  /** Runs the orders that wait, oldest first, up to `max`. Returns how many it ran. Safe to call from any number of processes. */
  async runPending(max = 20): Promise<number> {
    await this.recoverStuck();
    const knex = await this.connection.client<Knex>();
    const row = (await knex('stock_reposting_settings')
      .where('id', 'main')
      .first()) as Record<string, unknown> | undefined;
    const open = inTimeslot(
      {
        limitRepostingTimeslot:
          row?.limit_reposting_timeslot === true ||
          row?.limit_reposting_timeslot === 1,
        startTime: (row?.start_time as string | null) ?? null,
        endTime: (row?.end_time as string | null) ?? null,
        limitsDontApplyOn: (row?.limits_dont_apply_on as string | null) ?? null,
      },
      this.now(),
    );
    if (!open) return 0;
    let ran = 0;
    while (ran < max) {
      const order = await this.claim();
      if (!order) break;
      await this.run(order);
      ran += 1;
    }
    return ran;
  }

  /** Takes the oldest waiting order, or none; one UPDATE decides which process has it. */
  async claim(): Promise<RepostOrder | undefined> {
    const knex = await this.connection.client<Knex>();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const candidate = await knex(REPOST_TABLE)
        .where('status', 'Queued')
        .orderBy('created_at')
        .orderBy('id')
        .first('id');
      if (!candidate) return undefined;
      const won = await knex(REPOST_TABLE)
        .where({ id: candidate.id, status: 'Queued' })
        .update({
          status: 'In Progress',
          dedupe_key: null,
          updated_at: this.now(),
        });
      if (won) {
        const row = (await knex(REPOST_TABLE)
          .where('id', candidate.id)
          .first()) as Record<string, unknown>;
        return orderOf(row);
      }
    }
    return undefined;
  }

  /** Runs one claimed order to the end, or marks it `Failed` with the reason (a lock that timed out puts it back in the queue). */
  async run(order: RepostOrder): Promise<void> {
    const knex = await this.connection.client<Knex>();
    try {
      if (order.basedOn === 'Transaction') await this.expandTransaction(order);
      else {
        await this.repostLedger(order);
        await this.repostGl(order);
      }
      await knex(REPOST_TABLE)
        .where('id', order.id)
        .update({ status: 'Completed', updated_at: this.now() });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const transient =
        /deadlock|lock timeout|could not serialize|SQLITE_BUSY/iu.test(message);
      if (transient) {
        await knex(REPOST_TABLE)
          .where('id', order.id)
          .update({ status: 'Queued', updated_at: this.now() });
        return;
      }
      await knex(REPOST_TABLE)
        .where('id', order.id)
        .update({
          status: 'Failed',
          error_log: message.slice(0, 4000),
          updated_at: this.now(),
        });
      await this.deps.onFailed?.({
        id: order.id,
        itemCode: order.itemCode,
        warehouse: order.warehouse,
        error: message,
      });
    }
  }

  /**
   * Values a pair again from a day and waits for it: for a caller that goes on only when the figures are settled (the close of the price
   * of a period). The order is made `In Progress` for this caller, so no sweep takes it. Throws the order's error when it fails.
   */
  async runNow(
    itemCode: string,
    warehouse: string,
    from: string,
    reason: string,
  ): Promise<void> {
    const knex = await this.connection.client<Knex>();
    const id = randomUUID();
    const now = this.now();
    await knex(REPOST_TABLE).insert({
      id,
      based_on: 'Item and Warehouse',
      item_code: itemCode,
      warehouse,
      posting_date: from,
      posting_time: '00:00:00',
      status: 'In Progress',
      allow_negative_stock: true,
      dedupe_key: null,
      reason,
      created_at: now,
      updated_at: now,
    });
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const row = (await knex(REPOST_TABLE).where('id', id).first()) as Record<
        string,
        unknown
      >;
      await this.run(orderOf(row));
      const done = await knex(REPOST_TABLE)
        .where('id', id)
        .first('status', 'error_log');
      if (done.status === 'Completed') return;
      if (done.status === 'Failed')
        throw new Error(
          String(done.error_log ?? 'The stock could not be valued again.'),
        );
      // A lock that timed out put the order back in the queue: take it again.
      await knex(REPOST_TABLE).where({ id, status: 'Queued' }).update({
        status: 'In Progress',
        dedupe_key: null,
        updated_at: this.now(),
      });
    }
    throw new Error(
      `The stock of ${itemCode} in ${warehouse} could not be valued again.`,
    );
  }

  /** Runs the orders that wait for one item (the receiving legs of a transfer a revaluation queued), until none is left. */
  async runItem(itemCode: string): Promise<void> {
    const knex = await this.connection.client<Knex>();
    for (let turn = 0; turn < 200; turn += 1) {
      const next = await knex(REPOST_TABLE)
        .where({ status: 'Queued', item_code: itemCode })
        .orderBy('created_at')
        .first('id');
      if (!next) return;
      const won = await knex(REPOST_TABLE)
        .where({ id: next.id, status: 'Queued' })
        .update({
          status: 'In Progress',
          dedupe_key: null,
          updated_at: this.now(),
        });
      if (!won) continue;
      const row = (await knex(REPOST_TABLE)
        .where('id', next.id)
        .first()) as Record<string, unknown>;
      await this.run(orderOf(row));
    }
  }

  /** An order of a voucher becomes an order for each pair it touched, from its date. */
  private async expandTransaction(order: RepostOrder): Promise<void> {
    await this.connection.transaction(async (tx) => {
      const knex = await tx.client<Knex>();
      const rows = await knex(LEDGER_TABLE)
        .where({ voucher_type: order.voucherType, voucher_no: order.voucherNo })
        .select('item_code', 'warehouse', 'posting_datetime');
      const first = new Map<string, Record<string, unknown>>();
      for (const row of rows) {
        const key = `${row.item_code}|${row.warehouse}`;
        const current = first.get(key);
        if (
          !current ||
          instantOfRow({ postingDatetime: row.posting_datetime }) <
            instantOfRow({ postingDatetime: current.posting_datetime })
        )
          first.set(key, row);
      }
      for (const row of first.values())
        await enqueueRepost(tx, {
          itemCode: String(row.item_code),
          warehouse: String(row.warehouse),
          from: { postingDatetime: row.posting_datetime, seq: 0 },
          reason: 'Transaction',
        });
    });
  }

  /** Step 1: the rows of the pair, chunk by chunk, each chunk in its own transaction. */
  private async repostLedger(order: RepostOrder): Promise<void> {
    const item = order.itemCode as string;
    const warehouse = order.warehouse as string;
    let cursor: RowKey =
      order.cursorPostingDatetime !== null && order.cursorSeq !== null
        ? { postingDatetime: order.cursorPostingDatetime, seq: order.cursorSeq }
        : {
            postingDatetime: instantOf(order.postingDate, order.postingTime),
            seq: -1,
          };
    for (;;) {
      const next = await this.connection.transaction(async (tx) => {
        const knex = await tx.client<Knex>();
        await lockPairs(tx, [{ item, warehouse }]);
        const rows = (
          (await knex(LEDGER_TABLE)
            .where({ item_code: item, warehouse, is_cancelled: false })
            .andWhere((q) =>
              q
                .where('posting_datetime', '>', cursor.postingDatetime as Date)
                .orWhere((inner) =>
                  inner
                    .where(
                      'posting_datetime',
                      '=',
                      cursor.postingDatetime as Date,
                    )
                    .where('seq', '>', cursor.seq),
                ),
            )
            .orderBy('posting_datetime')
            .orderBy('seq')
            .limit(CHUNK)) as Record<string, unknown>[]
        ).map(sleRowOf);
        if (!rows.length) {
          await refreshBin(knex, item, warehouse);
          if ((await this.itemInfo(knex, item)).hasBatchNo)
            await refreshBatchBins(knex, item, warehouse);
          return null;
        }
        const context = await readStockContext(tx);
        const info = await this.itemInfo(knex, item);
        const previous = await previousLive(knex, item, warehouse, rows[0]);
        const { rates: override, pieces } = await this.receivingRates(
          knex,
          rows,
        );
        const valued = await valueRows(
          knex,
          context,
          info,
          warehouse,
          stateOf(previous),
          rows,
          {
            allowNegative: order.allowNegativeStock,
            allowZeroRate: order.allowZeroRate,
            incomingOverride: override,
            incomingPieces: pieces,
          },
        );
        for (const update of valued.updates) {
          const values: Record<string, unknown> = { ...update.values };
          const rate = override.get(update.id);
          if (rate !== undefined) values.incoming_rate = rate;
          if (rate === undefined && !changed(update.row, values)) continue;
          if (
            rate !== undefined &&
            !changed(update.row, values) &&
            update.row.incomingRate === rate
          )
            continue;
          await knex(LEDGER_TABLE).where('id', update.id).update(values);
          const valueMoved =
            Math.abs(
              Number(values.stock_value_difference) -
                update.row.stockValueDifference,
            ) > 1e-9;
          // The receiving legs after an issue leg follow its value, and the receipt rows its layers came from.
          const layersMoved =
            values.consumed_layers !== undefined &&
            (update.row.consumedLayers ?? null) !== values.consumed_layers;
          if (
            (valueMoved || layersMoved) &&
            update.row.dependantSleVoucherDetailNo
          )
            await this.queueDependants(tx, knex, update.row);
        }
        const last = rows[rows.length - 1];
        const nextCursor: RowKey = {
          postingDatetime: last.postingDatetime,
          seq: last.seq,
        };
        await knex(REPOST_TABLE).where('id', order.id).update({
          cursor_item_code: item,
          cursor_warehouse: warehouse,
          cursor_posting_datetime: last.postingDatetime,
          cursor_seq: last.seq,
          updated_at: this.now(),
        });
        if (rows.length < CHUNK) {
          await refreshBin(knex, item, warehouse);
          if (info.hasBatchNo) await refreshBatchBins(knex, item, warehouse);
        }
        return rows.length < CHUNK ? null : nextCursor;
      });
      if (!next) return;
      cursor = next;
    }
  }

  private async itemInfo(knex: Knex, id: string): Promise<ItemInfo> {
    const row = (await knex('items').where('id', id).first()) as
      Record<string, unknown> | undefined;
    return {
      id,
      active: row?.active === true || row?.active === 1,
      isStockItem: row?.is_stock_item === true || row?.is_stock_item === 1,
      valuationMethod: (row?.valuation_method as string | null) ?? null,
      allowNegativeStock:
        row?.allow_negative_stock === true || row?.allow_negative_stock === 1,
      endOfLife: dateText(row?.end_of_life),
      valuationRate: numberOf(row?.valuation_rate),
      standardPrice: numberOf(row?.standard_price),
      uom: (row?.uom as string | null) ?? null,
      itemGroup: (row?.item_group as string | null) ?? null,
      hasBatchNo: row?.has_batch_no === true || row?.has_batch_no === 1,
      hasVariants: row?.has_variants === true || row?.has_variants === 1,
      hasSerialNo: row?.has_serial_no === true || row?.has_serial_no === 1,
      warrantyPeriod: null,
      hasExpiryDate: row?.has_expiry_date === true || row?.has_expiry_date === 1,
      shelfLifeInDays: null,
    };
  }

  /** The receiving leg of a transfer takes the rate its issue leg now has (k1-loi.md 3.2). */
  private async receivingRates(
    knex: Knex,
    rows: readonly SleRow[],
  ): Promise<{
    rates: Map<string, number>;
    pieces: Map<string, LayerPiece[]>;
  }> {
    const rates = new Map<string, number>();
    const pieces = new Map<string, LayerPiece[]>();
    for (const row of rows) {
      if (!row.recalculateRate || !row.voucherDetailNo) continue;
      const issue = await knex(LEDGER_TABLE)
        .where({
          voucher_type: row.voucherType,
          voucher_no: row.voucherNo,
          voucher_detail_no: row.voucherDetailNo,
          is_cancelled: false,
          recalculate_rate: false,
        })
        .where('actual_qty', '<', 0)
        .first('actual_qty', 'stock_value_difference', 'consumed_layers');
      if (issue?.consumed_layers)
        pieces.set(row.id, piecesOf(String(issue.consumed_layers)));
      if (issue)
        rates.set(
          row.id,
          Math.abs(
            numberOf(issue.stock_value_difference) / numberOf(issue.actual_qty),
          ),
        );
    }
    return { rates, pieces };
  }

  /** An issue leg changed its value: the pair of each receiving leg after it is valued again from this row. */
  private async queueDependants(
    tx: DatabaseConnection,
    knex: Knex,
    issue: SleRow,
  ): Promise<void> {
    const legs = await knex(LEDGER_TABLE)
      .where({
        voucher_type: issue.voucherType,
        voucher_no: issue.voucherNo,
        voucher_detail_no: issue.voucherDetailNo,
        is_cancelled: false,
        recalculate_rate: true,
      })
      .select('item_code', 'warehouse', 'posting_datetime');
    for (const leg of legs)
      await enqueueRepost(tx, {
        itemCode: String(leg.item_code),
        warehouse: String(leg.warehouse),
        from: { postingDatetime: leg.posting_datetime, seq: 0 },
        reason: 'Dependant',
      });
  }

  /** Step 2: the entries of the vouchers of the pair from the start, compared with the ledger and rewritten where they differ. */
  private async repostGl(order: RepostOrder): Promise<void> {
    const item = order.itemCode as string;
    const warehouse = order.warehouse as string;
    const start = instantOf(order.postingDate, order.postingTime);
    const knex = await this.connection.client<Knex>();
    const vouchers = (await knex(LEDGER_TABLE)
      .where({ item_code: item, warehouse, is_cancelled: false })
      .where('posting_datetime', '>=', start)
      .groupBy('voucher_type', 'voucher_no')
      .select('voucher_type', 'voucher_no')
      .min({ at: 'posting_datetime' })
      .orderBy('at')
      .orderBy('voucher_type')
      .orderBy('voucher_no')) as { voucher_type: string; voucher_no: string }[];
    await knex(REPOST_TABLE)
      .where('id', order.id)
      .update({ total_vouchers: vouchers.length });
    let index = order.glRepostingIndex;
    while (index < vouchers.length) {
      const batch = vouchers.slice(index, index + GL_BATCH);
      await this.connection.transaction(async (tx) => {
        const settings = await readSettings(tx);
        for (const voucher of batch)
          await rewriteStockGl(
            tx,
            { type: voucher.voucher_type, id: voucher.voucher_no },
            {
              immutable: settings.enableImmutableLedger,
              today: companyToday(this.now()),
            },
          );
        const inner = await tx.client<Knex>();
        await inner(REPOST_TABLE)
          .where('id', order.id)
          .update({
            gl_reposting_index: index + batch.length,
            vouchers_posted: index + batch.length,
            updated_at: this.now(),
          });
      });
      index += batch.length;
    }
  }
}

export { randomUUID };
export { WEEKDAYS };
