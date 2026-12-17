/* The stock core reads the ledger with raw knex; knex rows are untyped and narrowed by `sleRowOf`. */
import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import type { StockContext } from './context.js';
import { isValueRow, LEDGER_TABLE, sleRowOf, type SleRow } from './ledger.js';
import {
  applyAdjustment,
  fifo,
  type LayerPiece,
  type PairState,
  type QueueLayer,
} from './strategy.js';

/**
 * The receipt row ids of the FIFO layers of an item, written once for rows made before they were kept (`stockQueue` had only
 * `[qty, rate]`, issues no `consumedLayers`). The queues are run again over the stored inputs of every row, in time order, a transfer's
 * receiving leg after its issue leg. Only the two columns that hold the ids are written: no figure of the ledger moves.
 */
export async function traceLayers(
  tx: DatabaseConnection,
  context: StockContext,
  itemCode: string,
): Promise<void> {
  const knex = await tx.client<Knex>();
  const rows = (
    (await knex(LEDGER_TABLE)
      .where({ item_code: itemCode, is_cancelled: false })
      .orderBy('posting_datetime')
      .orderBy('recalculate_rate')
      .orderBy('seq')) as Record<string, unknown>[]
  ).map(sleRowOf);
  const queues = new Map<string, QueueLayer[]>();
  const previous = new Map<string, SleRow>();
  const legs = new Map<string, LayerPiece[]>();
  const legKey = (row: SleRow): string =>
    `${row.voucherType}|${row.voucherNo}|${row.voucherDetailNo ?? ''}`;
  const writes: [string, string | null, string | null][] = [];
  for (const row of rows) {
    const before = previous.get(row.warehouse);
    previous.set(row.warehouse, row);
    if (row.valuationMethod !== 'FIFO') {
      queues.delete(row.warehouse);
      continue;
    }
    const state: PairState = {
      qty: before?.qtyAfterTransaction ?? 0,
      value: before?.stockValue ?? 0,
      rate: before?.valuationRate ?? 0,
      queue: queues.get(row.warehouse) ?? [],
    };
    const applied = isValueRow(row)
      ? applyAdjustment(
          'FIFO',
          state,
          row.valueAdjustment as number,
          row.sourceSleId,
          context,
        )
      : fifo.apply(
          state,
          {
            actualQty: row.actualQty,
            incomingRate: row.incomingRate,
            outgoingRate: row.outgoingRate,
            ...(row.actualQty > 0
              ? row.recalculateRate
                ? { pieces: legs.get(legKey(row)) }
                : { source: row.id }
              : {}),
          },
          {
            precision: context.precision,
            fallbackRate: () => row.valuationRate || state.rate,
          },
        );
    queues.set(row.warehouse, applied.state.queue);
    if (applied.consumed) legs.set(legKey(row), applied.consumed);
    const queue = applied.queue ? JSON.stringify(applied.queue) : null;
    const consumed = applied.consumed
      ? JSON.stringify(applied.consumed)
      : row.consumedLayers;
    if (queue !== row.stockQueue || consumed !== row.consumedLayers)
      writes.push([row.id, queue, consumed]);
  }
  for (let at = 0; at < writes.length; at += 500) {
    const chunk = writes.slice(at, at + 500);
    await knex.raw(
      `with v(id, q, c) as (values ${chunk.map(() => '(?, ?, ?)').join(', ')}) update ${LEDGER_TABLE} set stock_queue = v.q, consumed_layers = v.c from v where ${LEDGER_TABLE}.id = v.id`,
      chunk.flat() as string[],
    );
  }
}
