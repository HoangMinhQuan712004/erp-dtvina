/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- raw knex rows, narrowed by numberOf() */

import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { upWhole, wholeUnitsOf } from '../catalogs/uom.js';
import { readStockContext } from '../stock/context.js';
import type { StockEntryDraft, StockVoucher } from '../stock/ledger.js';
import { parseSerials } from '../stock/serials.js';
import { timeNow, timeText } from '../stock/voucher-common.js';
import {
  ORDER_OPEN,
  fillUnit,
  numberOf,
  lockOrder,
  readOrder,
  roundTo,
  rowsOf,
  settlePostingMoment,
  stockQtyOf,
  text,
  type Order,
  type Row,
} from './material-common.js';
import { materialError } from './material-errors.js';
import { readManufacturingSettings } from './settings.js';

/**
 * The consumption paper (Phiếu tiêu hao; ERPNext purpose "Material Consumption for Manufacture", manufacturing.py:1590), made only while the
 * setting "Tiêu hao nguyên liệu" is on: the material the workshop used is taken out of the workshop's stock on its own paper, before the
 * finished goods are entered. It is an issue only (no receipt); the order's rows count it in `consumedQty`, and the finished goods entry
 * takes its value into the cost of what it makes (`finished-goods.ts`).
 */

export const CONSUMPTION_COLLECTION = 'manufactureConsumptions';
export const CONSUMPTION_ITEMS_COLLECTION = 'manufactureConsumptionItems';
export const MANUFACTURE_CONSUMPTION = 'manufactureConsumption';

const targetOf = (row: Row, order: Order): Row | undefined =>
  order.items.find((item) => item.id === text(row.workOrderItemId)) ??
  order.items.find((item) => item.itemId === text(row.itemId));

/** What a row of the order may still be consumed: what the workshop holds (transferred, or the requirement when nothing is transferred). */
const consumable = (item: Row, order: Order, whole: boolean): number => {
  // Straight from the store nothing was issued: the need stands for it, whole where the unit counts whole things.
  const held = order.head.skipTransfer
    ? upWhole(numberOf(item.requiredStockQty), whole)
    : numberOf(item.transferredQty) - numberOf(item.returnedQty);
  return roundTo(held - numberOf(item.consumedQty), 9);
};

export async function assertConsumptionPostable(
  tx: DatabaseConnection,
  rows: readonly Row[],
  order: Order,
): Promise<void> {
  const settings = await readManufacturingSettings(tx);
  if (!settings.materialConsumption)
    throw materialError(
      'ACCOUNTING_MFG_PAPER_CONSUMPTION_OFF',
      'Consumption papers are made only while the setting for material consumption is on.',
      'workOrderId',
    );
  if (!ORDER_OPEN.includes(String(order.head.status)))
    throw materialError(
      'ACCOUNTING_MFG_PAPER_WO_STATE',
      'Material can be consumed only for a work order that is not started or in progress.',
      'workOrderId',
    );
  if (!rows.length)
    throw materialError(
      'ACCOUNTING_MFG_PAPER_NO_ROWS',
      'The paper has no rows.',
      'items',
    );
  const taken = new Map<string, number>();
  rows.forEach((row, index) => {
    const field = `items.${index}`;
    const target = targetOf(row, order);
    if (!(stockQtyOf(row) > 0))
      throw materialError(
        'ACCOUNTING_MFG_PAPER_QTY',
        'The quantity of a row must be above zero.',
        `${field}.qty`,
      );
    if (!target)
      throw materialError(
        'ACCOUNTING_MFG_PAPER_ITEM',
        'The item of this row is not a material of the work order.',
        `${field}.itemId`,
      );
    if (!text(row.sourceWarehouseId))
      throw materialError(
        'ACCOUNTING_MFG_PAPER_WAREHOUSE',
        'The warehouse of a row is needed.',
        `${field}.sourceWarehouseId`,
      );
    const id = String(target.id);
    taken.set(id, roundTo((taken.get(id) ?? 0) + stockQtyOf(row), 9));
  });
  const whole = order.head.skipTransfer
    ? await wholeUnitsOf(
        tx,
        order.items.map((item) => text(item.stockUomId)),
      )
    : new Set<string>();
  for (const [id, qty] of taken) {
    const item = order.items.find((row) => row.id === id)!;
    const room = consumable(item, order, whole.has(String(item.stockUomId)));
    if (qty > room + 1e-9)
      throw materialError(
        'ACCOUNTING_MFG_PAPER_TRANSFER_EXCESS',
        `Cannot consume ${qty} of ${text(item.itemName) ?? ''}: ${Math.max(0, room)} is left to consume.`,
        'items',
        {
          qty,
          room,
          pending: Math.max(0, room),
          item: text(item.itemName) ?? text(item.itemId) ?? '',
        },
      );
  }
}

export async function consumptionVoucher(
  tx: DatabaseConnection,
  id: string,
): Promise<StockVoucher> {
  const head = await tx.query
    .selectFrom(CONSUMPTION_COLLECTION)
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!head)
    throw materialError(
      'ACCOUNTING_MFG_PAPER_NO_ROWS',
      'The paper does not exist.',
      'id',
    );
  const rows = await rowsOf(tx, CONSUMPTION_ITEMS_COLLECTION, id);
  await lockOrder(tx, text(head.workOrderId));
  const order = await readOrder(tx, text(head.workOrderId));
  await assertConsumptionPostable(tx, rows, order);
  const entries: StockEntryDraft[] = rows.map((row) => ({
    itemCode: String(row.itemId),
    warehouse: String(row.sourceWarehouseId),
    actualQty: -stockQtyOf(row),
    voucherDetailNo: String(row.id),
    batchNo: text(row.batchNo),
    serialNos: parseSerials(row.serialNo),
  }));
  const moment = await settlePostingMoment(tx, CONSUMPTION_COLLECTION, head);
  return {
    voucherType: MANUFACTURE_CONSUMPTION,
    voucherId: id,
    voucherNumber: text(head.number),
    postingDate: moment.date,
    postingTime: moment.time ? timeText(moment.time) : timeNow(),
    entries,
    serialLineTable: CONSUMPTION_ITEMS_COLLECTION,
  };
}

/** After the ledger: the order's rows count what was consumed, and each row of the paper takes its value from the ledger. */
export async function afterConsumptionStep(
  tx: DatabaseConnection,
  step: { readonly id: string; readonly cancelling: boolean },
): Promise<void> {
  const head = await tx.query
    .selectFrom(CONSUMPTION_COLLECTION)
    .selectAll()
    .where('id', '=', step.id)
    .executeTakeFirst<Row>();
  if (!head) return;
  const rows = await rowsOf(tx, CONSUMPTION_ITEMS_COLLECTION, step.id);
  const order = await readOrder(tx, text(head.workOrderId));
  const sign = step.cancelling ? -1 : 1;
  const taken = new Map<string, number>();
  for (const row of rows) {
    const target = targetOf(row, order);
    if (!target) continue;
    const id = String(target.id);
    taken.set(id, roundTo((taken.get(id) ?? 0) + stockQtyOf(row), 9));
  }
  for (const [id, qty] of taken) {
    const item = order.items.find((row) => row.id === id)!;
    await tx.query
      .updateTable('workOrderItems')
      .set({
        consumedQty: Math.max(
          0,
          roundTo(numberOf(item.consumedQty) + sign * qty, 9),
        ),
      })
      .where('id', '=', id)
      .execute();
  }
  if (step.cancelling) return;
  const knex = await tx.client<Knex>();
  const places = (await readStockContext(tx)).precision.money;
  const ledger = await knex('stock_ledger_entries')
    .where({
      voucher_type: MANUFACTURE_CONSUMPTION,
      voucher_no: step.id,
      is_cancelled: false,
    })
    .select('voucher_detail_no', 'stock_value_difference');
  let total = 0;
  for (const row of rows) {
    const left = ledger.find((entry) => entry.voucher_detail_no === row.id);
    if (!left) continue;
    const value = Math.abs(numberOf(left.stock_value_difference));
    const qty = stockQtyOf(row);
    total += value;
    await tx.query
      .updateTable(CONSUMPTION_ITEMS_COLLECTION)
      .set({
        rate: qty ? roundTo(value / qty, places + 3) : 0,
        amount: roundTo(value, places),
      })
      .where('id', '=', String(row.id))
      .execute();
  }
  await tx.query
    .updateTable(CONSUMPTION_COLLECTION)
    .set({ totalAmount: roundTo(total, places) })
    .where('id', '=', step.id)
    .execute();
}

/** What a save fills in: the workshop warehouse of the order, each row's unit and stock quantity. */
export async function fillConsumption(
  tx: DatabaseConnection,
  head: Row,
  rows: Row[],
): Promise<void> {
  const order = await readOrder(tx, text(head.workOrderId));
  const source = order.head.skipTransfer
    ? text(order.head.sourceWarehouseId)
    : text(order.head.wipWarehouseId);
  for (const [index, row] of rows.entries()) {
    const target = targetOf(row, order);
    // What was issued lies in the workshop: a material's own store counts only for an order that takes straight
    // from the store (`skipTransfer`). A form sends '' for a store nobody chose.
    row.sourceWarehouseId =
      text(row.sourceWarehouseId) ??
      text(head.fromWarehouseId) ??
      (order.head.skipTransfer ? text(target?.sourceWarehouseId) : null) ??
      source;
    row.workOrderItemId ??= text(target?.id);
    await fillUnit(tx, row, `items.${index}`);
  }
}
